const socket = io();
let myRole = null, myRoomCode = null, isHost = false, currentPlayers = [], myId = null;
let pendingAction = null, selectedPlayerId = null, lovers = [], cupidonSel = [], lastPhase = null;
let voteTotal = 0, voteCount = 0;
const revealedRoles = {}; // playerId -> roleName (connu par CE joueur)
const pcMap = {}; let pci = 0;
const pcols = ['av0','av1','av2','av3','av4','av5','av6','av7'];

socket.on('connect', () => { myId = socket.id; });

// ── SVG ICONS ────────────────────────────────────────────────
// Tête de loup avec museau, oreilles et crocs — reconnaissable
const ICONS = {
  wolf: `<svg width="38" height="38" viewBox="0 0 48 48" fill="none">
      <path d="M6,20 L12,4 L20,16" fill="rgba(176,24,24,.2)" stroke="#b01818" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M8,19 L12,8 L18,17" fill="rgba(200,50,50,.1)" stroke="#d04040" stroke-width=".8"/>
      <path d="M42,20 L36,4 L28,16" fill="rgba(176,24,24,.2)" stroke="#b01818" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M40,19 L36,8 L30,17" fill="rgba(200,50,50,.1)" stroke="#d04040" stroke-width=".8"/>
      <path d="M8,22 Q8,14 24,13 Q40,14 40,22 Q41,32 36,37 Q30,42 24,42 Q18,42 12,37 Q7,32 8,22 Z" fill="rgba(140,14,14,.1)" stroke="#b01818" stroke-width="1.6"/>
      <line x1="16" y1="18" x2="14" y2="22" stroke="#901010" stroke-width=".6" opacity=".4"/>
      <line x1="20" y1="16" x2="18" y2="20" stroke="#901010" stroke-width=".6" opacity=".4"/>
      <line x1="24" y1="15" x2="24" y2="19" stroke="#901010" stroke-width=".6" opacity=".4"/>
      <line x1="28" y1="16" x2="30" y2="20" stroke="#901010" stroke-width=".6" opacity=".4"/>
      <line x1="32" y1="18" x2="34" y2="22" stroke="#901010" stroke-width=".6" opacity=".4"/>
      <path d="M10,23 Q15,19 20,22" stroke="#b01818" stroke-width="1.4" fill="none" stroke-linecap="round"/>
      <path d="M38,23 Q33,19 28,22" stroke="#b01818" stroke-width="1.4" fill="none" stroke-linecap="round"/>
      <ellipse cx="16" cy="26" rx="4" ry="3.2" fill="rgba(200,30,30,.18)" stroke="#c03030" stroke-width="1.1"/>
      <ellipse cx="16" cy="26" rx="1.3" ry="2.8" fill="rgba(6,1,1,.9)"/>
      <circle cx="14.8" cy="24.8" r=".8" fill="rgba(255,200,200,.4)"/>
      <ellipse cx="32" cy="26" rx="4" ry="3.2" fill="rgba(200,30,30,.18)" stroke="#c03030" stroke-width="1.1"/>
      <ellipse cx="32" cy="26" rx="1.3" ry="2.8" fill="rgba(6,1,1,.9)"/>
      <circle cx="30.8" cy="24.8" r=".8" fill="rgba(255,200,200,.4)"/>
      <path d="M20,32 Q24,35 28,32 Q27,30 24,29.5 Q21,30 20,32 Z" fill="#8a1010" opacity=".75"/>
      <circle cx="21.5" cy="32" r=".8" fill="rgba(5,1,1,.5)"/>
      <circle cx="26.5" cy="32" r=".8" fill="rgba(5,1,1,.5)"/>
      <path d="M14,36 Q24,44 34,36 Q30,34 24,34 Q18,34 14,36 Z" fill="rgba(100,6,6,.2)" stroke="#b01818" stroke-width="1.3"/>
      <path d="M18,36 L16,42 L19,40 Z" fill="rgba(235,215,195,.6)" stroke="#901010" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M30,36 L32,42 L29,40 Z" fill="rgba(235,215,195,.6)" stroke="#901010" stroke-width=".9" stroke-linejoin="round"/>
      <line x1="22" y1="36" x2="22" y2="40" stroke="#b01818" stroke-width=".7" opacity=".4"/>
      <line x1="26" y1="36" x2="26" y2="40" stroke="#b01818" stroke-width=".7" opacity=".4"/>
    </svg>`,

  // Villageois : silhouette avec chapeau de village médiéval
  villager: `<svg width="38" height="38" viewBox="0 0 48 48" fill="none">
      <path d="M24,4 L30,18 L18,18 Z" fill="rgba(154,120,32,.2)" stroke="#9a7820" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M15,18 L33,18" stroke="#9a7820" stroke-width="2" stroke-linecap="round"/>
      <circle cx="24" cy="27" r="9" fill="rgba(154,120,32,.08)" stroke="#9a7820" stroke-width="1.4"/>
      <circle cx="21" cy="26" r="1.4" fill="#7a6010" opacity=".7"/>
      <circle cx="27" cy="26" r="1.4" fill="#7a6010" opacity=".7"/>
      <circle cx="21" cy="25.3" r=".5" fill="rgba(220,200,150,.35)"/>
      <circle cx="27" cy="25.3" r=".5" fill="rgba(220,200,150,.35)"/>
      <line x1="19" y1="23" x2="23" y2="23" stroke="#9a7820" stroke-width=".9" stroke-linecap="round"/>
      <line x1="25" y1="23" x2="29" y2="23" stroke="#9a7820" stroke-width=".9" stroke-linecap="round"/>
      <path d="M21,31 Q24,32.5 27,31" stroke="#9a7820" stroke-width="1" fill="none"/>
      <path d="M15,44 Q15,36 24,35 Q33,36 33,44" fill="rgba(154,120,32,.1)" stroke="#9a7820" stroke-width="1.2"/>
      <line x1="16" y1="39" x2="32" y2="39" stroke="#9a7820" stroke-width=".9" opacity=".6"/>
      <line x1="36" y1="4" x2="36" y2="36" stroke="#9a7820" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="33" y1="4" x2="33" y2="12" stroke="#9a7820" stroke-width="1.1" stroke-linecap="round"/>
      <line x1="39" y1="4" x2="39" y2="12" stroke="#9a7820" stroke-width="1.1" stroke-linecap="round"/>
      <path d="M33,4 Q36,3 39,4" stroke="#9a7820" stroke-width=".8" fill="none"/>
    </svg>`,

  // Voyante : oeil mystique avec rayons
  seer: `<svg width="38" height="38" viewBox="0 0 48 48" fill="none">
      <line x1="24" y1="4" x2="24" y2="9" stroke="#4060c8" stroke-width="1.3" stroke-linecap="round"/>
      <line x1="24" y1="39" x2="24" y2="44" stroke="#4060c8" stroke-width="1.3" stroke-linecap="round"/>
      <line x1="4" y1="24" x2="9" y2="24" stroke="#4060c8" stroke-width="1.3" stroke-linecap="round"/>
      <line x1="39" y1="24" x2="44" y2="24" stroke="#4060c8" stroke-width="1.3" stroke-linecap="round"/>
      <line x1="9.5" y1="9.5" x2="13" y2="13" stroke="#4060c8" stroke-width="1.1" stroke-linecap="round"/>
      <line x1="35" y1="35" x2="38.5" y2="38.5" stroke="#4060c8" stroke-width="1.1" stroke-linecap="round"/>
      <line x1="38.5" y1="9.5" x2="35" y2="13" stroke="#4060c8" stroke-width="1.1" stroke-linecap="round"/>
      <line x1="9.5" y1="38.5" x2="13" y2="35" stroke="#4060c8" stroke-width="1.1" stroke-linecap="round"/>
      <path d="M6,24 Q16,12 24,12 Q32,12 42,24 Q32,36 24,36 Q16,36 6,24 Z" fill="rgba(64,96,200,.08)" stroke="#4060c8" stroke-width="1.5"/>
      <circle cx="24" cy="24" r="7" fill="rgba(40,70,180,.2)" stroke="#5070d0" stroke-width="1.3"/>
      <circle cx="24" cy="24" r="3.5" fill="#3050b0" opacity=".8"/>
      <circle cx="22" cy="22" r="1.4" fill="rgba(200,210,255,.4)"/>
    </svg>`,

  // Sorcière : chaudron avec vapeur
  witch: `<svg width="38" height="38" viewBox="0 0 48 48" fill="none">
      <rect x="10" y="6" width="6" height="7" rx="1.5" fill="rgba(20,100,55,.2)" stroke="#1a7848" stroke-width="1.3"/>
      <rect x="9" y="4" width="8" height="3" rx="1" fill="rgba(20,100,55,.3)" stroke="#1a7848" stroke-width="1"/>
      <ellipse cx="13" cy="22" rx="8" ry="10" fill="rgba(20,120,60,.12)" stroke="#1a7848" stroke-width="1.4"/>
      <path d="M6,26 Q6,32 13,32 Q20,32 20,26 Q20,24 13,24 Q6,24 6,26 Z" fill="rgba(20,160,70,.18)" stroke="none"/>
      <circle cx="10" cy="28" r="1.2" stroke="#1a7848" stroke-width=".8" fill="none" opacity=".7"/>
      <circle cx="15" cy="27" r=".9" stroke="#1a7848" stroke-width=".8" fill="none" opacity=".6"/>
      <path d="M8,16 Q7,20 8,24" stroke="rgba(180,255,200,.3)" stroke-width="1.5" fill="none" stroke-linecap="round"/>
      <line x1="7" y1="20" x2="10" y2="18" stroke="#1a7848" stroke-width=".5" opacity=".4"/>
      <line x1="7" y1="23" x2="10" y2="21" stroke="#1a7848" stroke-width=".5" opacity=".4"/>
      <rect x="32" y="6" width="6" height="7" rx="1.5" fill="rgba(140,16,16,.2)" stroke="#b01818" stroke-width="1.3"/>
      <rect x="31" y="4" width="8" height="3" rx="1" fill="rgba(140,16,16,.3)" stroke="#b01818" stroke-width="1"/>
      <ellipse cx="35" cy="22" rx="8" ry="10" fill="rgba(160,16,16,.1)" stroke="#b01818" stroke-width="1.4"/>
      <path d="M28,25 Q28,32 35,32 Q42,32 42,25 Q42,23 35,23 Q28,23 28,25 Z" fill="rgba(160,16,16,.22)" stroke="none"/>
      <path d="M32,12 Q30,9 32,6" stroke="#901010" stroke-width=".9" fill="none" stroke-linecap="round" opacity=".55"/>
      <path d="M35,11 Q33,8 35,5" stroke="#901010" stroke-width=".9" fill="none" stroke-linecap="round" opacity=".55"/>
      <path d="M38,12 Q40,9 38,6" stroke="#901010" stroke-width=".9" fill="none" stroke-linecap="round" opacity=".55"/>
      <path d="M30,16 Q29,20 30,24" stroke="rgba(255,180,180,.25)" stroke-width="1.5" fill="none" stroke-linecap="round"/>
      <line x1="29" y1="20" x2="32" y2="18" stroke="#901010" stroke-width=".5" opacity=".4"/>
      <line x1="29" y1="23" x2="32" y2="21" stroke="#901010" stroke-width=".5" opacity=".4"/>
      <path d="M16,12 Q24,8 32,12" stroke="#c49a28" stroke-width=".9" fill="none" stroke-dasharray="2,1.5" opacity=".55"/>
      <rect x="8" y="34" width="10" height="7" rx=".8" fill="rgba(180,150,80,.12)" stroke="#9a7820" stroke-width=".8"/>
      <line x1="9.5" y1="36.5" x2="16.5" y2="36.5" stroke="#9a7820" stroke-width=".6" opacity=".55"/>
      <line x1="9.5" y1="38.5" x2="16.5" y2="38.5" stroke="#9a7820" stroke-width=".6" opacity=".55"/>
      <rect x="30" y="34" width="10" height="7" rx=".8" fill="rgba(180,80,80,.1)" stroke="#901010" stroke-width=".8"/>
      <line x1="31.5" y1="36.5" x2="38.5" y2="36.5" stroke="#901010" stroke-width=".6" opacity=".55"/>
      <line x1="31.5" y1="38.5" x2="38.5" y2="38.5" stroke="#901010" stroke-width=".6" opacity=".55"/>
    </svg>`,

  // Chasseur : fusil avec croix de visée
  hunter: `<svg width="38" height="38" viewBox="0 0 48 48" fill="none">
      <line x1="6" y1="42" x2="38" y2="10" stroke="#c8a828" stroke-width="2" stroke-linecap="round"/>
      <path d="M38,10 L32,14 L34,16 L36,12 Z" fill="#a09030" stroke="#c8a828" stroke-width=".8" stroke-linejoin="round"/>
      <path d="M6,42 L2,38 L8,40 Z" fill="rgba(160,130,30,.45)" stroke="#a09030" stroke-width="1" stroke-linejoin="round"/>
      <path d="M6,42 L4,46 L10,42 Z" fill="rgba(160,130,30,.35)" stroke="#a09030" stroke-width="1" stroke-linejoin="round"/>
      <circle cx="7" cy="41" r="1.8" fill="rgba(140,100,20,.35)" stroke="#a09030" stroke-width=".9"/>
      <line x1="14" y1="36" x2="16" y2="34" stroke="#907020" stroke-width=".6" opacity=".45"/>
      <line x1="20" y1="30" x2="22" y2="28" stroke="#907020" stroke-width=".6" opacity=".45"/>
      <line x1="26" y1="24" x2="28" y2="22" stroke="#907020" stroke-width=".6" opacity=".45"/>
      <circle cx="12" cy="14" r="9" fill="none" stroke="#a09030" stroke-width="1.3" opacity=".7"/>
      <circle cx="12" cy="14" r="4" fill="none" stroke="#a09030" stroke-width=".9" opacity=".55"/>
      <circle cx="12" cy="14" r="1.4" fill="#a09030" opacity=".5"/>
      <line x1="12" y1="4"  x2="12" y2="9"  stroke="#a09030" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>
      <line x1="12" y1="19" x2="12" y2="24" stroke="#a09030" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>
      <line x1="2"  y1="14" x2="7"  y2="14" stroke="#a09030" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>
      <line x1="17" y1="14" x2="22" y2="14" stroke="#a09030" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>
    </svg>`,

  // Cupidon : arc avec flèche et coeur
  cupidon: `<svg width="38" height="38" viewBox="0 0 48 48" fill="none">
      <path d="M24,42 Q6,30 6,18 Q6,8 15,8 Q20,8 24,14 Q28,8 33,8 Q42,8 42,18 Q42,30 24,42 Z" fill="rgba(160,32,80,.18)" stroke="#c03870" stroke-width="1.6"/>
      <line x1="6" y1="38" x2="42" y2="10" stroke="#c03870" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M42,10 L36,13 L38,16 Z" fill="#c03870" stroke="#c03870" stroke-width=".7" stroke-linejoin="round"/>
      <path d="M6,38 L2,34 L8,36 Z" fill="rgba(192,56,112,.5)" stroke="#c03870" stroke-width="1" stroke-linejoin="round"/>
      <path d="M6,38 L4,42 L10,38 Z" fill="rgba(192,56,112,.4)" stroke="#c03870" stroke-width="1" stroke-linejoin="round"/>
    </svg>`,

  // Petite Fille : silhouette enfantine qui épie (oeil par la porte)
  girl: `<svg width="38" height="38" viewBox="0 0 48 48" fill="none">
      <ellipse cx="30" cy="16" rx="10" ry="12" fill="rgba(200,150,20,.07)" stroke="none"/>
      <path d="M30,18 Q26,13 28,8 Q29,5 30,3 Q31,5 33,8 Q35,13 30,18 Z" fill="rgba(220,140,20,.5)" stroke="#d4a020" stroke-width=".9"/>
      <path d="M30,17 Q28,14 29,10 Q30,8 31,10 Q32,14 30,17 Z" fill="rgba(255,220,80,.75)" stroke="none"/>
      <rect x="27" y="18" width="6" height="12" rx="1" fill="rgba(220,205,160,.2)" stroke="#c49a28" stroke-width="1.2"/>
      <line x1="30" y1="18" x2="30" y2="20" stroke="#6a4010" stroke-width="1" stroke-linecap="round"/>
      <path d="M27,22 Q25,26 26,30" stroke="#c8a828" stroke-width=".9" fill="none" stroke-linecap="round" opacity=".5"/>
      <path d="M33,23 Q35,27 34,30" stroke="#c8a828" stroke-width=".9" fill="none" stroke-linecap="round" opacity=".45"/>
      <line x1="28" y1="22" x2="32" y2="22" stroke="#c8a828" stroke-width=".5" opacity=".4"/>
      <line x1="28" y1="25" x2="32" y2="25" stroke="#c8a828" stroke-width=".5" opacity=".4"/>
      <line x1="28" y1="28" x2="32" y2="28" stroke="#c8a828" stroke-width=".5" opacity=".4"/>
      <ellipse cx="30" cy="30" rx="5" ry="1.5" fill="rgba(180,150,60,.2)" stroke="#c49a28" stroke-width="1"/>
      <path d="M22,30 Q26,30 30,30" stroke="#7050a8" stroke-width="1.3" fill="none" stroke-linecap="round"/>
      <circle cx="18" cy="22" r="7" fill="rgba(80,40,130,.12)" stroke="#7050a8" stroke-width="1.4"/>
      <path d="M12,19 Q10,16 11,13" stroke="#7050a8" stroke-width="1.1" fill="none" stroke-linecap="round"/>
      <path d="M24,19 Q26,16 25,13" stroke="#7050a8" stroke-width="1.1" fill="none" stroke-linecap="round"/>
      <circle cx="15" cy="22" r="1.6" fill="rgba(60,30,110,.6)" stroke="#7050a8" stroke-width=".8"/>
      <circle cx="21" cy="22" r="1.6" fill="rgba(60,30,110,.6)" stroke="#7050a8" stroke-width=".8"/>
      <circle cx="15.4" cy="21.5" r=".6" fill="rgba(210,195,255,.45)"/>
      <circle cx="21.4" cy="21.5" r=".6" fill="rgba(210,195,255,.45)"/>
      <path d="M15,26 Q18,28 21,26" stroke="#7050a8" stroke-width=".9" fill="none"/>
      <path d="M11,29 Q10,38 12,44 L24,44 Q26,38 25,29 Q22,27 18,27 Q14,27 11,29 Z" fill="rgba(80,40,130,.1)" stroke="#7050a8" stroke-width="1.2"/>
      <line x1="12" y1="34" x2="24" y2="34" stroke="#7050a8" stroke-width=".7" opacity=".5"/>
    </svg>`,

  skull: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none">
    <circle cx="8" cy="7" r="5.5" fill="rgba(120,20,20,.15)" stroke="#8a1818" stroke-width="1"/>
    <rect x="4.5" y="11" width="7" height="3.5" rx=".8" stroke="#8a1818" stroke-width="1" fill="rgba(120,20,20,.1)"/>
    <circle cx="5.8" cy="7" r="1.5" fill="#8a1818" opacity=".65"/>
    <circle cx="10.2" cy="7" r="1.5" fill="#8a1818" opacity=".65"/>
    <line x1="6" y1="12.5" x2="6" y2="14.2" stroke="#8a1818" stroke-width=".9"/>
    <line x1="8" y1="12.5" x2="8" y2="14.2" stroke="#8a1818" stroke-width=".9"/>
    <line x1="10" y1="12.5" x2="10" y2="14.2" stroke="#8a1818" stroke-width=".9"/>
  </svg>`,

  moon_ico: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path d="M20,12 A8,8 0 1,1 12,5 A6,6 0 0,0 20,12 Z"
          fill="rgba(140,120,210,.15)" stroke="#9080c8" stroke-width="1.2"/>
    <circle cx="10" cy="10" r="1.2" fill="rgba(200,190,240,.25)"/>
    <circle cx="15" cy="14" r=".9" fill="rgba(200,190,240,.2)"/>
  </svg>`,

  sun_ico: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="5" fill="rgba(200,140,30,.2)" stroke="#c8902a" stroke-width="1.2"/>
    <line x1="12" y1="1" x2="12" y2="4" stroke="#c8902a" stroke-width="1.2" stroke-linecap="round"/>
    <line x1="12" y1="20" x2="12" y2="23" stroke="#c8902a" stroke-width="1.2" stroke-linecap="round"/>
    <line x1="1" y1="12" x2="4" y2="12" stroke="#c8902a" stroke-width="1.2" stroke-linecap="round"/>
    <line x1="20" y1="12" x2="23" y2="12" stroke="#c8902a" stroke-width="1.2" stroke-linecap="round"/>
    <line x1="4.2" y1="4.2" x2="6.3" y2="6.3" stroke="#c8902a" stroke-width="1" stroke-linecap="round"/>
    <line x1="17.7" y1="17.7" x2="19.8" y2="19.8" stroke="#c8902a" stroke-width="1" stroke-linecap="round"/>
    <line x1="19.8" y1="4.2" x2="17.7" y2="6.3" stroke="#c8902a" stroke-width="1" stroke-linecap="round"/>
    <line x1="4.2" y1="19.8" x2="6.3" y2="17.7" stroke="#c8902a" stroke-width="1" stroke-linecap="round"/>
  </svg>`,
};

const roleData = {
  'Loup-Garou':   { svg: ICONS.wolf,     flavor: 'Éliminez les villageois sans éveiller les soupçons.' },
  'Villageois':   { svg: ICONS.villager, flavor: 'Décelez les loups par la ruse et la déduction.' },
  'Voyante':      { svg: ICONS.seer,     flavor: 'Chaque nuit, percez le mystère d\'une âme.' },
  'Sorciere':     { svg: ICONS.witch,    flavor: 'Une potion de vie. Une potion de mort. Choisissez bien.' },
  'Chasseur':     { svg: ICONS.hunter,   flavor: 'En mourant, vous emportez un ennemi dans la tombe.' },
  'Cupidon':      { svg: ICONS.cupidon,  flavor: 'Vous liez deux âmes pour la vie... et pour la mort.' },
  'Petite Fille': { svg: ICONS.girl,     flavor: 'Vous pouvez épier les loups. Prenez garde à ne pas être vue.' },
};

function showNotif(text) { addPopup('<svg width="14" height="14" viewBox="0 0 14 14" fill="none" style="display:inline;vertical-align:middle"><path d="M7,2 L13,12 L1,12 Z" stroke="#c49a28" stroke-width="1" fill="rgba(196,154,40,.12)"/><line x1="7" y1="6" x2="7" y2="9.5" stroke="#c49a28" stroke-width="1.1" stroke-linecap="round"/><circle cx="7" cy="11" r=".7" fill="#c49a28"/></svg> ' + text, 'info'); }

// ══════════════════════════════════════════════════════════════
//  LOBBY
// ══════════════════════════════════════════════════════════════
function createRoom() {
  const n = document.getElementById('input-name').value.trim();
  if (!n) return showNotif('Entrez votre nom !');
  isHost = true; socket.emit('create_room', { name: n });
}
function joinRoom() {
  const n = document.getElementById('input-name').value.trim();
  const c = document.getElementById('input-code').value.trim().toUpperCase();
  if (!n) return showNotif('Entrez votre nom !');
  if (!c) return showNotif('Entrez un code de village !');
  socket.emit('join_room', { name: n, code: c });
}
socket.on('room_created', ({ code }) => { myRoomCode = code; showWaiting(code, true); });
socket.on('room_joined',  ({ code }) => { myRoomCode = code; showWaiting(code, false); });
socket.on('error', m => showNotif(m));

function showWaiting(code, host) {
  document.getElementById('screen-lobby').style.display = 'none';
  document.getElementById('screen-waiting').style.display = 'flex';
  document.getElementById('display-code').textContent = code;
  if (host) {
    document.getElementById('btn-start').style.display = 'block';
    document.getElementById('waiting-info').textContent = 'Vous présidez ce village. Lancez quand vos compagnons sont prêts.';
  }
}
function startGame() { socket.emit('start_game'); }

// ══════════════════════════════════════════════════════════════
//  ROOM UPDATE
// ══════════════════════════════════════════════════════════════
socket.on('room_update', ({ players, phase, round, nightStep }) => {
  currentPlayers = players;

  if (phase === 'lobby') {
    document.getElementById('waiting-players').innerHTML = players.map(p =>
      `<div class="ptag"><div class="ptag-rune"></div>${p.name}</div>`
    ).join('');
    return;
  }

  if (document.getElementById('screen-game').style.display !== 'grid') showGame();

  setTheme(phase);
  updatePlayerList(players);
  updatePlayerCards(players, phase, nightStep);
  updatePhaseUI(phase, round, nightStep);
  handleEyesOverlay(phase, nightStep);

  // Panel action jour
  if (phase === 'day' && !pendingAction) {
    const me = players.find(p => p.id === myId);
    if (me && me.alive && !document.querySelector('.vc')) {
      document.getElementById('action-area').innerHTML = `<div class="acard vc">
        <h4>Vote du Village</h4>
        <p>Cliquez sur un joueur pour le désigner, puis condamnez-le.</p>
        <div id="vote-target-lbl" style="font-size:.76rem;color:var(--silver2);font-style:italic;margin-bottom:.4rem">Aucun suspect sélectionné</div>
        ${voteTotal > 0 ? `<div id="vote-counter" style="font-size:.74rem;color:var(--silver);margin-bottom:.5rem">${voteCount}/${voteTotal} votes</div>` : ''}
        <button class="btn btn-crimson" onclick="confirmDayVote()">Prononcer la condamnation</button>
      </div>`;
    }
  }

  // Message d'attente nuit
  if (phase === 'night' && !pendingAction) {
    const me = players.find(p => p.id === myId);
    if (me && me.alive && myRole) {
      const msg = getNightStepMessage(nightStep, myRole);
      if (msg) {
        const cur = document.getElementById('action-area').querySelector('.no-act');
        if (!cur || cur.dataset.step !== (nightStep || '')) {
          const div = document.createElement('div');
          div.className = 'no-act'; div.dataset.step = nightStep || '';
          div.innerHTML = msg;
          document.getElementById('action-area').innerHTML = '';
          document.getElementById('action-area').appendChild(div);
        }
      }
    }
  }
});

// ══════════════════════════════════════════════════════════════
//  THÈME & AMBIANCE
// ══════════════════════════════════════════════════════════════
function setTheme(phase) {
  document.body.classList.remove('theme-night', 'theme-day');
  document.body.classList.add(phase === 'day' ? 'theme-day' : 'theme-night');
}

function handleEyesOverlay(phase, nightStep) {
  if (phase !== 'night') { showEyes(false); return; }
  if (pendingAction) { showEyes(false); return; }
  // Montrer yeux si le joueur n'est pas concerné par l'étape actuelle
  const mySteps = {
    cupidon: myRole === 'Cupidon',
    wolves:  myRole === 'Loup-Garou',
    seer:    myRole === 'Voyante',
    witch:   myRole === 'Sorciere',
  };
  if (!nightStep || !mySteps[nightStep]) {
    showEyes(true);
  } else {
    showEyes(false);
  }
}

// ══════════════════════════════════════════════════════════════
//  LISTE JOUEURS (gauche)
// ══════════════════════════════════════════════════════════════
function getColor(id) {
  if (!pcMap[id]) { pcMap[id] = pcols[pci % pcols.length]; pci++; }
  return pcMap[id];
}

function updatePlayerList(players) {
  document.getElementById('players-list').innerHTML = players.map(p => {
    const me = p.id === myId, lov = lovers.includes(p.id) && !me, col = getColor(p.id);
    return `<div class="pi ${p.alive?'':'dead'} ${selectedPlayerId===p.id?'selected':''}" onclick="selPlayer('${p.id}')" data-id="${p.id}">
      <div class="pav ${col}">${p.name[0].toUpperCase()}</div>
      <div class="pi-info">
        <div class="pi-name">${p.name}${me?' <span style="color:var(--gold);font-size:.63rem">(vous)</span>':''}${lov?`<span style="display:inline-flex;vertical-align:middle;margin-left:2px"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" style="display:inline;vertical-align:middle"><path d="M6,10 Q1,7 1,4 Q1,1.5 3.2,1.5 Q4.5,1.5 6,3.2 Q7.5,1.5 8.8,1.5 Q11,1.5 11,4 Q11,7 6,10 Z" fill="rgba(192,56,112,.7)" stroke="#c03870" stroke-width=".6"/></svg></span>`:''}</div>
        <div class="pi-st">${p.alive?'En vie':'Trépassé·e'}</div>
      </div>
      ${!p.alive?`<div class="skull-ico">${ICONS.skull}</div>`:''}
    </div>`;
  }).join('');
}

// ══════════════════════════════════════════════════════════════
//  CARTES JOUEURS (centre) — avec flip révélation
// ══════════════════════════════════════════════════════════════
// Mini yeux pour les cartes (même technique SMIL)
const eyesSvgSmall = `<svg width="42" height="18" viewBox="0 0 42 18" style="overflow:visible">
  <defs>
    <clipPath id="csl"><ellipse cx="10" cy="9" rx="9" ry="7"/></clipPath>
    <clipPath id="csr"><ellipse cx="32" cy="9" rx="9" ry="7"/></clipPath>
  </defs>
  <!-- oeil gauche -->
  <ellipse cx="10" cy="9" rx="9" ry="7" fill="none" stroke="rgba(140,110,210,.5)" stroke-width="1"/>
  <g clip-path="url(#csl)">
    <ellipse cx="10" cy="9" rx="4" ry="4" fill="rgba(55,35,110,.7)"/>
    <ellipse cx="10" cy="9" rx="2" ry="2" fill="rgba(10,6,28,.9)"/>
  </g>
  <ellipse clip-path="url(#csl)" cx="10" cx2="10" rx="10" fill="rgba(6,3,14,.97)">
    <animate attributeName="ry" values="0;0;8;8;0;0" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
    <animate attributeName="cy" values="2;2;9;9;2;2" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
  </ellipse>
  <ellipse clip-path="url(#csl)" cx="10" rx="10" fill="rgba(6,3,14,.97)">
    <animate attributeName="ry" values="0;0;8;8;0;0" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
    <animate attributeName="cy" values="16;16;9;9;16;16" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
  </ellipse>
  <!-- oeil droit -->
  <ellipse cx="32" cy="9" rx="9" ry="7" fill="none" stroke="rgba(140,110,210,.5)" stroke-width="1"/>
  <g clip-path="url(#csr)">
    <ellipse cx="32" cy="9" rx="4" ry="4" fill="rgba(55,35,110,.7)"/>
    <ellipse cx="32" cy="9" rx="2" ry="2" fill="rgba(10,6,28,.9)"/>
  </g>
  <ellipse clip-path="url(#csr)" cx="32" rx="10" fill="rgba(6,3,14,.97)">
    <animate attributeName="ry" values="0;0;8;8;0;0" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
    <animate attributeName="cy" values="2;2;9;9;2;2" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
  </ellipse>
  <ellipse clip-path="url(#csr)" cx="32" rx="10" fill="rgba(6,3,14,.97)">
    <animate attributeName="ry" values="0;0;8;8;0;0" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
    <animate attributeName="cy" values="16;16;9;9;16;16" dur="4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.42;.58;.8;1" keySplines=".4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1;.4,0,.2,1"/>
  </ellipse>
</svg>`;

function updatePlayerCards(players, phase, nightStep) {
  const container = document.getElementById('player-cards');
  const existingIds = new Set(players.map(p => p.id));

  // Supprimer cartes de joueurs partis
  Array.from(container.children).forEach(c => {
    const id = c.id.replace('pcard-', '');
    if (!existingIds.has(id)) c.remove();
  });

  players.forEach((p, idx) => {
    const isMe = p.id === myId;
    const knownRole = isMe ? myRole : revealedRoles[p.id];
    const isRevealed = !!knownRole;
    const rd = isRevealed ? (roleData[knownRole] || { svg: ICONS.villager }) : null;
    const lov = lovers.includes(p.id);
    const isSelected = selectedPlayerId === p.id;

    // Yeux sur la carte : montrer si nuit, pas concerné, vivant, pas révélé
    const showEyesOnCard = phase === 'night' && !p.alive === false && nightStep &&
      !(isMe ? (myRole === 'Cupidon' && nightStep==='cupidon') ||
               (myRole === 'Loup-Garou' && nightStep==='wolves') ||
               (myRole === 'Voyante' && nightStep==='seer') ||
               (myRole === 'Sorciere' && nightStep==='witch') : false);

    // Face cachée
    const frontContent = p.alive
      ? (showEyesOnCard && !isMe
          ? `<div class="eyes-closed">${eyesSvgSmall}</div>`
          : `<div class="q-mark">?</div>`)
      : `<div style="opacity:.5">${ICONS.skull}</div>`;

    const frontHTML = `<div class="pcard-front">
      ${frontContent}
      <div class="pcard-name${isMe?' me':''}">${p.name}${lov?' ♥':''}${!p.alive?`<span style="display:inline-flex;vertical-align:middle;margin-left:2px"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" style="display:inline;vertical-align:middle"><circle cx="8" cy="7" r="5.5" fill="rgba(120,20,20,.15)" stroke="#8a1818" stroke-width="1"/><rect x="4.5" y="11" width="7" height="3.5" rx=".8" stroke="#8a1818" stroke-width="1" fill="rgba(120,20,20,.1)"/><circle cx="5.8" cy="7" r="1.5" fill="#8a1818" opacity=".65"/><circle cx="10.2" cy="7" r="1.5" fill="#8a1818" opacity=".65"/><line x1="6" y1="12.5" x2="6" y2="14.2" stroke="#8a1818" stroke-width=".9"/><line x1="8" y1="12.5" x2="8" y2="14.2" stroke="#8a1818" stroke-width=".9"/><line x1="10" y1="12.5" x2="10" y2="14.2" stroke="#8a1818" stroke-width=".9"/></svg></span>`:''}</div>
    </div>`;

    // Face révélée
    const backHTML = rd ? `<div class="pcard-back">
      <div class="role-ico">${rd.svg}</div>
      <div class="role-name">${knownRole}</div>
      <div class="pcard-name${isMe?' me':''}">${p.name}${lov?' ♥':''}${!p.alive?`<span style="display:inline-flex;vertical-align:middle;margin-left:2px"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" style="display:inline;vertical-align:middle"><circle cx="8" cy="7" r="5.5" fill="rgba(120,20,20,.15)" stroke="#8a1818" stroke-width="1"/><rect x="4.5" y="11" width="7" height="3.5" rx=".8" stroke="#8a1818" stroke-width="1" fill="rgba(120,20,20,.1)"/><circle cx="5.8" cy="7" r="1.5" fill="#8a1818" opacity=".65"/><circle cx="10.2" cy="7" r="1.5" fill="#8a1818" opacity=".65"/><line x1="6" y1="12.5" x2="6" y2="14.2" stroke="#8a1818" stroke-width=".9"/><line x1="8" y1="12.5" x2="8" y2="14.2" stroke="#8a1818" stroke-width=".9"/><line x1="10" y1="12.5" x2="10" y2="14.2" stroke="#8a1818" stroke-width=".9"/></svg></span>`:''}</div>
    </div>` : '';

    let card = document.getElementById(`pcard-${p.id}`);
    if (!card) {
      card = document.createElement('div');
      card.id = `pcard-${p.id}`;
      card.className = 'pcard';
      card.onclick = () => selPlayer(p.id);
      container.appendChild(card);
    }

    // Flip si révélation nouvelle
    const wasRevealed = card.classList.contains('revealed');
    if (!wasRevealed && isRevealed) {
      // Légère pause avant flip pour l'effet
      card.innerHTML = `<div class="pcard-flip">${frontHTML}${backHTML}</div>`;
      setTimeout(() => card.classList.add('revealed'), 50);
    } else {
      card.innerHTML = `<div class="pcard-flip">${frontHTML}${backHTML}</div>`;
      card.classList.toggle('revealed', isRevealed);
    }

    card.classList.toggle('dead', !p.alive);
    card.classList.toggle('selected', isSelected);
    card.style.order = idx;
  });
}

// ══════════════════════════════════════════════════════════════
//  SÉLECTION
// ══════════════════════════════════════════════════════════════
function selPlayer(id) {
  const target = currentPlayers.find(p => p.id === id);
  if (!target) return;
  if (!target.alive) return;

  selectedPlayerId = id;

  document.querySelectorAll('.pi').forEach(r => r.classList.remove('selected'));
  const row = document.querySelector(`.pi[data-id="${id}"]`);
  if (row) row.classList.add('selected');

  document.querySelectorAll('.pcard').forEach(c => c.classList.remove('selected'));
  const card = document.getElementById(`pcard-${id}`);
  if (card) card.classList.add('selected');

  if (pendingAction === 'cupidon') handleCupSel(id);
  updateTargetLabel(target.name);
}

function updateTargetLabel(name) {
  const ids = ['wolf-target','seer-target','hunter-target','vote-target-lbl','witch-kill-target'];
  ids.forEach(eid => {
    const el = document.getElementById(eid);
    if (el) el.textContent = `Cible : ${name}`;
  });
}

// ══════════════════════════════════════════════════════════════
//  PHASE UI
// ══════════════════════════════════════════════════════════════
function updatePhaseUI(phase, round, nightStep) {
  if (phase !== lastPhase) {
    if (phase === 'night') showPhaseTransition('night', 'La Nuit Tombe', 'Le village s\'endort... les ombres s\'éveillent');
    else if (phase === 'day') showPhaseTransition('day', 'L\'Aube Se Lève', 'Le village découvre les fruits de la nuit');
    lastPhase = phase;
  }
  const tit = document.getElementById('ph-title'), sub = document.getElementById('ph-sub'), ico = document.getElementById('ph-ico');
  if (phase === 'night') {
    ico.innerHTML = ICONS.moon_ico;
    tit.textContent = 'La nuit règne sur Thiercelieux';
    sub.textContent = `Nuit ${round} — Chaque rôle agit dans l'ombre`;
  } else if (phase === 'day') {
    ico.innerHTML = ICONS.sun_ico;
    tit.textContent = 'Le jour éclaire les coupables';
    sub.textContent = `Jour ${round} — Débattez, accusez, votez`;
  } else {
    ico.innerHTML = '';
    tit.textContent = 'Le destin est scellé';
    sub.textContent = '';
  }
}

function getNightStepMessage(step, role) {
  if (!step) return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="display:inline;vertical-align:middle"><path d="M20,12 A8,8 0 1,1 12,5 A6,6 0 0,0 20,12 Z" fill="rgba(140,120,210,.2)" stroke="#9080c8" stroke-width="1.2"/></svg> La nuit commence...<br><small style="color:var(--silver)">Attendez votre tour. Fermez les yeux.</small>';
  if (step === 'cupidon' && role !== 'Cupidon')   return '<svg width="14" height="14" viewBox="0 0 48 48" fill="none" style="display:inline;vertical-align:middle"><path d="M24,40 Q10,30 10,20 Q10,12 17,12 Q21,12 24,17 Q27,12 31,12 Q38,12 38,20 Q38,30 24,40 Z" fill="rgba(160,32,80,.2)" stroke="#c03870" stroke-width="1.5"/></svg> <strong>Cupidon agit...</strong><br><small style="color:var(--silver)">Fermez les yeux et attendez.</small>';
  if (step === 'wolves'  && role !== 'Loup-Garou') return '<svg width="14" height="14" viewBox="0 0 48 48" fill="none" style="display:inline;vertical-align:middle"><polygon points="8,22 14,6 20,18" fill="rgba(176,24,24,.22)" stroke="#b01818" stroke-width="1.4" stroke-linejoin="round"/><polygon points="40,22 34,6 28,18" fill="rgba(176,24,24,.22)" stroke="#b01818" stroke-width="1.4" stroke-linejoin="round"/><path d="M10,22 Q9,34 15,38 Q19,41 24,41 Q29,41 33,38 Q39,34 38,22 Q38,14 24,14 Q10,14 10,22 Z" fill="rgba(176,24,24,.1)" stroke="#b01818" stroke-width="1.5"/><ellipse cx="17" cy="24" rx="2.5" ry="2" fill="#d04040" opacity=".85"/><ellipse cx="31" cy="24" rx="2.5" ry="2" fill="#d04040" opacity=".85"/></svg> <strong>Les loups choisissent leur victime...</strong><br><small style="color:var(--silver)">Fermez les yeux et attendez.</small>';
  if (step === 'seer'    && role !== 'Voyante')    return '<svg width="14" height="14" viewBox="0 0 48 48" fill="none" style="display:inline;vertical-align:middle"><path d="M6,24 Q16,12 24,12 Q32,12 42,24 Q32,36 24,36 Q16,36 6,24 Z" fill="rgba(64,96,200,.1)" stroke="#4060c8" stroke-width="1.5"/><circle cx="24" cy="24" r="7" fill="rgba(40,70,180,.2)" stroke="#5070d0" stroke-width="1.3"/><circle cx="24" cy="24" r="3.5" fill="#3050b0" opacity=".8"/></svg> <strong>La Voyante consulte les esprits...</strong><br><small style="color:var(--silver)">Fermez les yeux et attendez.</small>';
  if (step === 'witch'   && role !== 'Sorciere')   return '<svg width="14" height="14" viewBox="0 0 48 48" fill="none" style="display:inline;vertical-align:middle"><path d="M18,22 L14,22 L19,8 L24,6 L29,8 L34,22 L30,22 Z" fill="rgba(24,96,64,.2)" stroke="#1a7848" stroke-width="1.4" stroke-linejoin="round"/><line x1="11" y1="22" x2="37" y2="22" stroke="#1a7848" stroke-width="1.8" stroke-linecap="round"/><circle cx="24" cy="31" r="9" fill="rgba(24,96,64,.1)" stroke="#1a7848" stroke-width="1.4"/></svg> <strong>La Sorcière examine ses fioles...</strong><br><small style="color:var(--silver)">Fermez les yeux et attendez.</small>';
  return null;
}

socket.on('vote_info', ({ total, votes }) => {
  voteTotal = total; voteCount = votes;
  const el = document.getElementById('vote-counter');
  if (el) el.textContent = `${votes}/${total} votes`;
});

// ══════════════════════════════════════════════════════════════
//  RÔLE
// ══════════════════════════════════════════════════════════════
socket.on('your_role', ({ role, lovers: lv }) => {
  const isFirst = myRole === null;
  myRole = role; lovers = lv || [];
  if (myId) revealedRoles[myId] = role;

  const rd = roleData[role] || { svg: ICONS.villager, flavor: '' };
  document.getElementById('rc-ico').innerHTML = rd.svg;
  document.getElementById('rc-name').textContent = role;
  document.getElementById('rc-flav').textContent = rd.flavor;
  const mini = rd.svg.replace(/width="32"/g,'width="22"').replace(/height="32"/g,'height="22"');
  document.getElementById('rmb-ico').innerHTML = mini;
  if (myId) document.getElementById('rc-lov').style.display = lovers.includes(myId) ? 'inline-block' : 'none';
  if (isFirst) setTimeout(() => { document.getElementById('rcw').className = 'visible'; }, 900);
});

// ══════════════════════════════════════════════════════════════
//  POPUPS (haut droite)
// ══════════════════════════════════════════════════════════════
const MAX_POP = 6;
function addPopup(text, type) {
  const stack = document.getElementById('popup-stack');
  while (stack.children.length >= MAX_POP) {
    const old = stack.firstElementChild;
    old.classList.add('leaving');
    setTimeout(() => { if (old.parentNode) old.remove(); }, 320);
    break;
  }
  const div = document.createElement('div');
  const isNarr = ['info','night','day'].includes(type);
  div.className = `pm ${isNarr ? 'narrator' : 't-' + type}`;
  if (isNarr) div.innerHTML = `<span class="nar-tag">Le Narrateur</span>${text}`;
  else div.textContent = text;
  stack.appendChild(div);
  const persist = ['victory','reveal','private','seer','wolf','narrator'].includes(type);
  setTimeout(() => {
    if (div.parentNode) { div.classList.add('leaving'); setTimeout(() => { if (div.parentNode) div.remove(); }, 320); }
  }, persist ? 10000 : 6000);
}

socket.on('message', msg => {
  addPopup(msg.text, msg.type);

  // Parser les révélations pour retourner les cartes
  if (msg.type === 'reveal') {
    // "Nom a été retrouvé mort... Il/Elle était : Rôle"
    // "⚖️ Nom est exécuté... Il/Elle était : Rôle"
    // "Le Chasseur emporte Nom... Il/Elle était : Rôle"
    const m = msg.text.match(/:\s*([A-Za-zÀ-ÿ\-\s]+)$/);
    if (m) {
      const roleFound = m[1].trim();
      // Chercher le nom dans le message
      const nm = msg.text.match(/([A-Za-zÀ-ÿ0-9_\- ]+?)\s+(?:a été|est|emporte)/);
      if (nm) {
        const nameFound = nm[1].replace(/Le Chasseur\s+/, '').trim();
        const player = currentPlayers.find(p => p.name === nameFound);
        if (player && roleFound && roleData[roleFound]) {
          revealedRoles[player.id] = roleFound;
        }
      }
    }
  }
  // Révélation voyante
  if (msg.type === 'seer') {
    const m = msg.text.match(/([^:]+?)\s+est\s*:\s*(.+)/);
    if (m) {
      const nameFound = m[1].trim(), roleFound = m[2].trim();
      const player = currentPlayers.find(p => p.name === nameFound);
      if (player && roleData[roleFound]) revealedRoles[player.id] = roleFound;
    }
  }
  // Fin de partie : révéler tout le monde
  if (msg.type === 'reveal' && msg.text.startsWith('Rôles :')) {
    const parts = msg.text.replace('Rôles : ', '').split(' | ');
    parts.forEach(part => {
      const kv = part.split(' : ');
      if (kv.length === 2) {
        const player = currentPlayers.find(p => p.name === kv[0].trim());
        if (player) revealedRoles[player.id] = kv[1].trim();
      }
    });
  }
});

function sendChat() {
  const inp = document.getElementById('chat-input');
  const txt = inp.value.trim();
  if (!txt) return;
  socket.emit('chat', { text: txt });
  inp.value = '';
}

// ══════════════════════════════════════════════════════════════
//  AFFICHER LE JEU
// ══════════════════════════════════════════════════════════════
function showGame() {
  document.getElementById('screen-lobby').style.display = 'none';
  document.getElementById('screen-waiting').style.display = 'none';
  document.getElementById('screen-game').style.display = 'grid';
  setTimeout(() => openRules(), 700);
}

// ══════════════════════════════════════════════════════════════
//  ACTIONS
// ══════════════════════════════════════════════════════════════
socket.on('action_required', ({ action, victim, potions }) => {
  pendingAction = action;
  showEyes(false);
  const area = document.getElementById('action-area');

  if (action === 'wolf_vote') {
    addPopup('Les loups s\'éveillent. Désignez votre victime.', 'wolf');
    area.innerHTML = `<div class="acard">
      <h4>Désigner une Victime</h4>
      <p>Cliquez sur un joueur au centre ou dans la liste.</p>
      <div id="wolf-target" style="font-size:.76rem;color:var(--silver2);font-style:italic;margin-bottom:.5rem">Aucune cible</div>
      <button class="btn btn-crimson" onclick="confirmWolfVote()">Condamner</button>
    </div>`;
  } else if (action === 'seer') {
    addPopup('La Voyante s\'éveille et scrute les âmes...', 'seer');
    area.innerHTML = `<div class="acard">
      <h4>Percer un Secret</h4>
      <p>Cliquez sur un joueur pour voir son rôle.</p>
      <div id="seer-target" style="font-size:.76rem;color:var(--silver2);font-style:italic;margin-bottom:.5rem">Aucun joueur</div>
      <button class="btn btn-scroll" onclick="confirmSeer()">Révéler</button>
    </div>`;
  } else if (action === 'witch') {
    addPopup(`La Sorcière s'éveille. Victime : ${victim || 'personne'}.`, 'private');
    area.innerHTML = `<div class="acard">
      <h4>Les Potions</h4>
      <p>Victime des loups : <strong style="color:var(--gold2)">${victim || 'personne'}</strong></p>
      ${potions?.life ? `<button class="btn btn-verdant" onclick="witchSave()"><svg width="13" height="13" viewBox="0 0 48 48" fill="none" style="display:inline;vertical-align:middle"><path d="M10,6 L13,6 L18,16 L23,6 L26,6 L22,18 L28,32 L18,28 L8,32 L14,18 Z" stroke="#186040" stroke-width="1.1" fill="rgba(24,96,64,.18)"/></svg> Potion de Vie</button>` : ''}
      ${potions?.death ? `
        <div style="font-size:.73rem;color:var(--silver2);font-style:italic;margin:.5rem 0 .2rem">Cible pour la mort :</div>
        <div id="witch-kill-target" style="font-size:.78rem;color:#e08888;font-style:italic;margin-bottom:.4rem">Aucune cible</div>
        <button class="btn btn-crimson" onclick="witchKill()"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" style="display:inline;vertical-align:middle"><circle cx="8" cy="7" r="5.5" fill="rgba(120,20,20,.15)" stroke="#8a1818" stroke-width="1"/><rect x="4.5" y="11" width="7" height="3.5" rx=".8" stroke="#8a1818" stroke-width="1" fill="rgba(120,20,20,.1)"/><circle cx="5.8" cy="7" r="1.5" fill="#8a1818" opacity=".65"/><circle cx="10.2" cy="7" r="1.5" fill="#8a1818" opacity=".65"/></svg> Potion de Mort</button>` : ''}
      <button class="btn btn-ghost" onclick="witchPass()">Ne rien faire</button>
    </div>`;
  } else if (action === 'cupidon') {
    cupidonSel = [];
    addPopup('Cupidon désigne deux âmes à lier pour l\'éternité...', 'private');
    area.innerHTML = `<div class="acard">
      <h4>Lier Deux Amoureux</h4>
      <p>Cliquez sur deux joueurs différents.</p>
      <div id="cup-sel" style="color:var(--gold2);font-size:.82rem;margin-bottom:.6rem;font-style:italic">Aucun désigné...</div>
      <button class="btn btn-scroll" onclick="confirmCupidon()">Sceller leur destin</button>
    </div>`;
  } else if (action === 'hunter') {
    addPopup('Le Chasseur tombe... son dernier tir est pour vous.', 'narrator');
    area.innerHTML = `<div class="acard">
      <h4>Le Dernier Tir</h4>
      <p>Vous mourez. Emportez quelqu'un avec vous.</p>
      <div id="hunter-target" style="font-size:.76rem;color:var(--silver2);font-style:italic;margin-bottom:.5rem">Aucune cible</div>
      <button class="btn btn-crimson" onclick="confirmHunter()"><svg width="13" height="13" viewBox="0 0 48 48" fill="none" style="display:inline;vertical-align:middle"><line x1="4" y1="31" x2="37" y2="22" stroke="#c8a828" stroke-width="2.8" stroke-linecap="round"/><path d="M5,31 L4,38 L13,35 L14,28 Z" fill="rgba(160,120,24,.28)" stroke="#a09030" stroke-width="1.2" stroke-linejoin="round"/></svg> Tirer</button>
    </div>`;
  }
});

function handleCupSel(id) {
  if (id === myId) return;
  if (!cupidonSel.includes(id) && cupidonSel.length < 2) {
    cupidonSel.push(id);
    const names = cupidonSel.map(i => currentPlayers.find(p => p.id === i)?.name || i);
    const el = document.getElementById('cup-sel');
    if (el) el.textContent = names.join(' & ');
  }
}

function confirmWolfVote()  { if (!selectedPlayerId) return showNotif('Désignez une victime !'); socket.emit('wolf_vote', { targetId: selectedPlayerId }); clearAction('Vote transmis...'); }
function confirmSeer()      { if (!selectedPlayerId) return showNotif('Désignez un joueur !'); socket.emit('seer_check', { targetId: selectedPlayerId }); clearAction('La vision arrive...'); }
function witchSave()        { socket.emit('witch_action', { action: 'save' }); clearAction('Potion de vie versée.'); }
function witchKill()        { if (!selectedPlayerId) return showNotif('Sélectionnez une cible !'); socket.emit('witch_action', { action: 'kill', targetId: selectedPlayerId }); clearAction('Potion de mort versée.'); }
function witchPass()        { socket.emit('witch_pass'); clearAction('La sorcière referme ses fioles.'); }
function confirmCupidon()   { if (cupidonSel.length < 2) return showNotif('Désignez 2 joueurs différents !'); socket.emit('cupidon_choose', { target1Id: cupidonSel[0], target2Id: cupidonSel[1] }); clearAction('Les amoureux sont désignés.'); }
function confirmHunter()    { if (!selectedPlayerId) return showNotif('Désignez une cible !'); socket.emit('hunter_shoot', { targetId: selectedPlayerId }); clearAction('Le coup de feu retentit...'); }
function confirmDayVote()   { if (!selectedPlayerId) return showNotif('Désignez un suspect !'); socket.emit('day_vote', { targetId: selectedPlayerId }); document.getElementById('action-area').innerHTML = '<div class="no-act">Verdict prononcé.<br>En attente du village...</div>'; }
function clearAction(msg)   { pendingAction = null; selectedPlayerId = null; document.getElementById('action-area').innerHTML = `<div class="no-act">${msg}</div>`; }

// ══════════════════════════════════════════════════════════════
//  FIN DE PARTIE
// ══════════════════════════════════════════════════════════════
socket.on('game_over', ({ winner }) => {
  setTheme('night');
  showEyes(false);
  addPopup(`Le destin de Thiercelieux est scellé. Victoire : ${winner}.`, 'victory');
  document.getElementById('action-area').innerHTML = `
    <div class="acard vc" style="text-align:center">
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" style="display:block;margin:0 auto .6rem"><path d="M16,4 L19,11 L27,11 L21,16 L23,23 L16,19 L9,23 L11,16 L5,11 L13,11 Z" stroke="#c49a28" stroke-width="1.2" fill="none"/></svg>
      <h4>Partie Terminée</h4>
      <p style="color:var(--gold2)">Victoire : ${winner}</p>
      <button class="btn btn-scroll" onclick="location.reload()" style="margin-top:.5rem">Nouvelle Partie</button>
    </div>`;
  const ci = document.getElementById('chat-input');
  if (ci) ci.disabled = true;
});

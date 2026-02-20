const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// === ÉTAT DU JEU ===
const rooms = {};

function createRoom(code) {
  rooms[code] = {
    code,
    players: {},
    phase: 'lobby',
    round: 0,
    nightVotes: {},
    dayVotes: {},
    witchPotions: {}, // socketId -> { life: true/false, death: true/false }
    lovers: [],
    hunterPending: null,
    nightKill: null,
    witchExtraKill: null,
    messages: [],
    nightTimeouts: [], // Pour annuler les timeouts en cas de besoin
    nightStep: null,   // Étape nocturne en cours : 'cupidon','wolves','seer','witch'
  };
}

function getRoom(code) { return rooms[code]; }

function generateCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

function assignRoles(players, numPlayers) {
  // Composition équilibrée :
  // 4j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Villageois
  // 5j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Villageois
  // 6j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Chasseur, 2 Villageois
  // 7j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 2 Villageois
  // 8j  : 2 Loups, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 2 Villageois
  // 9j  : 2 Loups, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 3 Villageois
  // 10j : 2 Loups, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 1 PetiteFille, 3 Villageois
  // +de 10j : +1 Loup tous les 4 joueurs, le reste en Villageois

  // Nombre de loups : 1 pour 4-7j, 2 pour 8-11j, 3 pour 12-15j, etc.
  const numWolves = Math.max(1, Math.floor((numPlayers - 1) / 4));

  // Rôles spéciaux disponibles dans l'ordre de priorité
  const allPowers = ['Voyante', 'Sorciere', 'Chasseur', 'Cupidon', 'Petite Fille'];
  // On prend les rôles spéciaux en fonction du nombre de joueurs
  const maxPowers = Math.min(allPowers.length, Math.floor((numPlayers - numWolves) * 0.6));
  const powers = allPowers.slice(0, maxPowers);

  // Le reste sont des villageois (au moins 1 garanti)
  const numVillagers = Math.max(1, numPlayers - numWolves - powers.length);

  const roles = [];
  for (let i = 0; i < numWolves; i++) roles.push('Loup-Garou');
  powers.forEach(p => roles.push(p));
  for (let i = 0; i < numVillagers; i++) roles.push('Villageois');

  // Sécurité : compléter si besoin (ne devrait pas arriver)
  while (roles.length < numPlayers) roles.push('Villageois');

  // Shuffle Fisher-Yates
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }

  const playerList = Object.values(players);
  playerList.forEach((p, i) => { p.role = roles[i]; p.alive = true; });
}

function getAlivePlayers(room) {
  return Object.values(room.players).filter(p => p.alive);
}

function getWolves(room) {
  return Object.values(room.players).filter(p => p.role === 'Loup-Garou' && p.alive);
}

function clearNightTimeouts(room) {
  room.nightTimeouts.forEach(t => clearTimeout(t));
  room.nightTimeouts = [];
}

function addNightTimeout(room, fn, delay) {
  const t = setTimeout(fn, delay);
  room.nightTimeouts.push(t);
  return t;
}

// ── VICTOIRE ──────────────────────────────────────────────────
function checkVictory(room) {
  const alive = getAlivePlayers(room);
  const wolves = alive.filter(p => p.role === 'Loup-Garou');
  const villagers = alive.filter(p => p.role !== 'Loup-Garou');

  // Victoire amoureux : si seulement eux deux restent
  if (room.lovers.length === 2) {
    const l1 = room.players[room.lovers[0]];
    const l2 = room.players[room.lovers[1]];
    if (l1 && l2 && l1.alive && l2.alive && alive.length === 2) {
      return { winner: 'Amoureux', players: [l1.name, l2.name] };
    }
  }

  if (wolves.length === 0) return { winner: 'Villageois' };
  if (wolves.length >= villagers.length) return { winner: 'Loups-Garous' };
  return null;
}

// ── MORT D'UN AMOUREUX ────────────────────────────────────────
function checkLoverDeath(room, deadId) {
  if (!room.lovers.includes(deadId)) return;
  const otherId = room.lovers.find(id => id !== deadId);
  if (!otherId) return;
  const other = room.players[otherId];
  if (other && other.alive) {
    other.alive = false;
    sendMessage(room, `${other.name} ne peut survivre à la mort de son amour... et part rejoindre l'au-delà.`, 'reveal');
    // Si l'autre amoureux est aussi chasseur
    if (other.role === 'Chasseur') {
      room.hunterPending = otherId;
      sendPrivateMessage(otherId, ' Même mourant d\'amour, le Chasseur tire une dernière fois. Désignez votre cible.', 'private');
      io.to(otherId).emit('action_required', { action: 'hunter' });
    }
  }
}

// ── BROADCAST ────────────────────────────────────────────────
function broadcastRoom(room) {
  const playerData = Object.values(room.players).map(p => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
    role: null,
  }));

  io.to(room.code).emit('room_update', {
    players: playerData,
    phase: room.phase,
    round: room.round,
    nightStep: room.nightStep,
  });

  Object.values(room.players).forEach(p => {
    io.to(p.id).emit('your_role', { role: p.role, lovers: room.lovers });
  });
}

function sendMessage(room, text, type = 'info') {
  const msg = { text, type, time: Date.now() };
  room.messages.push(msg);
  io.to(room.code).emit('message', msg);
}

function sendPrivateMessage(socketId, text, type = 'private') {
  io.to(socketId).emit('message', { text, type, time: Date.now() });
}

// ── DÉMARRAGE ────────────────────────────────────────────────
function startGame(room) {
  const players = Object.values(room.players);
  if (players.length < 4) {
    io.to(room.code).emit('error', 'Il faut au moins 4 joueurs !');
    return;
  }

  assignRoles(room.players, players.length);
  room.phase = 'day';
  room.round = 1;

  broadcastRoom(room);

  // Annoncer la composition de la partie
  const roleCounts = {};
  Object.values(room.players).forEach(p => {
    roleCounts[p.role] = (roleCounts[p.role] || 0) + 1;
  });
  const compLines = Object.entries(roleCounts).map(([r, n]) => `${n}× ${r}`).join(' · ');
  sendMessage(room, `La partie commence ! ${players.length} joueurs — ${compLines}`, 'info');
  sendMessage(room, 'Consultez votre rôle (bouton ? en bas à gauche). Présentez-vous au village !', 'info');
  sendMessage(room, `─── JOUR 1 ─── Faites connaissance. Pas de vote ce premier jour — la nuit arrive bientôt.`, 'day');

  // Informer les loups de leurs alliés
  const wolves = getWolves(room);
  if (wolves.length > 1) {
    wolves.forEach(w => {
      const allies = wolves.filter(x => x.id !== w.id).map(x => x.name).join(', ');
      sendPrivateMessage(w.id, `Vos alliés loups : ${allies}`, 'wolf');
    });
  } else if (wolves.length === 1) {
    sendPrivateMessage(wolves[0].id, 'Vous êtes le seul Loup-Garou. Agissez seul dans l\'ombre.', 'wolf');
  }

  // Initialiser les potions de la sorcière (NOTE: "Sorciere" sans accent, cohérent avec assignRoles)
  Object.values(room.players).forEach(p => {
    if (p.role === 'Sorciere') {
      room.witchPotions[p.id] = { life: true, death: true };
    }
  });

  // Jour 1 : pas de vote, juste présentation. La nuit commence après 60 secondes.
  io.to(room.code).emit('vote_info', { total: 0, votes: 0 });
  addNightTimeout(room, () => {
    sendMessage(room, 'Le jour 1 se termine. La nuit tombe...', 'night');
    setTimeout(() => startNightPhase(room), 2000);
  }, 60000);
}

// ══════════════════════════════════════════════════════════════
//  PHASES NOCTURNES SÉQUENTIELLES
//  Ordre : Cupidon (round 1) → Loups → Voyante → Sorcière
// ══════════════════════════════════════════════════════════════

function startNightPhase(room) {
  room.phase = 'night';
  room.nightVotes = {};
  room.nightKill = null;
  room.witchExtraKill = null;
  room.nightStep = null;
  clearNightTimeouts(room);

  sendMessage(room, `─── NUIT ${room.round} ─── Tout le monde ferme les yeux et attend son tour.`, 'night');
  broadcastRoom(room);

  addNightTimeout(room, () => {
    // Cupidon uniquement au round 1
    if (room.round === 1 && room.lovers.length === 0) {
      const cupidon = Object.values(room.players).find(p => p.role === 'Cupidon' && p.alive);
      if (cupidon) {
        stepCupidon(room);
        return;
      }
    }
    stepWolves(room);
  }, 2000);
}

// ── ÉTAPE 1 : CUPIDON ────────────────────────────────────────
function stepCupidon(room) {
  room.nightStep = 'cupidon';
  sendMessage(room, '[CUPIDON] Cupidon ouvre les yeux et choisit deux amoureux. Les autres gardent les yeux fermés.', 'night');
  broadcastRoom(room);

  const cupidon = Object.values(room.players).find(p => p.role === 'Cupidon' && p.alive);
  if (!cupidon) { stepWolves(room); return; }

  sendPrivateMessage(cupidon.id, ' C\'est votre tour ! Sélectionnez deux joueurs dans la liste à gauche, puis cliquez sur "Sceller leur destin". Vous avez 45 secondes.', 'private');
  io.to(cupidon.id).emit('action_required', { action: 'cupidon' });

  addNightTimeout(room, () => {
    if (room.nightStep === 'cupidon') {
      sendMessage(room, 'Cupidon referme les yeux... personne ne tombe amoureux cette nuit.', 'night');
      stepWolves(room);
    }
  }, 45000);
}

// ── ÉTAPE 2 : LOUPS ──────────────────────────────────────────
function stepWolves(room) {
  room.nightStep = 'wolves';
  room.nightVotes = {};
  sendMessage(room, '[LOUPS-GAROUS] Les loups ouvrent les yeux et se concertent en secret. Ils ont 60 secondes pour choisir une victime.', 'night');
  broadcastRoom(room);

  const wolves = getWolves(room);
  wolves.forEach(w => {
    sendPrivateMessage(w.id, `C'est votre tour ! Sélectionnez votre victime dans la liste à gauche puis confirmez. Vous êtes ${wolves.length} loup(s) à voter — la majorité l'emporte.`, 'wolf');
    io.to(w.id).emit('action_required', { action: 'wolf_vote' });
  });

  // Timeout 60 secondes si tous les loups ne votent pas
  addNightTimeout(room, () => {
    if (room.nightStep === 'wolves') {
      // Prendre le vote majoritaire parmi ceux qui ont voté, ou random sinon
      const wolves = getWolves(room);
      const voted = wolves.filter(w => room.nightVotes[w.id]);
      if (voted.length === 0) {
        // Aucun loup n'a voté : choisir une victime au hasard parmi les vivants non-loups
        const targets = getAlivePlayers(room).filter(p => p.role !== 'Loup-Garou');
        if (targets.length > 0) {
          const victim = targets[Math.floor(Math.random() * targets.length)];
          room.nightVotes[wolves[0]?.id || 'auto'] = victim.id;
          sendMessage(room, 'Les loups ont agi dans l\'ombre...', 'night');
        }
      }
      resolveWolfVote(room);
    }
  }, 60000);
}

function resolveWolfVote(room) {
  const wolves = getWolves(room);
  const wolfIds = wolves.map(w => w.id);
  const voteCounts = {};

  wolfIds.forEach(id => {
    const target = room.nightVotes[id];
    if (target) voteCounts[target] = (voteCounts[target] || 0) + 1;
  });

  let nightKill = null;
  let maxVotes = 0;
  Object.entries(voteCounts).forEach(([target, count]) => {
    if (count > maxVotes) { maxVotes = count; nightKill = target; }
  });

  room.nightKill = nightKill;
  stepSeer(room);
}

// ── ÉTAPE 3 : VOYANTE ────────────────────────────────────────
function stepSeer(room) {
  const seer = Object.values(room.players).find(p => p.role === 'Voyante' && p.alive);
  if (!seer) { stepWitch(room); return; }

  room.nightStep = 'seer';
  sendMessage(room, '[VOYANTE] La Voyante ouvre les yeux et consulte les esprits. Les autres gardent les yeux fermés.', 'night');
  broadcastRoom(room);

  sendPrivateMessage(seer.id, ' C\'est votre tour ! Sélectionnez un joueur dans la liste à gauche pour révéler son rôle. Vous avez 45 secondes.', 'private');
  io.to(seer.id).emit('action_required', { action: 'seer' });

  addNightTimeout(room, () => {
    if (room.nightStep === 'seer') {
      sendMessage(room, 'La Voyante referme les yeux sans avoir vu...', 'night');
      stepWitch(room);
    }
  }, 45000);
}

// ── ÉTAPE 4 : SORCIÈRE ───────────────────────────────────────
function stepWitch(room) {
  const witch = Object.values(room.players).find(p => p.role === 'Sorciere' && p.alive);
  if (!witch || !room.witchPotions[witch.id]) { resolveNight(room); return; }

  const potions = room.witchPotions[witch.id];
  if (!potions.life && !potions.death) { resolveNight(room); return; }

  room.nightStep = 'witch';
  sendMessage(room, '[SORCIÈRE] La Sorcière ouvre les yeux et examine ses fioles. Les autres gardent les yeux fermés.', 'night');
  broadcastRoom(room);

  const victim = room.nightKill ? room.players[room.nightKill] : null;
  const victimMsg = victim ? `Les loups vont tuer : ${victim.name}.` : 'Les loups n\'ont tué personne cette nuit.';
  sendPrivateMessage(witch.id, `C'est votre tour ! ${victimMsg} Utilisez vos potions ou passez. Vous avez 45 secondes.`, 'private');
  io.to(witch.id).emit('action_required', {
    action: 'witch',
    victim: victim ? victim.name : null,
    potions: potions,
  });

  addNightTimeout(room, () => {
    if (room.nightStep === 'witch') {
      sendMessage(room, 'La Sorcière referme ses fioles sans agir...', 'night');
      resolveNight(room);
    }
  }, 45000);
}

// ── RÉSOLUTION DE LA NUIT ─────────────────────────────────────
function resolveNight(room) {
  room.nightStep = null;
  clearNightTimeouts(room);

  const killed = [];

  // Victime des loups
  if (room.nightKill && room.players[room.nightKill]?.alive) {
    room.players[room.nightKill].alive = false;
    killed.push(room.nightKill);
  }

  // Victime de la potion de mort
  if (room.witchExtraKill && room.players[room.witchExtraKill]?.alive) {
    room.players[room.witchExtraKill].alive = false;
    killed.push(room.witchExtraKill);
  }

  if (killed.length === 0) {
    sendMessage(room, '─── MATIN ─── Tout le monde ouvre les yeux. Cette nuit, personne n\'a été tué !', 'day');
  } else {
    sendMessage(room, `─── MATIN ─── Tout le monde ouvre les yeux. La nuit a été meurtrière...`, 'day');
    killed.forEach(id => {
      const p = room.players[id];
      sendMessage(room, `${p.name} a été retrouvé(e) mort(e). Il/Elle était : ${p.role}`, 'reveal');
      checkLoverDeath(room, id);
    });
  }

  // Chasseur mort cette nuit ?
  const hunterKilled = killed.find(id => room.players[id]?.role === 'Chasseur');
  if (hunterKilled) {
    room.hunterPending = hunterKilled;
    broadcastRoom(room);
    sendPrivateMessage(hunterKilled, 'Vous êtes tué(e) ! Choisissez un joueur à emporter avec vous.', 'private');
    io.to(hunterKilled).emit('action_required', { action: 'hunter' });
    return; // Attendre le chasseur avant de passer au jour
  }

  const victory = checkVictory(room);
  if (victory) { endGame(room, victory); return; }

  addNightTimeout(room, () => startDayPhase(room), 2000);
}

// ── PHASE DE JOUR ─────────────────────────────────────────────
function startDayPhase(room) {
  room.phase = 'day';
  room.dayVotes = {};
  broadcastRoom(room);
  sendMessage(room, `─── JOUR ${room.round} ─── Débattez, accusez, défendez-vous ! Puis votez pour éliminer un suspect.`, 'day');
  sendMessage(room, `${getAlivePlayers(room).length} joueurs en vie. Cliquez sur un joueur dans la liste, puis "Prononcer la condamnation".`, 'day');

  // Broadcast le nombre de joueurs vivants pour le compteur de vote côté client
  io.to(room.code).emit('vote_info', { total: getAlivePlayers(room).length, votes: 0 });
}

// ── VOTE DE JOUR ──────────────────────────────────────────────
function resolveDayVote(room) {
  const voteCounts = {};
  Object.values(room.dayVotes).forEach(targetId => {
    voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
  });

  // Trouver le max
  let maxVotes = 0;
  Object.values(voteCounts).forEach(count => { if (count > maxVotes) maxVotes = count; });

  // Vérifier s'il y a égalité
  const tied = Object.entries(voteCounts).filter(([, count]) => count === maxVotes);

  if (tied.length > 1 || tied.length === 0) {
    sendMessage(room, 'Égalité ! Le village ne peut se décider... personne n\'est exécuté.', 'info');
  } else {
    const [executed] = tied[0];
    const dead = room.players[executed];
    if (dead) {
      dead.alive = false;
      sendMessage(room, `${dead.name} est exécuté(e) par le village. Il/Elle était : ${dead.role}`, 'reveal');
      checkLoverDeath(room, executed);

      // Chasseur ?
      if (dead.role === 'Chasseur') {
        room.hunterPending = executed;
        broadcastRoom(room);
        sendPrivateMessage(executed, 'Vous êtes mort(e) ! Choisissez un joueur à emporter avec vous.', 'private');
        io.to(executed).emit('action_required', { action: 'hunter' });
        return;
      }
    }
  }

  const victory = checkVictory(room);
  if (victory) { endGame(room, victory); return; }

  room.round++;
  setTimeout(() => startNightPhase(room), 3000);
}

// ── FIN DE PARTIE ─────────────────────────────────────────────
function endGame(room, victory) {
  room.phase = 'end';
  clearNightTimeouts(room);

  const roleReveal = Object.values(room.players).map(p => `${p.name} : ${p.role}`).join(' | ');

  if (victory.winner === 'Amoureux') {
    sendMessage(room, `Les Amoureux gagnent ! ${victory.players.join(' et ')} vivront leur amour pour l'éternité.`, 'victory');
  } else {
    sendMessage(room, `Victoire des ${victory.winner} !`, 'victory');
  }

  sendMessage(room, `Rôles : ${roleReveal}`, 'reveal');
  broadcastRoom(room);
  io.to(room.code).emit('game_over', { winner: victory.winner });
}

// ══════════════════════════════════════════════════════════════
//  SOCKET.IO
// ══════════════════════════════════════════════════════════════

io.on('connection', (socket) => {
  console.log('Connexion:', socket.id);

  socket.on('create_room', ({ name }) => {
    if (!name || !name.trim()) return;
    const code = generateCode();
    createRoom(code);
    const room = getRoom(code);
    room.players[socket.id] = { id: socket.id, name: name.trim(), role: null, alive: true, isHost: true };
    socket.join(code);
    socket.roomCode = code;
    socket.emit('room_created', { code });
    broadcastRoom(room);
  });

  socket.on('join_room', ({ name, code }) => {
    if (!name || !name.trim()) return;
    const room = getRoom(code);
    if (!room) { socket.emit('error', 'Salle introuvable !'); return; }
    if (room.phase !== 'lobby') { socket.emit('error', 'La partie a déjà commencé !'); return; }
    if (Object.keys(room.players).length >= 18) { socket.emit('error', 'Salle pleine !'); return; }

    room.players[socket.id] = { id: socket.id, name: name.trim(), role: null, alive: true, isHost: false };
    socket.join(code);
    socket.roomCode = code;
    socket.emit('room_joined', { code });
    sendMessage(room, `${name.trim()} a rejoint la partie !`, 'info');
    broadcastRoom(room);
  });

  socket.on('start_game', () => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    const player = room.players[socket.id];
    if (!player?.isHost) { socket.emit('error', 'Seul le créateur peut lancer la partie.'); return; }
    startGame(room);
  });

  // ── VOTE DES LOUPS ──
  socket.on('wolf_vote', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'wolves') return;
    const player = room.players[socket.id];
    if (!player || player.role !== 'Loup-Garou' || !player.alive) return;
    if (!room.players[targetId] || !room.players[targetId].alive) return;
    if (room.players[targetId].role === 'Loup-Garou') return; // Ne peut pas voter contre un allié

    room.nightVotes[socket.id] = targetId;
    const wolves = getWolves(room);
    const votedCount = wolves.filter(w => room.nightVotes[w.id]).length;
    sendMessage(room, `Un loup a voté... (${votedCount}/${wolves.length})`, 'night');

    // Si tous les loups ont voté, passer à la suite
    if (votedCount >= wolves.length) {
      clearNightTimeouts(room);
      resolveWolfVote(room);
    }
  });

  // ── VOYANTE ──
  socket.on('seer_check', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'seer') return;
    const player = room.players[socket.id];
    if (!player || player.role !== 'Voyante' || !player.alive) return;

    const target = room.players[targetId];
    if (target) {
      sendPrivateMessage(socket.id, `${target.name} est : ${target.role}`, 'seer');
    }
    clearNightTimeouts(room);
    stepWitch(room);
  });

  // ── SORCIÈRE ──
  socket.on('witch_action', ({ action, targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'witch') return;
    const potions = room.witchPotions[socket.id];
    if (!potions) return;

    if (action === 'save' && potions.life && room.nightKill) {
      potions.life = false;
      room.nightKill = null;
      sendMessage(room, 'La Sorcière a utilisé sa potion de vie !', 'night');
    } else if (action === 'kill' && potions.death && targetId) {
      potions.death = false;
      room.witchExtraKill = targetId;
      sendMessage(room, 'La Sorcière a utilisé sa potion de mort !', 'night');
    }

    clearNightTimeouts(room);
    resolveNight(room);
  });

  socket.on('witch_pass', () => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'witch') return;
    clearNightTimeouts(room);
    resolveNight(room);
  });

  // ── CUPIDON ──
  socket.on('cupidon_choose', ({ target1Id, target2Id }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'cupidon') return;
    if (target1Id === target2Id) return; // Pas le même joueur deux fois
    if (room.players[target1Id] && room.players[target2Id]) {
      room.lovers = [target1Id, target2Id];
      sendPrivateMessage(target1Id, `Vous êtes amoureux(se) de ${room.players[target2Id].name} !`, 'private');
      sendPrivateMessage(target2Id, `Vous êtes amoureux(se) de ${room.players[target1Id].name} !`, 'private');
      sendMessage(room, 'Cupidon a désigné deux amoureux...', 'night');
    }
    clearNightTimeouts(room);
    stepWolves(room);
  });

  // ── CHASSEUR ──
  socket.on('hunter_shoot', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    if (room.players[targetId] && room.players[targetId].alive) {
      room.players[targetId].alive = false;
      sendMessage(room, `Le Chasseur emporte ${room.players[targetId].name} dans la mort ! Il/Elle était : ${room.players[targetId].role}`, 'reveal');
      checkLoverDeath(room, targetId);
    }
    room.hunterPending = null;

    const victory = checkVictory(room);
    if (victory) { endGame(room, victory); return; }

    if (room.phase === 'night') {
      resolveNight(room); // Le chasseur était mort la nuit, continuer la résolution
    } else {
      room.round++;
      setTimeout(() => startNightPhase(room), 3000);
    }
  });

  // ── VOTE DE JOUR ──
  socket.on('day_vote', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.phase !== 'day') return;
    const player = room.players[socket.id];
    if (!player || !player.alive) return;
    if (!room.players[targetId] || !room.players[targetId].alive) return;

    room.dayVotes[socket.id] = targetId;
    const aliveCount = getAlivePlayers(room).length;
    const voteCount = Object.keys(room.dayVotes).length;

    sendMessage(room, `${player.name} a voté. (${voteCount}/${aliveCount})`, 'day');
    io.to(room.code).emit('vote_info', { total: aliveCount, votes: voteCount });

    if (voteCount >= aliveCount) {
      resolveDayVote(room);
    }
  });

  // ── CHAT ──
  socket.on('chat', ({ text }) => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    const player = room.players[socket.id];
    if (!player || !player.alive) return;
    if (!text || !text.trim()) return;

    if (room.phase === 'night' && player.role === 'Loup-Garou') {
      getWolves(room).forEach(w => {
        sendPrivateMessage(w.id, `[Loups] ${player.name} : ${text.trim()}`, 'wolf');
      });
      return;
    }

    if (room.phase === 'day') {
      sendMessage(room, `${player.name} : ${text.trim()}`, 'chat');
    }
  });

  // ── DÉCONNEXION ──
  socket.on('disconnect', () => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    const player = room.players[socket.id];
    if (!player) return;

    sendMessage(room, `${player.name} a quitté la partie.`, 'info');

    if (room.phase === 'lobby') {
      delete room.players[socket.id];
      broadcastRoom(room);
      return;
    }

    // En cours de partie : marquer mort pour ne pas bloquer les phases
    player.alive = false;

    // Si c'était un loup qui devait voter
    if (room.nightStep === 'wolves' && player.role === 'Loup-Garou') {
      const wolves = getWolves(room);
      const votedCount = wolves.filter(w => room.nightVotes[w.id]).length;
      if (wolves.length === 0 || votedCount >= wolves.length) {
        clearNightTimeouts(room);
        resolveWolfVote(room);
      }
    }

    // Si c'était la voyante ou la sorcière
    if (room.nightStep === 'seer' && player.role === 'Voyante') {
      clearNightTimeouts(room);
      stepWitch(room);
    }
    if (room.nightStep === 'witch' && player.role === 'Sorciere') {
      clearNightTimeouts(room);
      resolveNight(room);
    const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// === ÉTAT DU JEU ===
const rooms = {};

function createRoom(code) {
  rooms[code] = {
    code,
    players: {},
    phase: 'lobby',
    round: 0,
    nightVotes: {},
    dayVotes: {},
    witchPotions: {}, // socketId -> { life: true/false, death: true/false }
    lovers: [],
    hunterPending: null,
    nightKill: null,
    witchExtraKill: null,
    messages: [],
    nightTimeouts: [], // Pour annuler les timeouts en cas de besoin
    nightStep: null,   // Étape nocturne en cours : 'cupidon','wolves','seer','witch'
  };
}

function getRoom(code) { return rooms[code]; }

function generateCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

function assignRoles(players, numPlayers) {
  // Composition équilibrée :
  // 4j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Villageois
  // 5j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Villageois
  // 6j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Chasseur, 2 Villageois
  // 7j  : 1 Loup, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 2 Villageois
  // 8j  : 2 Loups, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 2 Villageois
  // 9j  : 2 Loups, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 3 Villageois
  // 10j : 2 Loups, 1 Voyante, 1 Sorcière, 1 Chasseur, 1 Cupidon, 1 PetiteFille, 3 Villageois
  // +de 10j : +1 Loup tous les 4 joueurs, le reste en Villageois

  // Nombre de loups : 1 pour 4-7j, 2 pour 8-11j, 3 pour 12-15j, etc.
  const numWolves = Math.max(1, Math.floor((numPlayers - 1) / 4));

  // Rôles spéciaux disponibles dans l'ordre de priorité
  const allPowers = ['Voyante', 'Sorciere', 'Chasseur', 'Cupidon', 'Petite Fille'];
  // On prend les rôles spéciaux en fonction du nombre de joueurs
  const maxPowers = Math.min(allPowers.length, Math.floor((numPlayers - numWolves) * 0.6));
  const powers = allPowers.slice(0, maxPowers);

  // Le reste sont des villageois (au moins 1 garanti)
  const numVillagers = Math.max(1, numPlayers - numWolves - powers.length);

  const roles = [];
  for (let i = 0; i < numWolves; i++) roles.push('Loup-Garou');
  powers.forEach(p => roles.push(p));
  for (let i = 0; i < numVillagers; i++) roles.push('Villageois');

  // Sécurité : compléter si besoin (ne devrait pas arriver)
  while (roles.length < numPlayers) roles.push('Villageois');

  // Shuffle Fisher-Yates
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }

  const playerList = Object.values(players);
  playerList.forEach((p, i) => { p.role = roles[i]; p.alive = true; });
}

function getAlivePlayers(room) {
  return Object.values(room.players).filter(p => p.alive);
}

function getWolves(room) {
  return Object.values(room.players).filter(p => p.role === 'Loup-Garou' && p.alive);
}

function clearNightTimeouts(room) {
  room.nightTimeouts.forEach(t => clearTimeout(t));
  room.nightTimeouts = [];
}

function addNightTimeout(room, fn, delay) {
  const t = setTimeout(fn, delay);
  room.nightTimeouts.push(t);
  return t;
}

// ── VICTOIRE ──────────────────────────────────────────────────
function checkVictory(room) {
  const alive = getAlivePlayers(room);
  const wolves = alive.filter(p => p.role === 'Loup-Garou');
  const villagers = alive.filter(p => p.role !== 'Loup-Garou');

  // Victoire amoureux : si seulement eux deux restent
  if (room.lovers.length === 2) {
    const l1 = room.players[room.lovers[0]];
    const l2 = room.players[room.lovers[1]];
    if (l1 && l2 && l1.alive && l2.alive && alive.length === 2) {
      return { winner: 'Amoureux', players: [l1.name, l2.name] };
    }
  }

  if (wolves.length === 0) return { winner: 'Villageois' };
  if (wolves.length >= villagers.length) return { winner: 'Loups-Garous' };
  return null;
}

// ── MORT D'UN AMOUREUX ────────────────────────────────────────
function checkLoverDeath(room, deadId) {
  if (!room.lovers.includes(deadId)) return;
  const otherId = room.lovers.find(id => id !== deadId);
  if (!otherId) return;
  const other = room.players[otherId];
  if (other && other.alive) {
    other.alive = false;
    sendMessage(room, `${other.name} ne peut survivre à la mort de son amour... et part rejoindre l'au-delà.`, 'reveal');
    // Si l'autre amoureux est aussi chasseur
    if (other.role === 'Chasseur') {
      room.hunterPending = otherId;
      sendPrivateMessage(otherId, ' Même mourant d\'amour, le Chasseur tire une dernière fois. Désignez votre cible.', 'private');
      io.to(otherId).emit('action_required', { action: 'hunter' });
    }
  }
}

// ── BROADCAST ────────────────────────────────────────────────
function broadcastRoom(room) {
  const playerData = Object.values(room.players).map(p => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
    role: null,
  }));

  io.to(room.code).emit('room_update', {
    players: playerData,
    phase: room.phase,
    round: room.round,
    nightStep: room.nightStep,
  });

  Object.values(room.players).forEach(p => {
    io.to(p.id).emit('your_role', { role: p.role, lovers: room.lovers });
  });
}

function sendMessage(room, text, type = 'info') {
  const msg = { text, type, time: Date.now() };
  room.messages.push(msg);
  io.to(room.code).emit('message', msg);
}

function sendPrivateMessage(socketId, text, type = 'private') {
  io.to(socketId).emit('message', { text, type, time: Date.now() });
}

// ── DÉMARRAGE ────────────────────────────────────────────────
function startGame(room) {
  const players = Object.values(room.players);
  if (players.length < 4) {
    io.to(room.code).emit('error', 'Il faut au moins 4 joueurs !');
    return;
  }

  assignRoles(room.players, players.length);
  room.phase = 'day';
  room.round = 1;

  broadcastRoom(room);

  // Annoncer la composition de la partie
  const roleCounts = {};
  Object.values(room.players).forEach(p => {
    roleCounts[p.role] = (roleCounts[p.role] || 0) + 1;
  });
  const compLines = Object.entries(roleCounts).map(([r, n]) => `${n}× ${r}`).join(' · ');
  sendMessage(room, `La partie commence ! ${players.length} joueurs — ${compLines}`, 'info');
  sendMessage(room, 'Consultez votre rôle (bouton ? en bas à gauche). Présentez-vous au village !', 'info');
  sendMessage(room, `─── JOUR 1 ─── Faites connaissance. Pas de vote ce premier jour — la nuit arrive bientôt.`, 'day');

  // Informer les loups de leurs alliés
  const wolves = getWolves(room);
  if (wolves.length > 1) {
    wolves.forEach(w => {
      const allies = wolves.filter(x => x.id !== w.id).map(x => x.name).join(', ');
      sendPrivateMessage(w.id, `Vos alliés loups : ${allies}`, 'wolf');
    });
  } else if (wolves.length === 1) {
    sendPrivateMessage(wolves[0].id, 'Vous êtes le seul Loup-Garou. Agissez seul dans l\'ombre.', 'wolf');
  }

  // Initialiser les potions de la sorcière (NOTE: "Sorciere" sans accent, cohérent avec assignRoles)
  Object.values(room.players).forEach(p => {
    if (p.role === 'Sorciere') {
      room.witchPotions[p.id] = { life: true, death: true };
    }
  });

  // Jour 1 : pas de vote, présentation rapide. La nuit tombe après 15 secondes.
  io.to(room.code).emit('vote_info', { total: 0, votes: 0 });
  addNightTimeout(room, () => {
    sendMessage(room, 'La nuit tombe sur le village...', 'night');
    setTimeout(() => startNightPhase(room), 2000);
  }, 15000);
}

// ══════════════════════════════════════════════════════════════
//  PHASES NOCTURNES SÉQUENTIELLES
//  Ordre : Cupidon (round 1) → Loups → Voyante → Sorcière
// ══════════════════════════════════════════════════════════════

function startNightPhase(room) {
  room.phase = 'night';
  room.nightVotes = {};
  room.nightKill = null;
  room.witchExtraKill = null;
  room.nightStep = null;
  clearNightTimeouts(room);

  sendMessage(room, `─── NUIT ${room.round} ─── Tout le monde ferme les yeux et attend son tour.`, 'night');
  broadcastRoom(room);

  addNightTimeout(room, () => {
    // Cupidon uniquement au round 1
    if (room.round === 1 && room.lovers.length === 0) {
      const cupidon = Object.values(room.players).find(p => p.role === 'Cupidon' && p.alive);
      if (cupidon) {
        stepCupidon(room);
        return;
      }
    }
    stepWolves(room);
  }, 2000);
}

// ── ÉTAPE 1 : CUPIDON ────────────────────────────────────────
function stepCupidon(room) {
  room.nightStep = 'cupidon';
  sendMessage(room, '[CUPIDON] Cupidon ouvre les yeux et choisit deux amoureux. Les autres gardent les yeux fermés.', 'night');
  broadcastRoom(room);

  const cupidon = Object.values(room.players).find(p => p.role === 'Cupidon' && p.alive);
  if (!cupidon) { stepWolves(room); return; }

  sendPrivateMessage(cupidon.id, ' C\'est votre tour ! Sélectionnez deux joueurs dans la liste à gauche, puis cliquez sur "Sceller leur destin". Vous avez 45 secondes.', 'private');
  io.to(cupidon.id).emit('action_required', { action: 'cupidon' });

  addNightTimeout(room, () => {
    if (room.nightStep === 'cupidon') {
      sendMessage(room, 'Cupidon referme les yeux... personne ne tombe amoureux cette nuit.', 'night');
      stepWolves(room);
    }
  }, 45000);
}

// ── ÉTAPE 2 : LOUPS ──────────────────────────────────────────
function stepWolves(room) {
  room.nightStep = 'wolves';
  room.nightVotes = {};
  sendMessage(room, '[LOUPS-GAROUS] Les loups ouvrent les yeux et se concertent en secret. Ils ont 60 secondes pour choisir une victime.', 'night');
  broadcastRoom(room);

  const wolves = getWolves(room);
  wolves.forEach(w => {
    sendPrivateMessage(w.id, `C'est votre tour ! Sélectionnez votre victime dans la liste à gauche puis confirmez. Vous êtes ${wolves.length} loup(s) à voter — la majorité l'emporte.`, 'wolf');
    io.to(w.id).emit('action_required', { action: 'wolf_vote' });
  });

  // Timeout 60 secondes si tous les loups ne votent pas
  addNightTimeout(room, () => {
    if (room.nightStep === 'wolves') {
      // Prendre le vote majoritaire parmi ceux qui ont voté, ou random sinon
      const wolves = getWolves(room);
      const voted = wolves.filter(w => room.nightVotes[w.id]);
      if (voted.length === 0) {
        // Aucun loup n'a voté : choisir une victime au hasard parmi les vivants non-loups
        const targets = getAlivePlayers(room).filter(p => p.role !== 'Loup-Garou');
        if (targets.length > 0) {
          const victim = targets[Math.floor(Math.random() * targets.length)];
          room.nightVotes[wolves[0]?.id || 'auto'] = victim.id;
          sendMessage(room, 'Les loups ont agi dans l\'ombre...', 'night');
        }
      }
      resolveWolfVote(room);
    }
  }, 60000);
}

function resolveWolfVote(room) {
  const wolves = getWolves(room);
  const wolfIds = wolves.map(w => w.id);
  const voteCounts = {};

  wolfIds.forEach(id => {
    const target = room.nightVotes[id];
    if (target) voteCounts[target] = (voteCounts[target] || 0) + 1;
  });

  let nightKill = null;
  let maxVotes = 0;
  Object.entries(voteCounts).forEach(([target, count]) => {
    if (count > maxVotes) { maxVotes = count; nightKill = target; }
  });

  room.nightKill = nightKill;
  stepSeer(room);
}

// ── ÉTAPE 3 : VOYANTE ────────────────────────────────────────
function stepSeer(room) {
  const seer = Object.values(room.players).find(p => p.role === 'Voyante' && p.alive);
  if (!seer) { stepWitch(room); return; }

  room.nightStep = 'seer';
  sendMessage(room, '[VOYANTE] La Voyante ouvre les yeux et consulte les esprits. Les autres gardent les yeux fermés.', 'night');
  broadcastRoom(room);

  sendPrivateMessage(seer.id, ' C\'est votre tour ! Sélectionnez un joueur dans la liste à gauche pour révéler son rôle. Vous avez 45 secondes.', 'private');
  io.to(seer.id).emit('action_required', { action: 'seer' });

  addNightTimeout(room, () => {
    if (room.nightStep === 'seer') {
      sendMessage(room, 'La Voyante referme les yeux sans avoir vu...', 'night');
      stepWitch(room);
    }
  }, 45000);
}

// ── ÉTAPE 4 : SORCIÈRE ───────────────────────────────────────
function stepWitch(room) {
  const witch = Object.values(room.players).find(p => p.role === 'Sorciere' && p.alive);
  if (!witch || !room.witchPotions[witch.id]) { resolveNight(room); return; }

  const potions = room.witchPotions[witch.id];
  if (!potions.life && !potions.death) { resolveNight(room); return; }

  room.nightStep = 'witch';
  sendMessage(room, '[SORCIÈRE] La Sorcière ouvre les yeux et examine ses fioles. Les autres gardent les yeux fermés.', 'night');
  broadcastRoom(room);

  const victim = room.nightKill ? room.players[room.nightKill] : null;
  const victimMsg = victim ? `Les loups vont tuer : ${victim.name}.` : 'Les loups n\'ont tué personne cette nuit.';
  sendPrivateMessage(witch.id, `C'est votre tour ! ${victimMsg} Utilisez vos potions ou passez. Vous avez 45 secondes.`, 'private');
  io.to(witch.id).emit('action_required', {
    action: 'witch',
    victim: victim ? victim.name : null,
    potions: potions,
  });

  addNightTimeout(room, () => {
    if (room.nightStep === 'witch') {
      sendMessage(room, 'La Sorcière referme ses fioles sans agir...', 'night');
      resolveNight(room);
    }
  }, 45000);
}

// ── RÉSOLUTION DE LA NUIT ─────────────────────────────────────
function resolveNight(room) {
  room.nightStep = null;
  clearNightTimeouts(room);

  const killed = [];

  // Victime des loups
  if (room.nightKill && room.players[room.nightKill]?.alive) {
    room.players[room.nightKill].alive = false;
    killed.push(room.nightKill);
  }

  // Victime de la potion de mort
  if (room.witchExtraKill && room.players[room.witchExtraKill]?.alive) {
    room.players[room.witchExtraKill].alive = false;
    killed.push(room.witchExtraKill);
  }

  if (killed.length === 0) {
    sendMessage(room, '─── MATIN ─── Tout le monde ouvre les yeux. Cette nuit, personne n\'a été tué !', 'day');
  } else {
    sendMessage(room, `─── MATIN ─── Tout le monde ouvre les yeux. La nuit a été meurtrière...`, 'day');
    killed.forEach(id => {
      const p = room.players[id];
      sendMessage(room, `${p.name} a été retrouvé(e) mort(e). Il/Elle était : ${p.role}`, 'reveal');
      checkLoverDeath(room, id);
    });
  }

  // Chasseur mort cette nuit ?
  const hunterKilled = killed.find(id => room.players[id]?.role === 'Chasseur');
  if (hunterKilled) {
    room.hunterPending = hunterKilled;
    broadcastRoom(room);
    sendPrivateMessage(hunterKilled, 'Vous êtes tué(e) ! Choisissez un joueur à emporter avec vous.', 'private');
    io.to(hunterKilled).emit('action_required', { action: 'hunter' });
    return; // Attendre le chasseur avant de passer au jour
  }

  const victory = checkVictory(room);
  if (victory) { endGame(room, victory); return; }

  addNightTimeout(room, () => startDayPhase(room), 2000);
}

// ── PHASE DE JOUR ─────────────────────────────────────────────
function startDayPhase(room) {
  room.phase = 'day';
  room.dayVotes = {};
  broadcastRoom(room);
  sendMessage(room, `─── JOUR ${room.round} ─── Débattez, accusez, défendez-vous ! Puis votez pour éliminer un suspect.`, 'day');
  sendMessage(room, `${getAlivePlayers(room).length} joueurs en vie. Cliquez sur un joueur dans la liste, puis "Prononcer la condamnation".`, 'day');

  // Broadcast le nombre de joueurs vivants pour le compteur de vote côté client
  io.to(room.code).emit('vote_info', { total: getAlivePlayers(room).length, votes: 0 });
}

// ── VOTE DE JOUR ──────────────────────────────────────────────
function resolveDayVote(room) {
  const voteCounts = {};
  Object.values(room.dayVotes).forEach(targetId => {
    voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
  });

  // Trouver le max
  let maxVotes = 0;
  Object.values(voteCounts).forEach(count => { if (count > maxVotes) maxVotes = count; });

  // Vérifier s'il y a égalité
  const tied = Object.entries(voteCounts).filter(([, count]) => count === maxVotes);

  if (tied.length > 1 || tied.length === 0) {
    sendMessage(room, 'Égalité ! Le village ne peut se décider... personne n\'est exécuté.', 'info');
  } else {
    const [executed] = tied[0];
    const dead = room.players[executed];
    if (dead) {
      dead.alive = false;
      sendMessage(room, `${dead.name} est exécuté(e) par le village. Il/Elle était : ${dead.role}`, 'reveal');
      checkLoverDeath(room, executed);

      // Chasseur ?
      if (dead.role === 'Chasseur') {
        room.hunterPending = executed;
        broadcastRoom(room);
        sendPrivateMessage(executed, 'Vous êtes mort(e) ! Choisissez un joueur à emporter avec vous.', 'private');
        io.to(executed).emit('action_required', { action: 'hunter' });
        return;
      }
    }
  }

  const victory = checkVictory(room);
  if (victory) { endGame(room, victory); return; }

  room.round++;
  setTimeout(() => startNightPhase(room), 3000);
}

// ── FIN DE PARTIE ─────────────────────────────────────────────
function endGame(room, victory) {
  room.phase = 'end';
  clearNightTimeouts(room);

  const roleReveal = Object.values(room.players).map(p => `${p.name} : ${p.role}`).join(' | ');

  if (victory.winner === 'Amoureux') {
    sendMessage(room, `Les Amoureux gagnent ! ${victory.players.join(' et ')} vivront leur amour pour l'éternité.`, 'victory');
  } else {
    sendMessage(room, `Victoire des ${victory.winner} !`, 'victory');
  }

  sendMessage(room, `Rôles : ${roleReveal}`, 'reveal');
  broadcastRoom(room);
  io.to(room.code).emit('game_over', { winner: victory.winner });
}

// ══════════════════════════════════════════════════════════════
//  SOCKET.IO
// ══════════════════════════════════════════════════════════════

io.on('connection', (socket) => {
  console.log('Connexion:', socket.id);

  socket.on('create_room', ({ name }) => {
    if (!name || !name.trim()) return;
    const code = generateCode();
    createRoom(code);
    const room = getRoom(code);
    room.players[socket.id] = { id: socket.id, name: name.trim(), role: null, alive: true, isHost: true };
    socket.join(code);
    socket.roomCode = code;
    socket.emit('room_created', { code });
    broadcastRoom(room);
  });

  socket.on('join_room', ({ name, code }) => {
    if (!name || !name.trim()) return;
    const room = getRoom(code);
    if (!room) { socket.emit('error', 'Salle introuvable !'); return; }
    if (room.phase !== 'lobby') { socket.emit('error', 'La partie a déjà commencé !'); return; }
    if (Object.keys(room.players).length >= 18) { socket.emit('error', 'Salle pleine !'); return; }

    room.players[socket.id] = { id: socket.id, name: name.trim(), role: null, alive: true, isHost: false };
    socket.join(code);
    socket.roomCode = code;
    socket.emit('room_joined', { code });
    sendMessage(room, `${name.trim()} a rejoint la partie !`, 'info');
    broadcastRoom(room);
  });

  socket.on('start_game', () => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    const player = room.players[socket.id];
    if (!player?.isHost) { socket.emit('error', 'Seul le créateur peut lancer la partie.'); return; }
    startGame(room);
  });

  // ── VOTE DES LOUPS ──
  socket.on('wolf_vote', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'wolves') return;
    const player = room.players[socket.id];
    if (!player || player.role !== 'Loup-Garou' || !player.alive) return;
    if (!room.players[targetId] || !room.players[targetId].alive) return;
    if (room.players[targetId].role === 'Loup-Garou') return; // Ne peut pas voter contre un allié

    room.nightVotes[socket.id] = targetId;
    const wolves = getWolves(room);
    const votedCount = wolves.filter(w => room.nightVotes[w.id]).length;
    sendMessage(room, `Un loup a voté... (${votedCount}/${wolves.length})`, 'night');

    // Si tous les loups ont voté, passer à la suite
    if (votedCount >= wolves.length) {
      clearNightTimeouts(room);
      resolveWolfVote(room);
    }
  });

  // ── VOYANTE ──
  socket.on('seer_check', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'seer') return;
    const player = room.players[socket.id];
    if (!player || player.role !== 'Voyante' || !player.alive) return;

    const target = room.players[targetId];
    if (target) {
      sendPrivateMessage(socket.id, `${target.name} est : ${target.role}`, 'seer');
    }
    clearNightTimeouts(room);
    stepWitch(room);
  });

  // ── SORCIÈRE ──
  socket.on('witch_action', ({ action, targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'witch') return;
    const potions = room.witchPotions[socket.id];
    if (!potions) return;

    if (action === 'save' && potions.life && room.nightKill) {
      potions.life = false;
      room.nightKill = null;
      sendMessage(room, 'La Sorcière a utilisé sa potion de vie !', 'night');
    } else if (action === 'kill' && potions.death && targetId) {
      potions.death = false;
      room.witchExtraKill = targetId;
      sendMessage(room, 'La Sorcière a utilisé sa potion de mort !', 'night');
    }

    clearNightTimeouts(room);
    resolveNight(room);
  });

  socket.on('witch_pass', () => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'witch') return;
    clearNightTimeouts(room);
    resolveNight(room);
  });

  // ── CUPIDON ──
  socket.on('cupidon_choose', ({ target1Id, target2Id }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.nightStep !== 'cupidon') return;
    if (target1Id === target2Id) return; // Pas le même joueur deux fois
    if (room.players[target1Id] && room.players[target2Id]) {
      room.lovers = [target1Id, target2Id];
      sendPrivateMessage(target1Id, `Vous êtes amoureux(se) de ${room.players[target2Id].name} !`, 'private');
      sendPrivateMessage(target2Id, `Vous êtes amoureux(se) de ${room.players[target1Id].name} !`, 'private');
      sendMessage(room, 'Cupidon a désigné deux amoureux...', 'night');
    }
    clearNightTimeouts(room);
    stepWolves(room);
  });

  // ── CHASSEUR ──
  socket.on('hunter_shoot', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    if (room.players[targetId] && room.players[targetId].alive) {
      room.players[targetId].alive = false;
      sendMessage(room, `Le Chasseur emporte ${room.players[targetId].name} dans la mort ! Il/Elle était : ${room.players[targetId].role}`, 'reveal');
      checkLoverDeath(room, targetId);
    }
    room.hunterPending = null;

    const victory = checkVictory(room);
    if (victory) { endGame(room, victory); return; }

    if (room.phase === 'night') {
      resolveNight(room); // Le chasseur était mort la nuit, continuer la résolution
    } else {
      room.round++;
      setTimeout(() => startNightPhase(room), 3000);
    }
  });

  // ── VOTE DE JOUR ──
  socket.on('day_vote', ({ targetId }) => {
    const room = getRoom(socket.roomCode);
    if (!room || room.phase !== 'day') return;
    const player = room.players[socket.id];
    if (!player || !player.alive) return;
    if (!room.players[targetId] || !room.players[targetId].alive) return;

    room.dayVotes[socket.id] = targetId;
    const aliveCount = getAlivePlayers(room).length;
    const voteCount = Object.keys(room.dayVotes).length;

    sendMessage(room, `${player.name} a voté. (${voteCount}/${aliveCount})`, 'day');
    io.to(room.code).emit('vote_info', { total: aliveCount, votes: voteCount });

    if (voteCount >= aliveCount) {
      resolveDayVote(room);
    }
  });

  // ── CHAT ──
  socket.on('chat', ({ text }) => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    const player = room.players[socket.id];
    if (!player || !player.alive) return;
    if (!text || !text.trim()) return;

    if (room.phase === 'night' && player.role === 'Loup-Garou') {
      getWolves(room).forEach(w => {
        sendPrivateMessage(w.id, `[Loups] ${player.name} : ${text.trim()}`, 'wolf');
      });
      return;
    }

    if (room.phase === 'day') {
      sendMessage(room, `${player.name} : ${text.trim()}`, 'chat');
    }
  });

  // ── DÉCONNEXION ──
  socket.on('disconnect', () => {
    const room = getRoom(socket.roomCode);
    if (!room) return;
    const player = room.players[socket.id];
    if (!player) return;

    sendMessage(room, `${player.name} a quitté la partie.`, 'info');

    if (room.phase === 'lobby') {
      delete room.players[socket.id];
      broadcastRoom(room);
      return;
    }

    // En cours de partie : marquer mort pour ne pas bloquer les phases
    player.alive = false;

    // Si c'était un loup qui devait voter
    if (room.nightStep === 'wolves' && player.role === 'Loup-Garou') {
      const wolves = getWolves(room);
      const votedCount = wolves.filter(w => room.nightVotes[w.id]).length;
      if (wolves.length === 0 || votedCount >= wolves.length) {
        clearNightTimeouts(room);
        resolveWolfVote(room);
      }
    }

    // Si c'était la voyante ou la sorcière
    if (room.nightStep === 'seer' && player.role === 'Voyante') {
      clearNightTimeouts(room);
      stepWitch(room);
    }
    if (room.nightStep === 'witch' && player.role === 'Sorciere') {
      clearNightTimeouts(room);
      resolveNight(room);
    }
    if (room.nightStep === 'cupidon' && player.role === 'Cupidon') {
      clearNightTimeouts(room);
      stepWolves(room);
    }

    broadcastRoom(room);
  });
});
server.listen(process.env.PORT || 3000, () => {
  console.log('Serveur Loup-Garou lancé sur http://localhost:' + (process.env.PORT || 3000));
});
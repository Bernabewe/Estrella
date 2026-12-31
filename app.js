'use strict';
/* Estrella — marcador de partida de 8 rondas.
   - Un solo teléfono: todo local, guardado en localStorage.
   - Varios teléfonos: sala con código (PeerJS/WebRTC, sin servidor propio).
     El anfitrión guarda el estado y lo comparte en vivo; cada jugador
     elige su nombre y solo puede mover sus propios puntos. */

const ROUNDS = 8;
const AMOUNTS = [1, 5, 10, 20, 50, 100];
const LS_KEY = 'estrella-partida-v1';
const LS_ROOM = 'estrella-sala-v1';
const LS_LOCAL = 'estrella-local-v1'; // preferencias de este teléfono: cantidad, borrador de nombres
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let state = load() || {players: [], round: 0, history: [], started: false, finished: false};
let setupNames = state.players.length ? state.players.map((p) => p.name) : ['', '', '', ''];
let myAmount = 10;
try {
  const local = JSON.parse(localStorage.getItem(LS_LOCAL));
  if (local && Number.isFinite(local.myAmount)) myAmount = local.myAmount;
  if (local && Array.isArray(local.setupNames) && local.setupNames.length >= 2 && !state.players.length) setupNames = local.setupNames;
} catch (e) { /* sin preferencias guardadas */ }
function saveLocal() {
  localStorage.setItem(LS_LOCAL, JSON.stringify({myAmount, setupNames}));
}
let myIndex = null; // jugador que soy en modo sala

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY));
    if (raw && Array.isArray(raw.players)) return raw;
  } catch (e) { /* empezar de cero */ }
  return null;
}
function save() { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
function show(viewId) {
  ['viewSetup', 'viewGame', 'viewFinal'].forEach((v) => $(v).classList.toggle('hidden', v !== viewId));
  window.scrollTo({top: 0});
}
const total = (p) => p.scores.reduce((a, b) => a + b, 0);
const fmt = (n) => (n > 0 ? '+' + n : String(n));
const isHostLike = () => net.role !== 'guest';

/* ================= Red: salas entre teléfonos ================= */
const net = {role: 'solo', peer: null, conns: new Set(), hostConn: null, code: null};
function setBadge(text) {
  const b = $('connBadge');
  b.textContent = text || '';
  b.classList.toggle('hidden', !text);
}
const roomId = (code) => 'estrella-bernardo-' + code.toLowerCase();
function makeCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({length: 5}, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}
function saveRoom() {
  if (net.role === 'solo') localStorage.removeItem(LS_ROOM);
  else localStorage.setItem(LS_ROOM, JSON.stringify({role: net.role, code: net.code, myIndex, myName: myIndex !== null && state.players[myIndex] ? state.players[myIndex].name : null}));
}
function broadcast() {
  if (net.role !== 'host') return;
  const msg = {type: 'state', state};
  net.conns.forEach((c) => { try { c.send(msg); } catch (e) { /* conexión caída */ } });
}
function dispatch(action) {
  if (net.role === 'guest') {
    if (net.hostConn && net.hostConn.open) net.hostConn.send({type: 'action', action});
    else alert('Sin conexión con la sala. Revisa tu internet o vuelve a unirte con el código.');
    return;
  }
  applyAction(action, 'host');
}
function createRoom(existingCode) {
  if (typeof Peer === 'undefined') { alert('No se pudo cargar la conexión entre teléfonos. Revisa tu internet.'); return; }
  leaveRoom(false);
  const code = existingCode || makeCode();
  net.peer = new Peer(roomId(code));
  net.role = 'host'; net.code = code;
  setBadge('Creando sala…');
  net.peer.on('open', () => {
    saveRoom();
    setBadge('Sala ' + code + ' · anfitrión');
    renderRoomInfo();
  });
  net.peer.on('connection', (conn) => {
    net.conns.add(conn);
    conn.on('open', () => { conn.send({type: 'state', state}); renderRoomInfo(); });
    conn.on('data', (data) => { if (data && data.type === 'action') applyAction(data.action, conn.peer); });
    conn.on('close', () => { net.conns.delete(conn); renderRoomInfo(); });
    conn.on('error', () => { net.conns.delete(conn); renderRoomInfo(); });
  });
  net.peer.on('error', (err) => {
    if (err && err.type === 'unavailable-id' && !existingCode) { createRoom(); return; }
    setBadge('Error de sala');
    alert('No se pudo crear la sala. Inténtalo de nuevo.');
  });
  renderRoomInfo();
}
function joinRoom(code) {
  code = String(code || '').trim().toUpperCase();
  if (code.length !== 5) { alert('Escribe el código de 5 letras de la sala.'); return; }
  if (typeof Peer === 'undefined') { alert('No se pudo cargar la conexión entre teléfonos. Revisa tu internet.'); return; }
  leaveRoom(false);
  net.peer = new Peer();
  net.role = 'guest'; net.code = code;
  setBadge('Conectando a ' + code + '…');
  net.peer.on('open', () => {
    const conn = net.peer.connect(roomId(code), {reliable: true});
    net.hostConn = conn;
    conn.on('open', () => {
      saveRoom();
      setBadge('Sala ' + code + ' · conectado');
      renderRoomInfo();
    });
    conn.on('data', (data) => {
      if (data && data.type === 'state') {
        state = data.state;
        save(); // copia local: si cierras la página, recuperas el marcador
        restoreMyIndex();
        if (state && state.started) {
          if (state.finished) renderFinal(); else { renderGame(); show('viewGame'); }
        } else show('viewSetup');
        renderRoomInfo();
      }
    });
    conn.on('close', () => setBadge('Sala ' + code + ' · desconectado'));
    conn.on('error', () => setBadge('Sala ' + code + ' · sin conexión'));
  });
  net.peer.on('error', () => {
    setBadge('No se encontró la sala');
    alert('No se encontró la sala ' + code + '. Revisa el código y que el anfitrión tenga la página abierta.');
  });
  renderRoomInfo();
}
function leaveRoom(clearSaved = true) {
  try { if (net.peer) net.peer.destroy(); } catch (e) { /* ya cerrado */ }
  net.role = 'solo'; net.peer = null; net.conns = new Set(); net.hostConn = null; net.code = null;
  if (clearSaved) { myIndex = null; localStorage.removeItem(LS_ROOM); }
  setBadge('');
  renderRoomInfo();
}
function restoreMyIndex() {
  if (myIndex !== null && state.players[myIndex]) return;
  try {
    const saved = JSON.parse(localStorage.getItem(LS_ROOM));
    if (saved && saved.myName) {
      const i = state.players.findIndex((p) => p.name === saved.myName);
      if (i >= 0) myIndex = i;
    }
  } catch (e) { /* sin identidad guardada */ }
}
function renderRoomInfo() {
  const info = $('roomInfo'), actions = $('roomActions'), bar = $('roomBar');
  if (!info) return;
  if (net.role === 'solo') {
    info.classList.add('hidden'); actions.classList.add('hidden'); bar.classList.add('hidden');
    return;
  }
  info.classList.remove('hidden'); actions.classList.remove('hidden'); bar.classList.remove('hidden');
  const link = location.origin + location.pathname + '?sala=' + net.code;
  const text = net.role === 'host'
    ? `Código de la sala: <strong style="font-size:26px;letter-spacing:.2em">${esc(net.code)}</strong><br>` +
      `Teléfonos conectados: ${net.conns.size + 1} (contigo)<br><span style="font-weight:600">${esc(link)}</span>`
    : `Estás en la sala <strong>${esc(net.code)}</strong>. El anfitrión controla las rondas; tú mueves tus puntos.`;
  info.innerHTML = text;
  bar.innerHTML = text;
  $('setupPanel').classList.toggle('hidden', net.role === 'guest');
}
$('btnCreateRoom').addEventListener('click', () => {
  startGameFromSetup(true);
  createRoom();
  renderGame();
  show('viewGame');
});
$('btnJoinRoom').addEventListener('click', () => joinRoom($('joinCode').value));
$('btnLeaveRoom').addEventListener('click', () => { leaveRoom(); renderSetup(); show('viewSetup'); });
$('btnCopyLink').addEventListener('click', async () => {
  const link = location.origin + location.pathname + '?sala=' + net.code;
  try { await navigator.clipboard.writeText(link); $('btnCopyLink').textContent = '¡Enlace copiado!'; }
  catch (e) { prompt('Copia el enlace de la sala:', link); }
  setTimeout(() => { $('btnCopyLink').textContent = 'Copiar enlace de la sala'; }, 2200);
});

/* ================= Lógica (la aplica el anfitrión o el teléfono único) ================= */
function applyAction(a, senderId) {
  if (!state || !a || !a.type) return;
  const senderIndex = state.players.findIndex((p) => p.ownerId === senderId);
  switch (a.type) {
    case 'claim': {
      const i = Number(a.player);
      if (!state.players[i]) return;
      if (state.players[i].ownerId && state.players[i].ownerId !== senderId) return; // ya es de otro teléfono
      state.players.forEach((p) => { if (p.ownerId === senderId) p.ownerId = null; });
      state.players[i].ownerId = senderId;
      break;
    }
    case 'addPlayer': {
      const name = String(a.name || '').trim().slice(0, 24);
      if (!name || state.players.length >= 12) return;
      state.players.forEach((p) => { if (p.ownerId === senderId) p.ownerId = null; });
      state.players.push({name, scores: Array(ROUNDS).fill(0), ownerId: senderId});
      break;
    }
    case 'adjust': {
      const i = Number(a.player);
      const delta = Math.trunc(Number(a.delta));
      if (!state.players[i] || !delta || Math.abs(delta) > 9999) return;
      // En sala, cada quien mueve solo sus puntos.
      if (net.role === 'host' && senderId !== 'host' && senderIndex !== i) return;
      if (net.role === 'host' && senderId === 'host' && myIndex !== null && myIndex !== i) return;
      state.players[i].scores[state.round] += delta;
      state.history.push({player: i, round: state.round, delta, by: senderId});
      break;
    }
    case 'undo': {
      // Deshace el último cambio propio (en local, el último en general).
      for (let h = state.history.length - 1; h >= 0; h--) {
        if (net.role === 'host' && state.history[h].by !== senderId) continue;
        const last = state.history.splice(h, 1)[0];
        state.players[last.player].scores[last.round] -= last.delta;
        state.round = last.round;
        break;
      }
      break;
    }
    case 'setRound': {
      if (senderId !== 'host') return;
      const r = Number(a.round);
      if (r >= 0 && r < ROUNDS) state.round = r;
      break;
    }
    case 'resetScores': {
      if (senderId !== 'host') return;
      state.players.forEach((p) => { p.scores = Array(ROUNDS).fill(0); });
      state.round = 0; state.history = []; state.finished = false;
      break;
    }
    case 'finish': {
      if (senderId !== 'host') return;
      state.finished = true;
      break;
    }
    case 'unfinish': {
      if (senderId !== 'host') return;
      state.finished = false;
      break;
    }
  }
  save();
  broadcast();
  if (state.finished) renderFinal();
  else { renderGame(); if (net.role !== 'solo') show('viewGame'); }
}

/* ================= Configuración ================= */
function renderSetup() {
  const wrap = $('playerInputs');
  wrap.innerHTML = '';
  setupNames.forEach((name, i) => {
    const row = document.createElement('div');
    row.className = 'player-input-row';
    row.innerHTML = `<span class="star">⭐</span>
      <input type="text" maxlength="24" placeholder="Jugador ${i + 1}" value="${esc(name)}" aria-label="Nombre del jugador ${i + 1}">
      <button type="button" class="btn-remove" aria-label="Quitar jugador ${i + 1}">✕</button>`;
    row.querySelector('input').addEventListener('input', (e) => { setupNames[i] = e.target.value; saveLocal(); });
    row.querySelector('.btn-remove').addEventListener('click', () => {
      if (setupNames.length <= 2) { alert('La partida necesita al menos 2 jugadores.'); return; }
      setupNames.splice(i, 1);
      saveLocal();
      renderSetup();
    });
    wrap.appendChild(row);
  });
  $('btnResume').classList.toggle('hidden', !(state.started && state.players.length >= 2));
}
$('btnAddPlayer').addEventListener('click', () => {
  if (setupNames.length >= 12) { alert('Máximo 12 jugadores.'); return; }
  setupNames.push('');
  saveLocal();
  renderSetup();
  const inputs = $('playerInputs').querySelectorAll('input');
  inputs[inputs.length - 1].focus();
});
function startGameFromSetup(forRoom) {
  const names = setupNames.map((n, i) => n.trim() || ('Jugador ' + (i + 1)));
  const samePlayers = state.players.length === names.length &&
    state.players.every((p, i) => p.name === names[i]);
  if (state.started && !samePlayers && !forRoom &&
      !confirm('Cambiaron los jugadores: se empezará una partida nueva y se borrarán los puntos guardados. ¿Seguir?')) return false;
  if (!samePlayers || !state.started) {
    state = {
      players: names.map((name) => ({name, scores: Array(ROUNDS).fill(0), ownerId: null})),
      round: 0, history: [], started: true, finished: false
    };
    myIndex = null;
  }
  save();
  return true;
}
$('btnStart').addEventListener('click', () => {
  if (net.role === 'guest') return;
  if (!startGameFromSetup(false)) return;
  broadcast();
  renderGame();
  show('viewGame');
});
$('btnResume').addEventListener('click', () => { renderGame(); show('viewGame'); });

/* ================= Partida ================= */
function currentAmount() {
  const custom = parseInt($('customAmount').value, 10);
  if (Number.isFinite(custom) && custom > 0) return Math.min(custom, 9999);
  return myAmount;
}
function renderAmounts() {
  $('amountChips').innerHTML = AMOUNTS.map((a) =>
    `<button type="button" class="amount-chip ${myAmount === a && !$('customAmount').value ? 'selected' : ''}" data-amount="${a}">${a}</button>`).join('');
  $('amountChips').querySelectorAll('[data-amount]').forEach((b) => b.addEventListener('click', () => {
    myAmount = Number(b.dataset.amount);
    saveLocal();
    $('customAmount').value = '';
    renderAmounts();
    renderPlayers();
  }));
}
$('customAmount').addEventListener('input', () => { renderAmounts(); renderPlayers(); });

function renderClaim() {
  const panel = $('claimPanel');
  if (net.role === 'solo' || myIndex !== null) { panel.classList.add('hidden'); return; }
  panel.classList.remove('hidden');
  const free = state.players.map((p, i) => ({p, i})).filter(({p}) => !p.ownerId);
  panel.innerHTML = `
    <h3>¿Quién eres?</h3>
    <p class="hint">Elige tu nombre para manejar tus puntos desde este teléfono.</p>
    ${free.map(({p, i}) => `<button type="button" class="btn btn-gold claim-btn" data-claim="${i}">Soy ${esc(p.name)}</button>`).join('')}
    <div class="join-row">
      <input id="myName" type="text" maxlength="24" placeholder="O escribe tu nombre" aria-label="Tu nombre">
      <button id="btnAddMe" class="btn btn-secondary" type="button">Entrar</button>
    </div>`;
  panel.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => {
    myIndex = Number(b.dataset.claim);
    if (net.role === 'host') state.players[myIndex].ownerId = 'host';
    dispatch({type: 'claim', player: myIndex});
    saveRoom();
    renderGame();
  }));
  $('btnAddMe').addEventListener('click', () => {
    const name = $('myName').value.trim();
    if (!name) { alert('Escribe tu nombre.'); return; }
    myIndex = state.players.length;
    dispatch({type: 'addPlayer', name});
    saveRoom();
  });
}
function canMove(i) {
  if (net.role === 'solo') return true;
  return myIndex === i;
}
function renderPlayers() {
  const amount = currentAmount();
  const best = Math.max(...state.players.map(total));
  $('playerCards').innerHTML = state.players.map((p, i) => `
    <div class="player-card ${total(p) === best && best !== 0 ? 'leader' : ''} ${myIndex === i ? 'mine' : ''}">
      <div class="player-head">
        <div>
          <div class="player-name">${esc(p.name)} ${myIndex === i ? '<span class="leader-badge">📱 Tú</span>' : ''} ${total(p) === best && best !== 0 ? '<span class="leader-badge">⭐ Va ganando</span>' : ''}</div>
          <div class="player-round-points">Esta ronda: ${fmt(p.scores[state.round])} puntos</div>
        </div>
        <div class="player-total">${total(p)}</div>
      </div>
      <div class="score-btns">
        <button type="button" class="score-btn minus" data-player="${i}" data-delta="-1" ${canMove(i) ? '' : 'disabled'}>− ${amount}</button>
        <button type="button" class="score-btn plus" data-player="${i}" data-delta="1" ${canMove(i) ? '' : 'disabled'}>+ ${amount}</button>
      </div>
      ${net.role !== 'solo' && !canMove(i) ? `<div class="lock-note">${p.ownerId ? '🔒 Sus puntos los maneja su teléfono' : 'Sin teléfono todavía'}</div>` : ''}
    </div>`).join('');
  $('playerCards').querySelectorAll('.score-btn').forEach((b) => b.addEventListener('click', () => {
    const delta = Number(b.dataset.delta) * currentAmount();
    if (navigator.vibrate) navigator.vibrate(30);
    dispatch({type: 'adjust', player: Number(b.dataset.player), delta});
  }));
}
function renderTable() {
  const head = '<tr><th>Jugador</th>' +
    Array.from({length: ROUNDS}, (_, r) => `<th class="${r === state.round ? 'current-round' : ''}">R${r + 1}</th>`).join('') +
    '<th>Total</th></tr>';
  const rows = state.players.map((p) => '<tr><td>' + esc(p.name) + '</td>' +
    p.scores.map((s, r) => `<td class="${r === state.round ? 'current-round' : ''}">${s === 0 ? '·' : fmt(s)}</td>`).join('') +
    `<td class="total">${total(p)}</td></tr>`).join('');
  $('scoreTable').innerHTML = head + rows;
}
function renderGame() {
  if (!state.players.length) return;
  $('roundTitle').textContent = `Ronda ${state.round + 1} de ${ROUNDS}`;
  $('roundDots').innerHTML = Array.from({length: ROUNDS}, (_, r) =>
    `<span class="round-dot ${r < state.round ? 'done' : ''} ${r === state.round ? 'current' : ''}"></span>`).join('');
  $('btnPrevRound').disabled = state.round === 0 || !isHostLike();
  $('btnNextRound').disabled = state.round === ROUNDS - 1 || !isHostLike();
  $('btnNextRound').textContent = state.round === ROUNDS - 1 ? '⭐' : '→';
  $('btnUndo').disabled = state.history.length === 0;
  $('btnFinish').disabled = !isHostLike();
  $('btnResetScores').disabled = !isHostLike();
  $('btnEditPlayers').disabled = !isHostLike();
  renderClaim();
  renderAmounts();
  renderPlayers();
  renderTable();
  renderRoomInfo();
}
$('btnPrevRound').addEventListener('click', () => dispatch({type: 'setRound', round: state.round - 1}));
$('btnNextRound').addEventListener('click', () => dispatch({type: 'setRound', round: state.round + 1}));
$('btnUndo').addEventListener('click', () => dispatch({type: 'undo'}));
$('btnResetScores').addEventListener('click', () => {
  if (!confirm('¿Reiniciar todos los puntos a cero? Los nombres se quedan guardados.')) return;
  dispatch({type: 'resetScores'});
});
function editPlayers() {
  if (!isHostLike()) return;
  setupNames = state.players.map((p) => p.name);
  renderSetup();
  show('viewSetup');
}
$('btnEditPlayers').addEventListener('click', editPlayers);
$('btnFinalEdit').addEventListener('click', editPlayers);

/* ================= Final ================= */
function renderFinal() {
  const ranked = state.players
    .map((p) => ({name: p.name, points: total(p)}))
    .sort((a, b) => b.points - a.points);
  const winners = ranked.filter((p) => p.points === ranked[0].points);
  $('winnerTitle').textContent = winners.length > 1
    ? '¡Empate entre ' + winners.map((w) => w.name).join(' y ') + '!'
    : '¡Ganó ' + winners[0].name + '!';
  const medals = ['🥇', '🥈', '🥉'];
  $('podium').innerHTML = ranked.map((p, i) => `
    <div class="podium-row ${i === 0 ? 'first' : ''}">
      <span>${medals[i] || '⭐'} ${esc(p.name)}</span>
      <span class="podium-points">${p.points} pts</span>
    </div>`).join('');
  $('btnPlayAgain').disabled = !isHostLike();
  $('btnFinalEdit').disabled = !isHostLike();
  show('viewFinal');
}
$('btnFinish').addEventListener('click', () => dispatch({type: 'finish'}));
$('btnBackToGame').addEventListener('click', () => {
  if (isHostLike()) dispatch({type: 'unfinish'});
  else { renderGame(); show('viewGame'); }
});
$('btnPlayAgain').addEventListener('click', () => dispatch({type: 'resetScores'}));

window.addEventListener('beforeunload', () => { save(); saveLocal(); saveRoom(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { save(); saveLocal(); saveRoom(); }
});

/* Arranque */
(function init() {
  renderSetup();
  const params = new URLSearchParams(location.search);
  const sala = params.get('sala');
  if (sala) {
    show('viewSetup');
    $('joinCode').value = sala.toUpperCase();
    joinRoom(sala);
    return;
  }
  // Si había una sala guardada, volver a ella automáticamente al reabrir.
  try {
    const savedRoom = JSON.parse(localStorage.getItem(LS_ROOM));
    if (savedRoom && savedRoom.code && savedRoom.role === 'guest') {
      if (state.started && state.players.length >= 2) { restoreMyIndex(); renderGame(); show('viewGame'); }
      joinRoom(savedRoom.code);
      return;
    }
    if (savedRoom && savedRoom.code && savedRoom.role === 'host' && state.started) {
      restoreMyIndex();
      createRoom(savedRoom.code);
      renderGame();
      show('viewGame');
      return;
    }
  } catch (e) { /* sin sala guardada */ }
  if (state.started && state.players.length >= 2) { renderGame(); show('viewGame'); }
})();

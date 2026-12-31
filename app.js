'use strict';
/* Estrella — marcador de partida de 8 rondas.
   Nombres, puntos por ronda y ronda actual se guardan en localStorage. */

const ROUNDS = 8;
const AMOUNTS = [1, 5, 10, 20, 50, 100];
const LS_KEY = 'estrella-partida-v1';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let state = load() || {players: [], round: 0, amount: 10, history: [], started: false};
let setupNames = state.players.length ? state.players.map((p) => p.name) : ['', '', '', ''];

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

/* ---------- Configuración ---------- */
function renderSetup() {
  const wrap = $('playerInputs');
  wrap.innerHTML = '';
  setupNames.forEach((name, i) => {
    const row = document.createElement('div');
    row.className = 'player-input-row';
    row.innerHTML = `<span class="star">⭐</span>
      <input type="text" maxlength="24" placeholder="Jugador ${i + 1}" value="${esc(name)}" aria-label="Nombre del jugador ${i + 1}">
      <button type="button" class="btn-remove" aria-label="Quitar jugador ${i + 1}">✕</button>`;
    row.querySelector('input').addEventListener('input', (e) => { setupNames[i] = e.target.value; });
    row.querySelector('.btn-remove').addEventListener('click', () => {
      if (setupNames.length <= 2) { alert('La partida necesita al menos 2 jugadores.'); return; }
      setupNames.splice(i, 1);
      renderSetup();
    });
    wrap.appendChild(row);
  });
  $('btnResume').classList.toggle('hidden', !(state.started && state.players.length >= 2));
}
$('btnAddPlayer').addEventListener('click', () => {
  if (setupNames.length >= 12) { alert('Máximo 12 jugadores.'); return; }
  setupNames.push('');
  renderSetup();
  const inputs = $('playerInputs').querySelectorAll('input');
  inputs[inputs.length - 1].focus();
});
$('btnStart').addEventListener('click', () => {
  const names = setupNames.map((n, i) => n.trim() || ('Jugador ' + (i + 1)));
  const samePlayers = state.players.length === names.length &&
    state.players.every((p, i) => p.name === names[i]);
  if (state.started && !samePlayers &&
      !confirm('Cambiaron los jugadores: se empezará una partida nueva y se borrarán los puntos guardados. ¿Seguir?')) return;
  if (!samePlayers || !state.started) {
    state = {
      players: names.map((name) => ({name, scores: Array(ROUNDS).fill(0)})),
      round: 0, amount: state.amount || 10, history: [], started: true
    };
  }
  save();
  renderGame();
  show('viewGame');
});
$('btnResume').addEventListener('click', () => { renderGame(); show('viewGame'); });

/* ---------- Partida ---------- */
function currentAmount() {
  const custom = parseInt($('customAmount').value, 10);
  if (Number.isFinite(custom) && custom > 0) return Math.min(custom, 9999);
  return state.amount;
}
function renderAmounts() {
  $('amountChips').innerHTML = AMOUNTS.map((a) =>
    `<button type="button" class="amount-chip ${state.amount === a && !$('customAmount').value ? 'selected' : ''}" data-amount="${a}">${a}</button>`).join('');
  $('amountChips').querySelectorAll('[data-amount]').forEach((b) => b.addEventListener('click', () => {
    state.amount = Number(b.dataset.amount);
    $('customAmount').value = '';
    save();
    renderAmounts();
    renderPlayers();
  }));
}
$('customAmount').addEventListener('input', () => { renderAmounts(); renderPlayers(); });

function renderPlayers() {
  const amount = currentAmount();
  const best = Math.max(...state.players.map(total));
  $('playerCards').innerHTML = state.players.map((p, i) => `
    <div class="player-card ${total(p) === best && best !== 0 ? 'leader' : ''}">
      <div class="player-head">
        <div>
          <div class="player-name">${esc(p.name)} ${total(p) === best && best !== 0 ? '<span class="leader-badge">⭐ Va ganando</span>' : ''}</div>
          <div class="player-round-points">Esta ronda: ${fmt(p.scores[state.round])} puntos</div>
        </div>
        <div class="player-total">${total(p)}</div>
      </div>
      <div class="score-btns">
        <button type="button" class="score-btn minus" data-player="${i}" data-delta="-1">− ${amount}</button>
        <button type="button" class="score-btn plus" data-player="${i}" data-delta="1">+ ${amount}</button>
      </div>
    </div>`).join('');
  $('playerCards').querySelectorAll('.score-btn').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.player);
    const delta = Number(b.dataset.delta) * currentAmount();
    state.players[i].scores[state.round] += delta;
    state.history.push({player: i, round: state.round, delta});
    if (navigator.vibrate) navigator.vibrate(30);
    save();
    renderPlayers();
    renderTable();
    $('btnUndo').disabled = false;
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
  $('roundTitle').textContent = `Ronda ${state.round + 1} de ${ROUNDS}`;
  $('roundDots').innerHTML = Array.from({length: ROUNDS}, (_, r) =>
    `<span class="round-dot ${r < state.round ? 'done' : ''} ${r === state.round ? 'current' : ''}"></span>`).join('');
  $('btnPrevRound').disabled = state.round === 0;
  $('btnNextRound').disabled = state.round === ROUNDS - 1;
  $('btnNextRound').textContent = state.round === ROUNDS - 1 ? '⭐' : '→';
  $('btnUndo').disabled = state.history.length === 0;
  renderAmounts();
  renderPlayers();
  renderTable();
}
$('btnPrevRound').addEventListener('click', () => {
  if (state.round > 0) { state.round--; save(); renderGame(); }
});
$('btnNextRound').addEventListener('click', () => {
  if (state.round < ROUNDS - 1) { state.round++; save(); renderGame(); }
});
$('btnUndo').addEventListener('click', () => {
  const last = state.history.pop();
  if (!last) return;
  state.players[last.player].scores[last.round] -= last.delta;
  state.round = last.round;
  save();
  renderGame();
});
$('btnResetScores').addEventListener('click', () => {
  if (!confirm('¿Reiniciar todos los puntos a cero? Los nombres se quedan guardados.')) return;
  state.players.forEach((p) => { p.scores = Array(ROUNDS).fill(0); });
  state.round = 0;
  state.history = [];
  save();
  renderGame();
});
function editPlayers() {
  setupNames = state.players.map((p) => p.name);
  renderSetup();
  show('viewSetup');
}
$('btnEditPlayers').addEventListener('click', editPlayers);
$('btnFinalEdit').addEventListener('click', editPlayers);

/* ---------- Final ---------- */
$('btnFinish').addEventListener('click', () => {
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
  show('viewFinal');
});
$('btnBackToGame').addEventListener('click', () => { renderGame(); show('viewGame'); });
$('btnPlayAgain').addEventListener('click', () => {
  state.players.forEach((p) => { p.scores = Array(ROUNDS).fill(0); });
  state.round = 0;
  state.history = [];
  save();
  renderGame();
  show('viewGame');
});

/* Arranque */
renderSetup();
if (state.started && state.players.length >= 2) { renderGame(); show('viewGame'); }

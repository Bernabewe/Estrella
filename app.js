'use strict';

const ROUNDS = 8;
const MAX_PLAYERS = 12;
const LS_KEY = 'estrella-partida-v1';
const LS_LOCAL = 'estrella-local-v1';

const $ = (id) => document.getElementById(id);

function blankScores() { return Array(ROUNDS).fill(0); }
function defaultState() {
  return { players: [], round: 0, started: false, finished: false, history: [] };
}

let state = defaultState();
try {
  const saved = JSON.parse(localStorage.getItem(LS_KEY));
  if (saved && Array.isArray(saved.players)) state = Object.assign(defaultState(), saved);
} catch (e) { /* partida nueva */ }
if (!Array.isArray(state.history)) state.history = [];
state.players.forEach((p) => {
  if (!Array.isArray(p.scores) || p.scores.length !== ROUNDS) p.scores = blankScores();
});

let setupNames = state.players.length ? state.players.map((p) => p.name) : ['', ''];
try {
  const local = JSON.parse(localStorage.getItem(LS_LOCAL));
  if (local && Array.isArray(local.setupNames) && local.setupNames.length >= 2 && !state.players.length) {
    setupNames = local.setupNames;
  }
} catch (e) { /* sin borrador */ }

// Entrada de cada jugador en su tarjeta: número escrito y signo elegido (+ suma / − resta)
const inputs = {}; // índice -> {value: string, sign: 1|-1}
function inputOf(i) {
  if (!inputs[i]) inputs[i] = { value: '', sign: 1 };
  return inputs[i];
}

function save() { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
function saveLocal() { localStorage.setItem(LS_LOCAL, JSON.stringify({ setupNames })); }
window.addEventListener('beforeunload', () => { save(); saveLocal(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { save(); saveLocal(); }
});

function show(viewId) {
  ['viewSetup', 'viewGame', 'viewFinish'].forEach((id) => { $(id).hidden = id !== viewId; });
  window.scrollTo(0, 0);
}
function totalOf(player) { return player.scores.reduce((a, b) => a + b, 0); }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- Jugadores ---------- */
function renderSetup() {
  const list = $('setupList');
  list.innerHTML = '';
  setupNames.forEach((name, i) => {
    const row = document.createElement('div');
    row.className = 'setup-row';
    row.innerHTML =
      '<span class="setup-num">' + (i + 1) + '</span>' +
      '<input type="text" maxlength="24" placeholder="Nombre del jugador" autocomplete="off" value="' + escapeHtml(name) + '">' +
      '<button type="button" class="btn btn-remove" aria-label="Quitar jugador" ' +
      (setupNames.length <= 2 ? 'disabled' : '') + '>✕</button>';
    row.querySelector('input').addEventListener('input', (e) => { setupNames[i] = e.target.value; saveLocal(); });
    row.querySelector('.btn-remove').addEventListener('click', () => {
      setupNames.splice(i, 1);
      saveLocal();
      renderSetup();
    });
    list.appendChild(row);
  });
  $('btnAddPlayer').disabled = setupNames.length >= MAX_PLAYERS;
}

$('btnAddPlayer').addEventListener('click', () => {
  if (setupNames.length >= MAX_PLAYERS) return;
  setupNames.push('');
  saveLocal();
  renderSetup();
  const inputsEls = $('setupList').querySelectorAll('input');
  inputsEls[inputsEls.length - 1].focus();
});

$('btnStart').addEventListener('click', () => {
  const names = setupNames.map((n) => n.trim()).filter(Boolean);
  const err = $('setupError');
  if (names.length < 2) {
    err.textContent = 'Escribe al menos 2 nombres para empezar.';
    err.hidden = false;
    return;
  }
  err.hidden = true;
  setupNames = names;
  saveLocal();
  const samePlayers = state.players.length === names.length &&
    state.players.every((p, i) => p.name === names[i]);
  if (!samePlayers) {
    state = defaultState();
    state.players = names.map((name) => ({ name, scores: blankScores() }));
  }
  state.started = true;
  state.finished = false;
  save();
  renderGame();
  show('viewGame');
});

/* ---------- Partida ---------- */
function leaderIndex() {
  let best = -1, bestTotal = -Infinity, tie = false;
  state.players.forEach((p, i) => {
    const t = totalOf(p);
    if (t > bestTotal) { bestTotal = t; best = i; tie = false; }
    else if (t === bestTotal) { tie = true; }
  });
  return tie ? -1 : best;
}

function applyPoints(i) {
  const inp = inputOf(i);
  const amount = Number(inp.value);
  if (!inp.value.trim() || !Number.isFinite(amount) || amount === 0) return;
  const delta = inp.sign * Math.abs(amount);
  state.players[i].scores[state.round] += delta;
  state.history.push({ player: i, round: state.round, delta });
  inp.value = '';
  save();
  renderGame();
}

function undoPlayer(i) {
  for (let h = state.history.length - 1; h >= 0; h--) {
    if (state.history[h].player === i) {
      const move = state.history.splice(h, 1)[0];
      state.players[i].scores[move.round] -= move.delta;
      save();
      renderGame();
      return;
    }
  }
}

function editCell(i, r) {
  const p = state.players[i];
  const current = p.scores[r];
  const answer = window.prompt(
    'Puntos de ' + p.name + ' en la ronda ' + (r + 1) + ':', String(current));
  if (answer === null) return;
  const value = Number(answer.trim());
  if (answer.trim() === '' || !Number.isFinite(value)) return;
  const delta = value - current;
  if (delta === 0) return;
  p.scores[r] = value;
  state.history.push({ player: i, round: r, delta });
  save();
  renderGame();
}

function renderGame() {
  $('roundLabel').textContent = 'Ronda ' + (state.round + 1) + ' de ' + ROUNDS;
  $('roundDots').innerHTML = Array.from({ length: ROUNDS }, (_, r) =>
    '<span class="dot' + (r === state.round ? ' active' : (r < state.round ? ' done' : '')) + '"></span>').join('');
  $('btnPrevRound').disabled = state.round === 0;
  $('btnNextRound').disabled = state.round === ROUNDS - 1;
  $('btnFinish').textContent = state.round === ROUNDS - 1 ? 'Terminar partida 🏁' : 'Terminar partida antes 🏁';

  const leader = leaderIndex();
  const list = $('playersList');
  list.innerHTML = '';
  state.players.forEach((p, i) => {
    const inp = inputOf(i);
    const hasMoves = state.history.some((h) => h.player === i);
    const card = document.createElement('div');
    card.className = 'card player-card' + (i === leader ? ' leader' : '');
    card.innerHTML =
      '<div class="player-head">' +
        '<span class="player-name">' + escapeHtml(p.name) + (i === leader ? ' ⭐' : '') + '</span>' +
        '<span class="player-total">' + totalOf(p) + ' pts</span>' +
      '</div>' +
      '<div class="player-round">Esta ronda: <strong>' + p.scores[state.round] + '</strong></div>' +
      '<div class="entry-row">' +
        '<div class="sign-toggle" role="group" aria-label="Suma o resta">' +
          '<button type="button" class="btn btn-sign btn-plus' + (inp.sign === 1 ? ' selected' : '') + '" aria-label="Sumar">+</button>' +
          '<button type="button" class="btn btn-sign btn-minus' + (inp.sign === -1 ? ' selected' : '') + '" aria-label="Restar">−</button>' +
        '</div>' +
        '<input type="number" inputmode="numeric" class="points-input" placeholder="Puntos" value="' + escapeHtml(inp.value) + '">' +
        '<button type="button" class="btn btn-apply">Registrar</button>' +
      '</div>' +
      '<button type="button" class="btn btn-undo" ' + (hasMoves ? '' : 'disabled') + '>↩ Regresar último movimiento</button>';

    const inputEl = card.querySelector('.points-input');
    inputEl.addEventListener('input', (e) => { inp.value = e.target.value; });
    inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyPoints(i); });
    card.querySelector('.btn-plus').addEventListener('click', () => { inp.sign = 1; renderGame(); refocus(i); });
    card.querySelector('.btn-minus').addEventListener('click', () => { inp.sign = -1; renderGame(); refocus(i); });
    card.querySelector('.btn-apply').addEventListener('click', () => applyPoints(i));
    card.querySelector('.btn-undo').addEventListener('click', () => undoPlayer(i));
    list.appendChild(card);
  });

  renderTable(leader);
}

function refocus(i) {
  const els = document.querySelectorAll('.points-input');
  if (els[i]) els[i].focus();
}

function renderTable(leader) {
  const head = '<tr><th>Jugador</th>' +
    Array.from({ length: ROUNDS }, (_, r) =>
      '<th class="' + (r === state.round ? 'current-col' : '') + '">R' + (r + 1) + '</th>').join('') +
    '<th class="total-col">Total</th></tr>';
  const rows = state.players.map((p, i) =>
    '<tr' + (i === leader ? ' class="leader-row"' : '') + '>' +
    '<td class="name-cell">' + escapeHtml(p.name) + (i === leader ? ' ⭐' : '') + '</td>' +
    p.scores.map((s, r) =>
      '<td class="score-cell' + (r === state.round ? ' current-col' : '') + '" data-player="' + i + '" data-round="' + r + '" title="Toca para corregir">' + s + '</td>').join('') +
    '<td class="total-col">' + totalOf(p) + '</td></tr>').join('');
  $('scoreTable').innerHTML = head + rows;
  $('scoreTable').querySelectorAll('.score-cell').forEach((cell) => {
    cell.addEventListener('click', () => editCell(Number(cell.dataset.player), Number(cell.dataset.round)));
  });
}

$('btnPrevRound').addEventListener('click', () => {
  if (state.round > 0) { state.round--; save(); renderGame(); }
});
$('btnNextRound').addEventListener('click', () => {
  if (state.round < ROUNDS - 1) { state.round++; save(); renderGame(); }
});

$('btnReset').addEventListener('click', () => {
  if (!window.confirm('¿Reiniciar los puntos de todos? Los nombres se quedan.')) return;
  state.players.forEach((p) => { p.scores = blankScores(); });
  state.round = 0;
  state.history = [];
  state.finished = false;
  save();
  renderGame();
});

$('btnEditPlayers').addEventListener('click', () => {
  setupNames = state.players.map((p) => p.name);
  saveLocal();
  renderSetup();
  show('viewSetup');
});

/* ---------- Resultado ---------- */
function renderFinish() {
  const ranked = state.players
    .map((p) => ({ name: p.name, total: totalOf(p) }))
    .sort((a, b) => b.total - a.total);
  const top = ranked[0].total;
  const winners = ranked.filter((r) => r.total === top);
  $('winnerTitle').textContent = winners.length > 1
    ? '¡Empate entre ' + winners.map((w) => w.name).join(' y ') + '!'
    : '¡Ganó ' + winners[0].name + '!';
  const medals = ['🥇', '🥈', '🥉'];
  $('podium').innerHTML = ranked.map((r, i) =>
    '<div class="podium-row"><span>' + (medals[i] || '⭐') + ' ' + escapeHtml(r.name) + '</span><strong>' + r.total + ' pts</strong></div>'
  ).join('');
}

$('btnFinish').addEventListener('click', () => {
  state.finished = true;
  save();
  renderFinish();
  show('viewFinish');
});
$('btnBackToGame').addEventListener('click', () => {
  state.finished = false;
  save();
  renderGame();
  show('viewGame');
});
$('btnPlayAgain').addEventListener('click', () => {
  state.players.forEach((p) => { p.scores = blankScores(); });
  state.round = 0;
  state.history = [];
  state.finished = false;
  save();
  renderGame();
  show('viewGame');
});
$('btnNewPlayers').addEventListener('click', () => {
  setupNames = state.players.map((p) => p.name);
  saveLocal();
  renderSetup();
  show('viewSetup');
});

/* Arranque: recuperar la partida guardada */
renderSetup();
if (state.started && state.players.length >= 2) {
  if (state.finished) { renderFinish(); show('viewFinish'); }
  else { renderGame(); show('viewGame'); }
} else {
  show('viewSetup');
}

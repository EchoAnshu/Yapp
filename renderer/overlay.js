'use strict';

const api = window.yappOverlay;
const card = document.getElementById('card');
const titleNode = document.getElementById('title');
const detailNode = document.getElementById('detail');
const timerNode = document.getElementById('timer');
const undoButton = document.getElementById('undo');
const stopButton = document.getElementById('stop');
const cancelButton = document.getElementById('cancel');
const bars = Array.from(document.querySelectorAll('.bars i'));

let ticker = 0;
let startedAt = 0;
let levels = [0, 0, 0, 0];

function applyLevels() {
  bars.forEach((bar, index) => {
    const value = Math.max(0, Math.min(1, Number(levels[index]) || 0));
    bar.style.transform = 'scaleY(' + Math.max(0.2, value).toFixed(3) + ')';
  });
}

function formatTime(ms) {
  const secs = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
}

function stopTicker() {
  if (!ticker) return;
  clearInterval(ticker);
  ticker = 0;
}

function tick() {
  if (card.dataset.kind !== 'listening') {
    stopTicker();
    return;
  }
  timerNode.textContent = formatTime(Date.now() - startedAt);
  levels = levels.map((value) => value * 0.8);
  applyLevels();
}

function resetMeter() {
  levels = [0, 0, 0, 0];
  applyLevels();
}

function render(info) {
  const data = info && typeof info === 'object' ? info : {};
  const kind = typeof data.kind === 'string' ? data.kind : 'starting';
  card.dataset.kind = kind;
  titleNode.textContent = data.title ? String(data.title) : '';
  detailNode.textContent = data.detail ? String(data.detail) : '';
  undoButton.hidden = !data.canUndo;
  stopButton.hidden = !data.canStop;
  cancelButton.hidden = !data.canCancel;
  undoButton.disabled = false;
  stopButton.disabled = false;
  cancelButton.disabled = false;
  document.title = titleNode.textContent || 'Yapp';

  if (kind === 'listening') {
    startedAt = Date.now() - (Number(data.elapsedMs) || 0);
    timerNode.hidden = false;
    resetMeter();
    tick();
    if (!ticker) ticker = setInterval(tick, 100);
  } else {
    stopTicker();
    timerNode.hidden = true;
    timerNode.textContent = '0:00';
    resetMeter();
  }
}

function onLevel(value) {
  if (card.dataset.kind !== 'listening') return;
  levels.shift();
  levels.push(Math.max(0, Math.min(1, Number(value) || 0)));
  applyLevels();
  timerNode.textContent = formatTime(Date.now() - startedAt);
}

function requestStop() {
  if (stopButton.hidden || stopButton.disabled) return;
  stopButton.disabled = true;
  api.stop();
}

function requestCancel() {
  if (cancelButton.hidden || cancelButton.disabled) return false;
  cancelButton.disabled = true;
  api.cancel();
  return true;
}

undoButton.addEventListener('click', () => {
  if (undoButton.hidden || undoButton.disabled) return;
  undoButton.disabled = true;
  api.undo();
});

stopButton.addEventListener('click', requestStop);
cancelButton.addEventListener('click', requestCancel);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.repeat) return;
  if (requestCancel()) event.preventDefault();
});

api.onState(render);
api.onLevel(onLevel);

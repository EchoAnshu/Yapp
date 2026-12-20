'use strict';

const api = window.yappOverlay;
const card = document.getElementById('card');
const titleNode = document.getElementById('title');
const detailNode = document.getElementById('detail');
const timerNode = document.getElementById('timer');
const stopButton = document.getElementById('stop');
const cancelButton = document.getElementById('cancel');
const bars = Array.from(document.querySelectorAll('.bars i'));
const LEVEL_CLASSES = ['lvl-0', 'lvl-1', 'lvl-2', 'lvl-3', 'lvl-4'];

let ticker = 0;
let startedAt = 0;
let levels = [0, 0, 0, 0];

function levelClass(value) {
  const v = Math.max(0, Math.min(1, Number(value) || 0));
  if (v >= 0.72) return LEVEL_CLASSES[4];
  if (v >= 0.48) return LEVEL_CLASSES[3];
  if (v >= 0.24) return LEVEL_CLASSES[2];
  if (v >= 0.08) return LEVEL_CLASSES[1];
  return LEVEL_CLASSES[0];
}

function applyLevels() {
  bars.forEach((bar, index) => {
    const value = levels[index] || 0;
    for (const name of LEVEL_CLASSES) {
      if (name !== levelClass(value)) bar.classList.remove(name);
    }
    bar.classList.add(levelClass(value));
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
  stopButton.hidden = !data.canStop;
  cancelButton.hidden = !data.canCancel;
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

stopButton.addEventListener('click', () => {
  stopButton.disabled = true;
  api.stop();
});

cancelButton.addEventListener('click', () => {
  cancelButton.disabled = true;
  api.cancel();
});

api.onState(render);
api.onLevel(onLevel);

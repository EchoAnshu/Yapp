'use strict';

const MAX_HISTORY = 300;
const TYPING_WPM = 40;

function countWords(text) {
  const s = String(text || '').trim();
  return s ? s.split(/\s+/).length : 0;
}

function sanitizeEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const out = typeof entry.out === 'string' ? entry.out : '';
  const raw = typeof entry.raw === 'string' ? entry.raw : '';
  if (!out && !raw) return null;
  const t = Number.isFinite(entry.t) ? entry.t : Date.now();
  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 64) : String(t),
    t,
    raw,
    out,
    words: Number.isFinite(entry.words) ? entry.words : countWords(out),
    rw: Number.isFinite(entry.rw) ? entry.rw : countWords(raw),
    secs: Number.isFinite(entry.secs) && entry.secs > 0 ? entry.secs : 0,
    mode: entry.mode === 'raw' ? 'raw' : entry.mode === 'command' ? 'command' : 'clean'
  };
}

function sanitizeHistory(list) {
  return (Array.isArray(list) ? list : []).map(sanitizeEntry).filter(Boolean).slice(0, MAX_HISTORY);
}

function addEntry(history, entry) {
  const clean = sanitizeEntry(entry);
  if (!clean) return Array.isArray(history) ? history : [];
  return [clean, ...(Array.isArray(history) ? history : [])].slice(0, MAX_HISTORY);
}

function removeEntry(history, id) {
  return (Array.isArray(history) ? history : []).filter((entry) => entry.id !== id);
}

function searchHistory(history, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return history;
  return history.filter((entry) => entry.out.toLowerCase().includes(q) || entry.raw.toLowerCase().includes(q));
}

function dayStart(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function weekStart(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

function computeStats(history, now) {
  const list = Array.isArray(history) ? history : [];
  const d0 = dayStart(now);
  const w0 = weekStart(now);
  let wordsToday = 0;
  let dictationsToday = 0;
  let wordsWeek = 0;
  let totalWords = 0;
  let totalSecs = 0;
  let savedMinutes = 0;
  for (const h of list) {
    totalWords += h.words;
    totalSecs += h.secs;
    savedMinutes += h.words / TYPING_WPM - h.secs / 60;
    if (h.t >= w0) wordsWeek += h.words;
    if (h.t >= d0) {
      wordsToday += h.words;
      dictationsToday += 1;
    }
  }
  return {
    wordsToday,
    dictationsToday,
    wordsWeek,
    totalWords,
    totalDictations: list.length,
    avgWpm: totalSecs > 3 ? Math.round(totalWords / (totalSecs / 60)) : 0,
    savedMinutes: Math.max(0, savedMinutes)
  };
}

module.exports = {
  MAX_HISTORY,
  TYPING_WPM,
  countWords,
  sanitizeEntry,
  sanitizeHistory,
  addEntry,
  removeEntry,
  searchHistory,
  computeStats,
  dayStart,
  weekStart
};

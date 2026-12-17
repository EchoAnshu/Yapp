'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_HISTORY,
  countWords,
  sanitizeEntry,
  sanitizeHistory,
  addEntry,
  removeEntry,
  searchHistory,
  computeStats,
  dayStart,
  weekStart
} = require('../src/history');

test('countWords handles empty and spaced text', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords('   '), 0);
  assert.equal(countWords(' one  two\nthree '), 3);
});

test('sanitizeEntry fills defaults and rejects empty entries', () => {
  assert.equal(sanitizeEntry(null), null);
  assert.equal(sanitizeEntry({ out: '', raw: '' }), null);
  const entry = sanitizeEntry({ t: 123, out: 'hello there', raw: 'hello there' });
  assert.equal(entry.id, '123');
  assert.equal(entry.words, 2);
  assert.equal(entry.rw, 2);
  assert.equal(entry.secs, 0);
  assert.equal(entry.mode, 'clean');
});

test('sanitizeHistory drops garbage and caps size', () => {
  const list = sanitizeHistory([null, { out: 'ok' }, 'nope', { raw: 'r' }]);
  assert.equal(list.length, 2);
  const many = Array.from({ length: MAX_HISTORY + 25 }, (_, i) => ({ t: i, out: 'w' + i }));
  assert.equal(sanitizeHistory(many).length, MAX_HISTORY);
  assert.deepEqual(sanitizeHistory('nope'), []);
});

test('addEntry prepends newest and caps size', () => {
  let list = [];
  for (let i = 0; i < MAX_HISTORY + 5; i++) list = addEntry(list, { t: i, out: 'w' + i });
  assert.equal(list.length, MAX_HISTORY);
  assert.equal(list[0].out, 'w' + (MAX_HISTORY + 4));
  assert.equal(addEntry(list, null).length, MAX_HISTORY);
});

test('removeEntry removes only the matching id', () => {
  const list = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(removeEntry(list, 'a'), [{ id: 'b' }]);
  assert.equal(removeEntry(list, 'zzz').length, 2);
});

test('searchHistory matches output and raw text', () => {
  const list = [
    { id: '1', out: 'Hello Yapp', raw: 'hello yap' },
    { id: '2', out: 'Buy bread', raw: 'buy bread' }
  ];
  assert.equal(searchHistory(list, 'yapp').length, 1);
  assert.equal(searchHistory(list, 'yap').length, 1);
  assert.equal(searchHistory(list, 'BREAD').length, 1);
  assert.equal(searchHistory(list, '  ').length, 2);
});

test('computeStats aggregates today, week and totals', () => {
  const now = new Date(2026, 11, 17, 12, 0, 0).getTime();
  const today = dayStart(now) + 2 * 3600 * 1000;
  const yesterday = dayStart(now) - 12 * 3600 * 1000;
  const lastWeek = dayStart(now) - 8 * 24 * 3600 * 1000;
  assert.equal(weekStart(now), new Date(2026, 11, 14, 0, 0, 0).getTime());

  const history = [
    { t: today, out: 'one two three four five', raw: 'one two three four five', words: 5, rw: 5, secs: 2 },
    { t: yesterday, out: 'a b c d e f g h i j', raw: '', words: 10, rw: 0, secs: 5 },
    { t: lastWeek, out: '', raw: 'r', words: 20, rw: 1, secs: 10 }
  ];
  const stats = computeStats(history, now);
  assert.equal(stats.wordsToday, 5);
  assert.equal(stats.dictationsToday, 1);
  assert.equal(stats.wordsWeek, 15);
  assert.equal(stats.totalWords, 35);
  assert.equal(stats.totalDictations, 3);
  assert.equal(stats.avgWpm, 124);
  const expectedSaved = 5 / 40 - 2 / 60 + 10 / 40 - 5 / 60 + 20 / 40 - 10 / 60;
  assert.ok(Math.abs(stats.savedMinutes - expectedSaved) < 1e-9);
});

test('computeStats copes with no data', () => {
  const stats = computeStats([], Date.now());
  assert.equal(stats.wordsToday, 0);
  assert.equal(stats.avgWpm, 0);
  assert.equal(stats.savedMinutes, 0);
});

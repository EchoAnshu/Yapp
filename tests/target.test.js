'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeExe,
  hasWindowIdentity,
  sameTarget,
  legacyForegroundTarget,
  captureForegroundTarget,
  resolvePasteTarget
} = require('../src/target');

const edge = { hwnd: 98638, pid: 45312, exe: 'msedge.exe', name: 'Microsoft Edge', title: 'Inbox - Gmail' };
const legacyEdge = { exe: 'msedge.exe', name: 'Microsoft Edge', title: 'Inbox - Gmail' };

test('target: executable names normalize case and strip paths', () => {
  assert.equal(normalizeExe('C:\\Program Files\\MSEdge\\MSEDGE.EXE'), 'msedge');
  assert.equal(normalizeExe('Code.exe'), 'code');
  assert.equal(normalizeExe(''), '');
  assert.equal(normalizeExe(null), '');
});

test('target: only records with a window handle or process identity are paste-safe', () => {
  assert.equal(hasWindowIdentity(edge), true);
  assert.equal(hasWindowIdentity({ pid: 42, exe: 'notepad.exe' }), true);
  assert.equal(hasWindowIdentity(legacyEdge), false);
  assert.equal(hasWindowIdentity({ hwnd: 0, pid: 0, exe: 'msedge.exe' }), false);
  assert.equal(hasWindowIdentity(null), false);
});

test('target: a stale strong foreground cache is never used as a paste target', () => {
  assert.equal(legacyForegroundTarget({ foreground: edge }), null);
  assert.deepEqual(legacyForegroundTarget({ foreground: legacyEdge }), legacyEdge);
  assert.equal(legacyForegroundTarget({ foreground: null }), null);
  assert.equal(legacyForegroundTarget(null), null);
});

test('target: sameTarget requires a matching window or process identity', () => {
  assert.equal(sameTarget(edge, { ...edge }), true);
  assert.equal(sameTarget(edge, { ...edge, hwnd: 111 }), false);
  assert.equal(sameTarget(edge, { ...edge, pid: 999 }), false);
  assert.equal(sameTarget(edge, { ...edge, exe: 'notepad.exe', name: 'Notepad' }), false);
  assert.equal(sameTarget({ pid: 42, exe: 'notepad.exe' }, { pid: 42, exe: 'notepad.exe' }), true);
  assert.equal(sameTarget(edge, legacyEdge), false);
  assert.equal(sameTarget(legacyEdge, legacyEdge), false);
  assert.equal(sameTarget(edge, null), false);
});

test('target: a strong captured target is re-validated at paste time', async () => {
  const calls = [];
  const helper = { alive: true, target: async () => { calls.push('target'); return edge; } };
  const result = await resolvePasteTarget(helper, edge, async (expected) => {
    calls.push(['wait', expected.hwnd]);
    return true;
  }, 10);
  assert.deepEqual(result, { target: edge, ok: true, changed: false });
  assert.deepEqual(calls, [['wait', edge.hwnd]]);

  const changed = await resolvePasteTarget(helper, edge, async () => false, 10);
  assert.deepEqual(changed, { target: edge, ok: false, changed: true });
});

test('target: a strong target is accepted if current matches right after initial wait', async () => {
  const helper = {
    alive: true,
    current: async () => edge,
    focusTarget: async () => { throw new Error('should not need focus'); }
  };
  const result = await resolvePasteTarget(helper, edge, async () => false, 10);
  assert.deepEqual(result, { target: edge, ok: true, changed: false });
});

test('target: a strong target is refocused when Yapp still holds the foreground', async () => {
  const calls = [];
  let focused = false;
  const helper = {
    alive: true,
    current: async () => { calls.push('current'); return null; },
    focusTarget: async (target) => { calls.push(['focus', target.hwnd]); focused = true; return true; }
  };
  const result = await resolvePasteTarget(helper, edge, async () => {
    calls.push('wait');
    return focused;
  }, 10);
  assert.deepEqual(result, { target: edge, ok: true, changed: false });
  assert.deepEqual(calls, ['wait', 'current', ['focus', edge.hwnd], 'wait']);
});

test('target: a strong target is not snatched back from another external app', async () => {
  const other = { hwnd: 222, pid: 999, exe: 'notepad.exe', name: 'Notepad', title: 'notes.txt' };
  let focusCalled = false;
  const helper = {
    alive: true,
    current: async () => other,
    focusTarget: async () => { focusCalled = true; return true; }
  };
  const result = await resolvePasteTarget(helper, edge, async () => false, 10);
  assert.deepEqual(result, { target: edge, ok: false, changed: true });
  assert.equal(focusCalled, false);
});

test('target: focus restore failure stays a changed-target copy', async () => {
  const helper = {
    alive: true,
    current: async () => null,
    focusTarget: async () => false
  };
  const result = await resolvePasteTarget(helper, edge, async () => false, 10);
  assert.deepEqual(result, { target: edge, ok: false, changed: true });
});

test('target: a legacy target falls back to the fresh foreground after Yapp steps aside', async () => {
  let seen = 0;
  const helper = {
    alive: true,
    target: async () => {
      seen += 1;
      return seen === 1 ? legacyEdge : edge;
    }
  };
  let waited = false;
  const result = await resolvePasteTarget(helper, legacyEdge, async () => { waited = true; return false; }, 20);
  assert.equal(waited, false);
  assert.deepEqual(result, { target: edge, ok: true, changed: false });
  assert.equal(seen, 2);
});

test('target: no external foreground means fall back to copy without targeting a legacy record', async () => {
  const helper = { alive: true, target: async () => legacyEdge };
  const result = await resolvePasteTarget(helper, null, async () => false, 0);
  assert.deepEqual(result, { target: null, ok: false, changed: false });
  assert.equal(await captureForegroundTarget(null, 0), null);
  assert.equal(await captureForegroundTarget({ alive: false, target: async () => edge }, 0), null);
});

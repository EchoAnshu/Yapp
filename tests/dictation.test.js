'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Dictation } = require('../src/dictation');

function setup(options) {
  const o = options || {};
  let clock = 0;
  const calls = [];
  const events = [];
  let nextPath = 1;
  const dict = new Dictation({
    now: () => clock,
    handsFreeEnabled: () => o.handsFree !== false,
    talkMode: o.talkMode,
    startCapture: () => {
      calls.push('start');
      if (o.failStart) throw new Error('no helper');
      return 'wav' + nextPath++;
    },
    stopCapture: () => calls.push('stop'),
    tapMs: o.tapMs == null ? 100 : o.tapMs,
    startTimeoutMs: o.startTimeoutMs == null ? 300 : o.startTimeoutMs,
    stopTimeoutMs: o.stopTimeoutMs == null ? 300 : o.stopTimeoutMs,
    maxRecordMs: o.maxRecordMs == null ? 60000 : o.maxRecordMs
  });
  dict.on('state', (phase, locked) => events.push({ type: 'state', phase, locked }));
  dict.on('capture', (session) => events.push({ type: 'capture', session }));
  dict.on('error', (message) => events.push({ type: 'error', message }));
  return {
    dict,
    calls,
    events,
    advance: (ms) => { clock += ms; },
    captures: () => events.filter((e) => e.type === 'capture'),
    errors: () => events.filter((e) => e.type === 'error'),
    lastPhase: () => (events.filter((e) => e.type === 'state').pop() || {}).phase
  };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('hold to talk: press, speak, release', () => {
  const t = setup();
  t.dict.onDown();
  assert.equal(t.dict.phase, 'starting');
  assert.deepEqual(t.calls, ['start']);
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'recording');
  t.advance(1500);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
  t.dict.onRecStopped();
  assert.equal(t.dict.phase, 'idle');
  const caps = t.captures();
  assert.equal(caps.length, 1);
  assert.equal(caps[0].session.wavPath, 'wav1');
  assert.equal(caps[0].session.canceled, false);
  assert.equal(t.errors().length, 0);
});

test('quick tap locks hands-free and the next press stops', () => {
  const t = setup();
  t.dict.onDown();
  t.dict.onRecStarted();
  t.advance(40);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'locked');
  assert.equal(t.dict.isLocked(), true);
  assert.deepEqual(t.calls, ['start']);
  t.advance(5000);
  t.dict.onDown();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
  t.dict.onUp();
  t.dict.onRecStopped();
  assert.equal(t.captures().length, 1);
  assert.equal(t.captures()[0].session.canceled, false);
});

test('quick tap that ends before the mic started still locks', () => {
  const t = setup();
  t.dict.onDown();
  t.advance(30);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'locked');
  assert.equal(t.dict.isLocked(), true);
});

test('a press during startup after a tap stops as soon as recording begins', () => {
  const t = setup();
  t.dict.onDown();
  t.advance(20);
  t.dict.onUp();
  t.dict.onDown();
  t.dict.onUp();
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
  t.dict.onRecStopped();
  assert.equal(t.captures().length, 1);
});

test('hands-free disabled: a tap just stops', () => {
  const t = setup({ handsFree: false });
  t.dict.onDown();
  t.dict.onRecStarted();
  t.advance(30);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
});

test('cancel while recording marks the capture as canceled', () => {
  const t = setup();
  t.dict.onDown();
  t.dict.onRecStarted();
  t.dict.onCancelKey();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
  t.dict.onRecStopped();
  const caps = t.captures();
  assert.equal(caps.length, 1);
  assert.equal(caps[0].session.canceled, true);
  assert.equal(t.errors().length, 0);
});

test('cancel before the mic started stops it when it becomes ready', () => {
  const t = setup();
  t.dict.onDown();
  t.dict.onCancelKey();
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
  t.dict.onRecStopped();
  assert.equal(t.captures()[0].session.canceled, true);
});

test('cancel during stopping discards the pending capture', () => {
  const t = setup({ handsFree: false });
  t.dict.onDown();
  t.dict.onRecStarted();
  t.advance(500);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'stopping');
  t.dict.onCancelKey();
  t.dict.onRecStopped();
  assert.equal(t.captures()[0].session.canceled, true);
});

test('cancel while idle does nothing', () => {
  const t = setup();
  t.dict.onCancelKey();
  assert.equal(t.dict.phase, 'idle');
  assert.equal(t.captures().length, 0);
});

test('recorder error resets to idle and reports', () => {
  const t = setup();
  t.dict.onDown();
  t.dict.onRecError('Microphone unavailable');
  assert.equal(t.dict.phase, 'idle');
  assert.equal(t.errors().length, 1);
  assert.equal(t.errors()[0].message, 'Microphone unavailable');
  assert.equal(t.captures()[0].session.canceled, true);
});

test('recorder error while idle only reports', () => {
  const t = setup();
  t.dict.onRecError('No mic');
  assert.equal(t.errors().length, 1);
  assert.equal(t.captures().length, 0);
});

test('start failure reports and stays idle', () => {
  const t = setup({ failStart: true });
  t.dict.onDown();
  assert.equal(t.dict.phase, 'idle');
  assert.equal(t.errors()[0].message, 'no helper');
  assert.equal(t.dict.session, null);
});

test('stray events are ignored', () => {
  const t = setup();
  t.dict.onRecStarted();
  t.dict.onRecStopped();
  t.dict.onUp();
  t.dict.onDown();
  t.dict.onRecStopped();
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'recording');
});

test('stop now while idle or processing is ignored', () => {
  const t = setup();
  t.dict.onUp();
  assert.equal(t.dict.phase, 'idle');
  t.dict.onDown();
  t.dict.onRecStarted();
  t.advance(500);
  t.dict.onUp();
  t.dict.onDown();
  t.dict.onUp();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
});

test('UI toggle starts locked and stops on second toggle', () => {
  const t = setup();
  t.dict.uiToggle();
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'locked');
  assert.equal(t.dict.isLocked(), true);
  t.dict.uiToggle();
  assert.equal(t.dict.phase, 'stopping');
  t.dict.onRecStopped();
  assert.equal(t.captures()[0].session.canceled, false);
});

test('start timeout reports and discards', async () => {
  const t = setup({ startTimeoutMs: 40 });
  t.dict.onDown();
  await delay(90);
  assert.equal(t.dict.phase, 'idle');
  assert.equal(t.errors()[0].message, 'Microphone did not start in time.');
  assert.equal(t.captures()[0].session.canceled, true);
});

test('stop timeout reports and discards', async () => {
  const t = setup({ handsFree: false, stopTimeoutMs: 40 });
  t.dict.onDown();
  t.dict.onRecStarted();
  t.advance(500);
  t.dict.onUp();
  await delay(90);
  assert.equal(t.dict.phase, 'idle');
  assert.equal(t.errors()[0].message, 'Microphone did not stop in time.');
  assert.equal(t.captures()[0].session.canceled, true);
  t.dict.onRecStopped();
  assert.equal(t.captures().length, 1);
});

test('long recordings stop automatically', async () => {
  const t = setup({ maxRecordMs: 40 });
  t.dict.onDown();
  t.dict.onRecStarted();
  await delay(90);
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
});

test('error during stopping discards', () => {
  const t = setup({ handsFree: false });
  t.dict.onDown();
  t.dict.onRecStarted();
  t.advance(500);
  t.dict.onUp();
  t.dict.onRecError('boom');
  assert.equal(t.dict.phase, 'idle');
  assert.equal(t.captures()[0].session.canceled, true);
});

test('toggle mode starts locked on key down, ignores key up and stops on the next down', () => {
  const t = setup({ talkMode: 'toggle', handsFree: false });
  const target = { exe: 'notepad.exe', name: 'Notepad', title: 'notes.txt', pid: 5, hwnd: 9 };
  t.dict.onDown({ source: 'key', target });
  assert.equal(t.dict.phase, 'starting');
  assert.equal(t.dict.isLocked(), true);
  assert.equal(t.dict.session.locked, true);
  assert.deepEqual(t.dict.session.target, target);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'locked');
  t.advance(2500);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'locked');
  assert.deepEqual(t.calls, ['start']);
  t.dict.onDown();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
  t.dict.onUp();
  t.dict.onRecStopped();
  assert.equal(t.captures().length, 1);
  assert.equal(t.captures()[0].session.canceled, false);
});

test('toggle mode stops when the second press arrives before the mic starts', () => {
  const t = setup({ talkMode: 'toggle' });
  t.dict.onDown();
  t.advance(40);
  t.dict.onUp();
  t.dict.onDown();
  assert.equal(t.dict.phase, 'starting');
  assert.equal(t.dict.session.stopWhenStarted, true);
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'stopping');
  assert.deepEqual(t.calls, ['start', 'stop']);
  t.dict.onRecStopped();
  assert.equal(t.captures()[0].session.canceled, false);
});

test('toggle mode accepts a dynamic talkMode and never starts two captures', () => {
  const t = setup({ talkMode: () => 'toggle' });
  t.dict.onDown();
  t.dict.onDown();
  assert.deepEqual(t.calls, ['start']);
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'stopping');
  t.dict.onRecStopped();
  assert.equal(t.captures().length, 1);
  assert.equal(t.captures()[0].session.canceled, false);
});

test('switching from toggle to hold makes key up stop the locked recording', () => {
  let mode = 'toggle';
  const t = setup({ talkMode: () => mode });
  t.dict.onDown();
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'locked');
  mode = 'hold';
  t.advance(1000);
  t.dict.onUp();
  assert.equal(t.dict.phase, 'stopping');
  t.dict.onRecStopped();
  assert.equal(t.captures()[0].session.canceled, false);
});

test('UI toggle and cancel still work in toggle mode', () => {
  const t = setup({ talkMode: 'toggle' });
  t.dict.uiToggle();
  assert.equal(t.dict.phase, 'starting');
  t.dict.onRecStarted();
  assert.equal(t.dict.phase, 'locked');
  t.dict.onCancelKey();
  assert.equal(t.dict.phase, 'stopping');
  t.dict.onRecStopped();
  assert.equal(t.captures()[0].session.canceled, true);
  const cancelEarly = setup({ talkMode: 'toggle' });
  cancelEarly.dict.onDown();
  cancelEarly.dict.onCancelKey();
  cancelEarly.dict.onRecStarted();
  assert.equal(cancelEarly.dict.phase, 'stopping');
  cancelEarly.dict.onRecStopped();
  assert.equal(cancelEarly.captures()[0].session.canceled, true);
});

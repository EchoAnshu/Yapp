'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { phaseOverlay, processingOverlay, canceledOverlay, errorOverlay, doneOverlay } = require('../src/quick');

test('quick overlay: starting and listening controls', () => {
  const starting = phaseOverlay('starting');
  assert.equal(starting.kind, 'starting');
  assert.equal(starting.canCancel, true);
  assert.match(starting.detail, /microphone/i);
  assert.equal(starting.canStop, undefined);

  const listening = phaseOverlay('locked', { elapsedMs: 1250, autoStop: true });
  assert.equal(listening.kind, 'listening');
  assert.equal(listening.canStop, true);
  assert.equal(listening.canCancel, true);
  assert.equal(listening.elapsedMs, 1250);
  assert.match(listening.detail, /stops after a short pause/i);
  assert.equal(phaseOverlay('recording').kind, 'listening');
});

test('quick overlay: toggle, hold and command wording', () => {
  const toggle = phaseOverlay('recording', { stopHint: 'F8' });
  assert.match(toggle.detail, /Press F8/);
  const hold = phaseOverlay('recording', { hold: true });
  assert.match(hold.detail, /Release the key/);
  const command = phaseOverlay('recording', { command: true, autoStop: true });
  assert.match(command.detail, /what to do with the text/i);
});

test('quick overlay: stopping and canceling', () => {
  assert.deepEqual(phaseOverlay('stopping'), {
    kind: 'stopping',
    title: 'Finishing…',
    detail: 'Saving your last words.'
  });
  assert.deepEqual(phaseOverlay('stopping', { canceling: true }), {
    kind: 'stopping',
    title: 'Canceling…',
    detail: 'Throwing this one away.'
  });
  assert.equal(phaseOverlay('idle'), null);
});

test('quick overlay: processing wording follows the engine', () => {
  assert.match(processingOverlay(true).detail, /Groq/);
  assert.match(processingOverlay(false).detail, /this computer/);
  assert.deepEqual(canceledOverlay(), { kind: 'canceled', title: 'Canceled', detail: 'Nothing was pasted.' });
});

test('quick overlay: errors split into a short title and detail', () => {
  assert.deepEqual(errorOverlay('No speech detected. Check that your microphone is not muted.'), {
    kind: 'error',
    title: 'No speech detected.',
    detail: 'Check that your microphone is not muted.'
  });
  assert.deepEqual(errorOverlay('Voice helper is not running.'), {
    kind: 'error',
    title: 'Voice helper is not running.',
    detail: 'Nothing was pasted.'
  });
  assert.equal(errorOverlay('').title, 'Something went wrong.');
  assert.equal(errorOverlay('x'.repeat(90)).title, 'Something went wrong.');
});

test('quick overlay: command mode has its own wording', () => {
  assert.equal(phaseOverlay('starting', { command: true }).title, 'Starting command…');
  const listening = phaseOverlay('recording', { command: true, elapsedMs: 50 });
  assert.equal(listening.title, 'Command');
  assert.match(listening.detail, /what to do with the text/i);
  assert.equal(listening.canStop, true);
  assert.match(phaseOverlay('starting', { command: true }).detail, /what to do/i);
  assert.equal(phaseOverlay('stopping', { command: true }).detail, 'Saving your command.');
  assert.equal(processingOverlay(true, true).title, 'Rewriting…');
  assert.match(processingOverlay(true, true).detail, /command/i);
});

test('quick overlay: done wording covers paste, copy, enter and failure', () => {
  assert.deepEqual(doneOverlay('pasted'), { kind: 'done', title: 'Pasted', detail: 'Inserted at your cursor.' });
  assert.deepEqual(doneOverlay('copied'), { kind: 'done', title: 'Copied', detail: 'Ready to paste anywhere.' });
  assert.equal(doneOverlay('failed').title, 'Cleaned up');
  assert.equal(doneOverlay('enter').title, 'Enter pressed');
  assert.equal(doneOverlay('target-changed').title, 'Copied');
  assert.match(doneOverlay('target-changed').detail, /Target changed/);
  assert.equal(doneOverlay('no-target').title, 'Copied');
  assert.match(doneOverlay('no-target').detail, /No target app/);
  assert.equal(doneOverlay('pasted', { canUndo: true }).canUndo, true);
  assert.equal(doneOverlay('pasted').canUndo, undefined);
  assert.equal(doneOverlay('copied', { canUndo: true }).canUndo, undefined);
  assert.deepEqual(doneOverlay('preview'), { kind: 'done', title: 'Rewrite ready', detail: 'Review it in Yapp.' });
  assert.deepEqual(doneOverlay('undone'), { kind: 'done', title: 'Undone', detail: 'Removed the last rewrite.' });
});

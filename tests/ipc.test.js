'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { isTrustedSender, registerIpc } = require('../src/ipc');

function fileEvent(file) {
  return { senderFrame: { url: pathToFileURL(path.resolve(file)).href } };
}

function fakeIpcMain() {
  const handlers = new Map();
  const listeners = new Map();
  return {
    handle(channel, handler) { handlers.set(channel, handler); },
    on(channel, listener) { listeners.set(channel, listener); },
    invoke(channel, event, payload) {
      const handler = handlers.get(channel);
      if (!handler) throw new Error('missing handler ' + channel);
      return handler(event, payload);
    },
    emit(channel, event) {
      const listener = listeners.get(channel);
      if (!listener) throw new Error('missing listener ' + channel);
      return listener(event);
    }
  };
}

test('isTrustedSender accepts the exact file URL and rejects others', () => {
  const trusted = path.resolve('renderer/index.html');
  assert.equal(isTrustedSender(fileEvent(trusted), trusted), true);
  assert.equal(isTrustedSender(fileEvent(path.resolve('renderer/other.html')), trusted), false);
  assert.equal(isTrustedSender({ senderFrame: { url: 'https://example.com/index.html' } }, trusted), false);
  assert.equal(isTrustedSender({}, trusted), false);
});

test('overlay IPC only accepts the overlay renderer and calls the overlay API', () => {
  const ipc = fakeIpcMain();
  const mainFile = path.resolve('renderer/index.html');
  const overlayFile = path.resolve('renderer/overlay.html');
  const calls = [];
  registerIpc(ipc, {
    getState: () => ({}),
    ready: () => {},
    overlayStop: () => calls.push('stop'),
    overlayCancel: () => calls.push('cancel'),
    overlayUndo: () => calls.push('undo')
  }, mainFile, overlayFile);

  ipc.emit('overlay:stop', fileEvent(overlayFile));
  ipc.emit('overlay:cancel', fileEvent(overlayFile));
  ipc.emit('overlay:undo', fileEvent(overlayFile));
  ipc.emit('overlay:stop', fileEvent(mainFile));
  ipc.emit('overlay:cancel', fileEvent(mainFile));
  ipc.emit('overlay:undo', fileEvent(mainFile));
  ipc.emit('overlay:stop', { senderFrame: { url: 'https://example.com/overlay.html' } });

  assert.deepEqual(calls, ['stop', 'cancel', 'undo']);
});

test('command key check is routed to the main process API', async () => {
  const ipc = fakeIpcMain();
  const mainFile = path.resolve('renderer/index.html');
  let got = null;
  registerIpc(ipc, {
    getState: () => ({}),
    ready: () => {},
    checkCommandKeys: (codes) => {
      got = codes;
      return { valid: true, codes, names: ['Ctrl'] };
    }
  }, mainFile);
  const result = await ipc.invoke('keys:check-command', fileEvent(mainFile), ['ControlLeft', 'ShiftLeft', 'KeyM']);
  assert.deepEqual(got, ['ControlLeft', 'ShiftLeft', 'KeyM']);
  assert.equal(result.valid, true);
  assert.throws(
    () => ipc.invoke('keys:check-command', fileEvent(path.resolve('renderer/other.html')), []),
    /Untrusted sender/
  );
});

test('0.8 command, undo, instructions and key-test routes are trusted and routed', async () => {
  const ipc = fakeIpcMain();
  const mainFile = path.resolve('renderer/index.html');
  const calls = [];
  registerIpc(ipc, {
    getState: () => ({}),
    ready: () => {},
    setInstructions: (list) => { calls.push(['instructions', list]); return list; },
    testGroqKey: (payload) => { calls.push(['test-key', payload]); return { ok: true }; },
    resolveCommandPreview: (payload) => { calls.push(['preview', payload]); return { ok: true }; },
    undoLastRewrite: (payload) => { calls.push(['undo', payload]); return { ok: true }; },
    dismissUndo: () => { calls.push(['dismiss-undo']); return true; }
  }, mainFile);

  await ipc.invoke('instructions:set', fileEvent(mainFile), [{ label: 'Formal', text: 'Make it formal.' }]);
  await ipc.invoke('groq:test-key', fileEvent(mainFile), { key: '' });
  await ipc.invoke('command:resolve', fileEvent(mainFile), { id: 'p1', action: 'copy', text: 'hello' });
  await ipc.invoke('dictation:undo', fileEvent(mainFile), { source: 'main' });
  await ipc.invoke('dictation:dismiss-undo', fileEvent(mainFile));
  assert.deepEqual(calls, [
    ['instructions', [{ label: 'Formal', text: 'Make it formal.' }]],
    ['test-key', { key: '' }],
    ['preview', { id: 'p1', action: 'copy', text: 'hello' }],
    ['undo', { source: 'main' }],
    ['dismiss-undo']
  ]);
  assert.throws(() => ipc.invoke('command:resolve', fileEvent(path.resolve('renderer/other.html')), {}), /Untrusted sender/);
  assert.throws(() => ipc.invoke('groq:test-key', fileEvent(path.resolve('renderer/other.html')), {}), /Untrusted sender/);
});

test('coffee link is routed to the main process API', async () => {
  const ipc = fakeIpcMain();
  const mainFile = path.resolve('renderer/index.html');
  const calls = [];
  registerIpc(ipc, {
    getState: () => ({}),
    ready: () => {},
    openCoffee: () => { calls.push('coffee'); return true; }
  }, mainFile);

  const result = await ipc.invoke('app:open-coffee', fileEvent(mainFile));
  assert.equal(result, true);
  assert.deepEqual(calls, ['coffee']);
  assert.throws(
    () => ipc.invoke('app:open-coffee', fileEvent(path.resolve('renderer/other.html'))),
    /Untrusted sender/
  );
});

test('overlay IPC is not registered without an overlay file', () => {
  const ipc = fakeIpcMain();
  registerIpc(ipc, { getState: () => ({}), ready: () => {} }, path.resolve('renderer/index.html'));
  assert.throws(() => ipc.emit('overlay:stop', {}), /missing listener/);
});

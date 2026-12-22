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
    overlayCancel: () => calls.push('cancel')
  }, mainFile, overlayFile);

  ipc.emit('overlay:stop', fileEvent(overlayFile));
  ipc.emit('overlay:cancel', fileEvent(overlayFile));
  ipc.emit('overlay:stop', fileEvent(mainFile));
  ipc.emit('overlay:cancel', fileEvent(mainFile));
  ipc.emit('overlay:stop', { senderFrame: { url: 'https://example.com/overlay.html' } });

  assert.deepEqual(calls, ['stop', 'cancel']);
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

test('overlay IPC is not registered without an overlay file', () => {
  const ipc = fakeIpcMain();
  registerIpc(ipc, { getState: () => ({}), ready: () => {} }, path.resolve('renderer/index.html'));
  assert.throws(() => ipc.emit('overlay:stop', {}), /missing listener/);
});

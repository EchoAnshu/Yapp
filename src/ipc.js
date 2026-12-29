'use strict';

const path = require('path');

function isTrustedSender(event, trustedFile) {
  try {
    const frame = event.senderFrame;
    if (!frame) return false;
    const url = new URL(frame.url);
    if (url.protocol !== 'file:') return false;
    const framePath = decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:)/, '$1');
    return path.normalize(framePath).toLowerCase() === path.normalize(trustedFile).toLowerCase();
  } catch {
    return false;
  }
}

function registerIpc(ipcMain, api, trustedFile, overlayFile) {
  const handlers = {
    'app:get-state': () => api.getState(),
    'settings:set': (patch) => api.setSettings(patch),
    'dictionary:set': (list) => api.setDictionary(list),
    'snippets:set': (list) => api.setSnippets(list),
    'instructions:set': (list) => api.setInstructions(list),
    'history:list': (query) => api.listHistory(query),
    'history:delete': (id) => api.deleteHistory(id),
    'history:clear': () => api.clearHistory(),
    'history:copy': (id) => api.copyHistory(id),
    'mics:list': () => api.listMics(),
    'keys:check': (codes) => api.checkKeys(codes),
    'keys:check-command': (codes) => api.checkCommandKeys(codes),
    'keys:capture': (active) => api.captureKeys(active),
    'dictation:cancel': () => api.cancelDictation(),
    'dictation:toggle': () => api.toggleDictation(),
    'dictation:undo': (payload) => api.undoLastRewrite(payload),
    'dictation:dismiss-undo': () => api.dismissUndo(),
    'command:resolve': (payload) => api.resolveCommandPreview(payload),
    'cleanup:preview': (text) => api.previewCleanup(text),
    'engine:recheck': () => api.recheckEngine(),
    'text:copy': (text) => api.copyText(text),
    'groq:set-key': (key) => api.setGroqKey(key),
    'groq:test-key': (payload) => api.testGroqKey(payload),
    'groq:clear-key': () => api.clearGroqKey(),
    'app:open-groq': () => api.openGroq(),
    'app:open-data-folder': () => api.openDataFolder(),
    'app:open-repo': () => api.openRepo(),
    'app:open-coffee': () => api.openCoffee(),
    'offline:status': () => api.offlineStatus(),
    'offline:install-engine': () => api.offlineInstallEngine(),
    'offline:install-model': (key) => api.offlineInstallModel(key),
    'offline:cancel': () => api.offlineCancel(),
    'offline:remove': () => api.offlineRemove(),
    'offline:open-folder': () => api.offlineOpenFolder(),
    'suggestions:apply': (items) => api.applySuggestions(items),
    'suggestions:dismiss': () => api.dismissSuggestions()
  };

  for (const channel of Object.keys(handlers)) {
    const handler = handlers[channel];
    ipcMain.handle(channel, (event, payload) => {
      if (!isTrustedSender(event, trustedFile)) throw new Error('Untrusted sender');
      return handler(payload);
    });
  }

  ipcMain.on('app:ready', (event) => {
    if (isTrustedSender(event, trustedFile)) api.ready();
  });

  if (overlayFile) {
    ipcMain.on('overlay:stop', (event) => {
      if (isTrustedSender(event, overlayFile)) api.overlayStop();
    });
    ipcMain.on('overlay:cancel', (event) => {
      if (isTrustedSender(event, overlayFile)) api.overlayCancel();
    });
    ipcMain.on('overlay:undo', (event) => {
      if (isTrustedSender(event, overlayFile)) api.overlayUndo();
    });
  }
}

module.exports = { registerIpc, isTrustedSender };

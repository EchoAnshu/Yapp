'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const invoke = (channel) => (payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('yapp', {
  ready: () => ipcRenderer.send('app:ready'),

  getState: invoke('app:get-state'),
  setSettings: invoke('settings:set'),
  setDictionary: invoke('dictionary:set'),
  setSnippets: invoke('snippets:set'),
  listHistory: invoke('history:list'),
  deleteHistory: invoke('history:delete'),
  clearHistory: invoke('history:clear'),
  copyHistory: invoke('history:copy'),
  listMics: invoke('mics:list'),
  checkKeys: invoke('keys:check'),
  checkCommandKeys: invoke('keys:check-command'),
  captureKeys: invoke('keys:capture'),
  cancelDictation: invoke('dictation:cancel'),
  toggleDictation: invoke('dictation:toggle'),
  previewCleanup: invoke('cleanup:preview'),
  recheckEngine: invoke('engine:recheck'),
  copyText: invoke('text:copy'),
  setGroqKey: invoke('groq:set-key'),
  clearGroqKey: invoke('groq:clear-key'),
  openGroqConsole: invoke('app:open-groq'),
  openDataFolder: invoke('app:open-data-folder'),
  openRepo: invoke('app:open-repo'),

  onStatus: (callback) => subscribe('app:status', callback),
  onLevel: (callback) => subscribe('dictation:level', callback),
  onResult: (callback) => subscribe('dictation:result', callback),
  onData: (callback) => subscribe('data:changed', callback),
  onMics: (callback) => subscribe('mics:changed', callback)
});

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('yappOverlay', {
  stop: () => ipcRenderer.send('overlay:stop'),
  cancel: () => ipcRenderer.send('overlay:cancel'),
  onState: (callback) => subscribe('overlay:state', callback),
  onLevel: (callback) => subscribe('overlay:level', callback)
});

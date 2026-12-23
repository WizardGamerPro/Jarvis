'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('jarvis', {
  on: (ch, cb) => { ipcRenderer.on('ui:' + ch, (_e, data) => cb(data)); },
  send: (ch, data) => ipcRenderer.send('app:' + ch, data),
  pathOf: (f) => webUtils.getPathForFile(f), // ruta de un archivo que el usuario eligió o arrastró
  invoke: (ch, data) => ipcRenderer.invoke('app:' + ch, data),
});

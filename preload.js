'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pet', {
  getState: () => ipcRenderer.invoke('pet:get-state'),
  moveWindow: (x, y) => ipcRenderer.send('pet:move', x, y),
  settle: () => ipcRenderer.send('pet:settle'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('pet:ignore', ignore),
  setScale: (scale) => ipcRenderer.invoke('pet:set-scale', scale),
  showMenu: () => ipcRenderer.send('pet:menu'),
  hide: () => ipcRenderer.send('pet:hide'),
  quit: () => ipcRenderer.send('pet:quit'),
  onAction: (cb) => ipcRenderer.on('pet:action', (_e, action) => cb(action)),
  onResize: (cb) => ipcRenderer.on('pet:resize', () => cb()),
  onMoved: (cb) => ipcRenderer.on('pet:moved', (_e, x, y) => cb(x, y)),
  log: (...args) => console.log(...args),
});

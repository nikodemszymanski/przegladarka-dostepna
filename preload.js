// Jedyny most między interfejsem a procesem głównym.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browser', {
  command: (name, arg) => ipcRenderer.invoke('command', name, arg),
  onState: (listener) => ipcRenderer.on('state', (_event, state) => listener(state)),
  onFocusAddress: (listener) => ipcRenderer.on('focus-address', () => listener()),
});

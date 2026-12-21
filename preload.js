const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('api', {
  list: () => ipcRenderer.invoke('dji:list'),
  save: (name, data) => ipcRenderer.invoke('dji:save', name, data),
  remove: p => ipcRenderer.invoke('dji:delete', p),
  refresh: () => ipcRenderer.invoke('dji:refresh'),
  chooseAudio: () => ipcRenderer.invoke('dji:choose-audio'),
  openDir: () => ipcRenderer.invoke('dji:open-dir'),
  reveal: p => ipcRenderer.invoke('dji:reveal', p),
  openWith: p => ipcRenderer.invoke('dji:open-with', p),
  chooseDir: () => ipcRenderer.invoke('dji:choose-dir'),
  clearRecordings: () => ipcRenderer.invoke('dji:clear-recordings'),
  cleanupExpired: days => ipcRenderer.invoke('dji:cleanup-expired', days),
  notify: (title, body) => ipcRenderer.invoke('dji:notify', title, body),
  clientError: payload => ipcRenderer.invoke('dji:client-error', payload),
  onWindowShown: cb => ipcRenderer.on('dji:window-shown', () => cb()),
})

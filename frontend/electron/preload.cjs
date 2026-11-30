const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('wispElectron', {
  selectDirectory: (defaultPath) =>
    ipcRenderer.invoke('wisp:selectDirectory', defaultPath),
  checkUpdate: () => ipcRenderer.invoke('wisp:checkUpdate'),
  installUpdate: (assetUrl, updatedAt) =>
    ipcRenderer.invoke('wisp:installUpdate', { assetUrl, updatedAt }),
  openExternal: (url) => ipcRenderer.invoke('wisp:openExternal', url),
  onUpdateProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('wisp:updateProgress', listener);
    return () => ipcRenderer.removeListener('wisp:updateProgress', listener);
  },
  getPathForFile: (file) => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file) || '';
      }
      return (file && file.path) || '';
    } catch (_) {
      return (file && file.path) || '';
    }
  },
});

/* 렌더러에 폴더 일괄 추출용 안전한 다리만 노출 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nogeumPC', {
  isElectron: true,
  pickFolder: (opts) => ipcRenderer.invoke('pick-folder', opts),
  scanFolder: (opts) => ipcRenderer.invoke('scan-folder', opts),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  writeScripts: (opts) => ipcRenderer.invoke('write-scripts', opts),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (_e, data) => cb(data))
});

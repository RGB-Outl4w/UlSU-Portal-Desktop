const { ipcRenderer } = require('electron');

// Stay in Electron's isolated preload world. Portal scripts get no provider bridge.
globalThis.ulPortalQuiz = {
  preview: (snapshot) => ipcRenderer.invoke('portalQuiz:preview', snapshot),
  review: (id) => ipcRenderer.invoke('portalQuiz:review', id),
  cancel: (id) => ipcRenderer.invoke('portalQuiz:cancel', id),
  remember: (state) => ipcRenderer.send('portalQuiz:remember', state),
};

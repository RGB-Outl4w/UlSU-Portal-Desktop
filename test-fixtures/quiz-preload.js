const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quizGigaChat', {
  status: () => ipcRenderer.invoke('gigaChat', 'status'),
  quiz: () => ipcRenderer.invoke('gigaChat', 'quiz', { lang: 'en' }),
  review: (page) => ipcRenderer.invoke('gigaChat', 'review', { lang: 'en', page }),
  reviewWritten: () => ipcRenderer.invoke('gigaChat', 'reviewWritten'),
  cancel: () => ipcRenderer.invoke('gigaChat', 'cancel'),
});

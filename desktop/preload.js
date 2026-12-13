// The small, safe bridge the MaNotes web app can use when it runs inside the Windows program.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('manotesDesktop', {
  isApp: true,
  platform: process.platform,
  notify: (title, body, hash) => ipcRenderer.send('manotes:notify', { title, body, hash }),
  setTheme: (mode) => ipcRenderer.send('manotes:theme', mode),
  getOpenAtLogin: () => ipcRenderer.invoke('manotes:get-open-at-login'),
  setOpenAtLogin: (on) => ipcRenderer.invoke('manotes:set-open-at-login', on)
})

// A click on a notification or a tray item opens that screen.
ipcRenderer.on('manotes:navigate', (_e, hash) => {
  if (typeof hash === 'string' && location.hash.slice(1) !== hash) location.hash = hash
})

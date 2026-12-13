// MaNotes for Windows: a native window around the live MaNotes site.
// The data lives in the same Supabase account as the phone, so everything stays in sync,
// and every update to the site shows up here on its own.
const { app, BrowserWindow, Menu, Tray, Notification, ipcMain, nativeTheme, screen, session, shell, nativeImage } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const APP_URL = process.env.MANOTES_URL || 'https://eyalha6-dot.github.io/manotes/'
const APP_ID = 'com.eyalha6.manotes'
const BG = { light: '#EDEDEA', dark: '#111113' }

// If an earlier run found the window painting nothing (a graphics-driver problem), draw without the GPU.
try { if (JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')).noGpu) app.disableHardwareAcceleration() } catch { /* first run */ }

app.setAppUserModelId(APP_ID) // Windows needs this for notifications to show
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0) }

let win = null
let tray = null
let quitting = false
const startHidden = process.argv.includes('--hidden')

// ---- Small settings file (window position, first-run flags) ----
const settingsPath = path.join(app.getPath('userData'), 'settings.json')
let settings = {}
try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) } catch { settings = {} }
let saveTimer = null
function saveSettings() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { try { fs.writeFileSync(settingsPath, JSON.stringify(settings)) } catch { /* ignore */ } }, 300)
}

function openAtLogin() { return app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin }
function setOpenAtLogin(on) {
  app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] })
  settings.openAtLogin = on
  saveSettings()
  buildTrayMenu()
}

function isAppUrl(url) { return url.startsWith(APP_URL) || url.startsWith('file://') }

function initialBounds() {
  const b = settings.bounds
  if (b) {
    const area = screen.getDisplayMatching(b).workArea
    const visible = b.x < area.x + area.width - 80 && b.x + b.width > area.x + 80 && b.y >= area.y - 10 && b.y < area.y + area.height - 80
    if (visible) return b
  }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  return { width: Math.min(1360, Math.round(width * 0.82)), height: Math.min(880, Math.round(height * 0.86)) }
}

function createWindow() {
  win = new BrowserWindow({
    ...initialBounds(),
    minWidth: 420,
    minHeight: 560,
    show: false,
    title: 'MaNotes',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? BG.dark : BG.light,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: false // reminders must ring on time while the window is hidden
    }
  })
  if (settings.maximized) win.maximize()

  win.once('ready-to-show', () => { if (!startHidden) { win.show(); win.focus() } })

  const remember = () => {
    if (!win || win.isDestroyed()) return
    settings.maximized = win.isMaximized()
    if (!win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) settings.bounds = win.getBounds()
    saveSettings()
  }
  win.on('resize', remember)
  win.on('move', remember)
  win.on('maximize', remember)
  win.on('unmaximize', remember)

  // Closing the window keeps MaNotes running next to the clock, so reminders still arrive.
  win.on('close', (e) => {
    if (quitting) return
    e.preventDefault()
    win.hide()
    if (!settings.trayHintShown) {
      settings.trayHintShown = true
      saveSettings()
      notify({ title: 'MaNotes ממשיכה לפעול ברקע', body: 'כדי שתזכורות יגיעו בזמן. לפתיחה: האייקון ליד השעון. ליציאה מלאה: קליק ימני עליו ← יציאה.' })
    }
  })

  // Links to other sites open in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (isAppUrl(url)) return
    e.preventDefault()
    if (/^https?:/.test(url)) void shell.openExternal(url)
  })

  // No connection and nothing cached yet: show a friendly page with a retry button.
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMain) => {
    if (!isMain || code === -3) return
    void win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: url || APP_URL } })
  })

  // If the page process dies or hangs, bring it back instead of leaving a black window.
  let lastRecover = 0
  const recover = () => { if (Date.now() - lastRecover < 15000) return; lastRecover = Date.now(); if (!win.isDestroyed()) win.webContents.reload() }
  win.webContents.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') recover() })
  win.on('unresponsive', recover)

  // Blank-window watchdog: if the page is running but the window shows one flat colour for a while,
  // reload; if it is still blank after that, switch drawing to software (no GPU) and restart.
  let blankStrikes = 0
  const looksBlank = async () => {
    if (win.isDestroyed() || !win.isVisible() || win.isMinimized()) return false
    const img = await win.webContents.capturePage()
    const { width, height } = img.getSize()
    if (width < 50 || height < 50) return false
    const bmp = img.toBitmap()
    const first = bmp.readUInt32LE(0)
    let same = 0, n = 0
    for (let y = 0; y < height; y += Math.max(1, Math.floor(height / 40))) {
      for (let x = 0; x < width - 20; x += Math.max(1, Math.floor(width / 40))) {
        n++; if (bmp.readUInt32LE((y * width + x) * 4) === first) same++
      }
    }
    return same / n > 0.995
  }
  const checkBlank = async () => {
    try {
      if (!(await looksBlank())) { blankStrikes = 0; return }
      const hasContent = await win.webContents.executeJavaScript("!!document.querySelector('#root > *') && !document.getElementById('boot')").catch(() => false)
      if (!hasContent) return
      blankStrikes++
      if (blankStrikes === 1) win.webContents.reloadIgnoringCache()
      else if (!settings.noGpu) { settings.noGpu = true; fs.writeFileSync(settingsPath, JSON.stringify(settings)); app.relaunch(); quitting = true; app.exit(0) }
    } catch { /* ignore */ }
  }
  win.webContents.on('did-finish-load', () => { setTimeout(checkBlank, 8000); setTimeout(checkBlank, 20000) })
  win.on('show', () => setTimeout(checkBlank, 6000))

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return
    const ctrl = input.control || input.meta
    const k = input.key
    const wc = win.webContents
    if (k === 'F5' || (ctrl && k.toLowerCase() === 'r')) { e.preventDefault(); wc.reload() }
    else if (ctrl && (k === '=' || k === '+')) { e.preventDefault(); wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 4)) }
    else if (ctrl && k === '-') { e.preventDefault(); wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3)) }
    else if (ctrl && k === '0') { e.preventDefault(); wc.setZoomLevel(0) }
    else if (k === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()) }
    else if (ctrl && input.shift && k.toLowerCase() === 'i') { e.preventDefault(); wc.toggleDevTools() }
    else if (ctrl && k.toLowerCase() === 'q') { e.preventDefault(); quit() }
  })

  // Right-click menu: spelling suggestions + cut / copy / paste (Electron has none by default).
  win.webContents.on('context-menu', (_e, p) => {
    const items = []
    for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) })
    if (p.misspelledWord) {
      items.push({ label: 'הוסף למילון', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) })
      items.push({ type: 'separator' })
    }
    if (p.linkURL && /^https?:/.test(p.linkURL) && !isAppUrl(p.linkURL)) {
      items.push({ label: 'פתח קישור בדפדפן', click: () => void shell.openExternal(p.linkURL) }, { type: 'separator' })
    }
    const f = p.editFlags
    if (p.isEditable) {
      items.push({ label: 'בטל', role: 'undo', enabled: f.canUndo }, { label: 'בצע שוב', role: 'redo', enabled: f.canRedo }, { type: 'separator' })
      items.push({ label: 'גזור', role: 'cut', enabled: f.canCut })
    }
    if (p.isEditable || p.selectionText) items.push({ label: 'העתק', role: 'copy', enabled: f.canCopy })
    if (p.isEditable) items.push({ label: 'הדבק', role: 'paste', enabled: f.canPaste }, { label: 'בחר הכל', role: 'selectAll' })
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win })
  })

  void win.loadURL(APP_URL)
}

function showWindow(hash) {
  if (!win || win.isDestroyed()) createWindow()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (hash != null) win.webContents.send('manotes:navigate', hash)
}

// ---- Notifications ----
const live = new Set() // keep references, or Windows may drop the click
function notify({ title, body, hash }) {
  if (!Notification.isSupported()) return
  const n = new Notification({ title: String(title || 'MaNotes'), body: String(body || ''), icon: path.join(__dirname, 'assets', 'icon.png') })
  live.add(n)
  n.on('click', () => { showWindow(hash); live.delete(n) })
  n.on('close', () => live.delete(n))
  n.show()
  setTimeout(() => live.delete(n), 10 * 60_000)
}

// ---- Tray (icon next to the clock) ----
function buildTrayMenu() {
  if (!tray) return
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'פתח את MaNotes', click: () => showWindow() },
    { type: 'separator' },
    { label: 'היום', click: () => showWindow('') },
    { label: 'תזכורות', click: () => showWindow('reminders') },
    { label: 'פתקים', click: () => showWindow('notes') },
    { type: 'separator' },
    { label: 'הפעל עם Windows', type: 'checkbox', checked: openAtLogin(), click: (i) => setOpenAtLogin(i.checked) },
    { type: 'separator' },
    { label: 'יציאה', click: quit }
  ]))
}
function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')))
  tray.setToolTip('MaNotes')
  tray.on('click', () => { if (win && win.isVisible() && win.isFocused()) win.hide(); else showWindow() })
  buildTrayMenu()
}

function quit() { quitting = true; app.quit() }

// ---- Bridge for the web app (see preload.js) ----
ipcMain.on('manotes:notify', (_e, n) => notify(n || {}))
ipcMain.on('manotes:theme', (_e, mode) => {
  if (['system', 'light', 'dark'].includes(mode)) nativeTheme.themeSource = mode // title bar follows the app's theme
  if (win && !win.isDestroyed()) win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? BG.dark : BG.light)
})
ipcMain.handle('manotes:get-open-at-login', () => openAtLogin())
ipcMain.handle('manotes:set-open-at-login', (_e, on) => { setOpenAtLogin(!!on); return openAtLogin() })

app.on('second-instance', () => showWindow())
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => { /* stay in the tray */ })

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  // Notifications and copy are allowed; location is not (the weather uses saved places).
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(['notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen'].includes(permission))
  })
  // First run: start with Windows (quietly, in the tray) so reminders keep arriving.
  if (app.isPackaged && settings.openAtLogin === undefined) setOpenAtLogin(true)
  createTray()
  createWindow()

  if (app.isPackaged) {
    try {
      const { autoUpdater } = require('electron-updater')
      autoUpdater.autoInstallOnAppQuit = true
      const check = () => void autoUpdater.checkForUpdatesAndNotify().catch(() => undefined)
      check()
      setInterval(check, 6 * 60 * 60_000)
    } catch { /* updater is optional */ }
  }
})

// DJI麦克风检测 Electron 主进程
// 存储目录用跨平台版自己的目录（DJI麦克风检测-跨平台版），不与原 Swift 版共用，避免串数据。
// 保存/删除录音时在同一操作内原子增减录音目录占用并返回；手动刷新才全目录扫描纠偏。
const { app, BrowserWindow, ipcMain, dialog, shell, session, Notification } = require('electron')
const path = require('path'), fs = require('fs'), os = require('os')
const { pathToFileURL } = require('url')
const { spawn } = require('child_process')

let win
let storageCache = null // [{title,path,bytes}]，手动刷新前不全扫
let storageUpdatedAt = null

// 不能用 app.getPath('userData')：productName 与原 Swift 版同名，会落进原版目录。
const supportDir = () => path.join(app.getPath('appData'), 'DJI麦克风检测-跨平台版')
const defaultRecDir = () => path.join(supportDir(), '录音')
const recoveryDir = () => path.join(supportDir(), '异常录音恢复')
const imageDir = () => path.join(supportDir(), '图片')
const cacheDir = () => path.join(app.getPath('cache'), 'com.guoyuan.dji-mic-check')
const settingsFile = () => path.join(supportDir(), 'dji-settings.json')

let settings = { recordingDirectory: '', managedDirectories: [], retentionDays: 7 }
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) } } catch {}
  const isSwiftDir = p => /DJI ?麦克风检测([/\\]|$)/.test(p || '') && !/跨平台版/.test(p || '')
  if (!settings.recordingDirectory || isSwiftDir(settings.recordingDirectory))
    settings.recordingDirectory = defaultRecDir()
  settings.managedDirectories = (settings.managedDirectories || []).filter(p => !isSwiftDir(p))
  if (!settings.managedDirectories.includes(settings.recordingDirectory))
    settings.managedDirectories.push(settings.recordingDirectory)
}
function saveSettings() {
  fs.mkdirSync(supportDir(), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
}
const recDir = () => settings.recordingDirectory

function ensureDirs() {
  for (const d of [recDir(), recoveryDir(), imageDir(), cacheDir()])
    fs.mkdirSync(d, { recursive: true })
}
function dirSize(dir) {
  let total = 0
  const walk = d => {
    let entries = []
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.isFile()) { try { total += fs.statSync(p).size } catch {} }
    }
  }
  walk(dir)
  return total
}
function scanStorage() {
  ensureDirs()
  const rows = [
    { title: '录音目录（跨平台版）', path: recDir(), bytes: dirSize(recDir()) },
    { title: '异常录音恢复副本（跨平台版）', path: recoveryDir(), bytes: dirSize(recoveryDir()) },
    ...settings.managedDirectories
      .filter(p => p !== recDir())
      .map(p => ({ title: '以前使用的录音目录', path: p, bytes: dirSize(p) })),
    { title: '应用缓存（跨平台版）', path: cacheDir(), bytes: dirSize(cacheDir()) },
    { title: '应用图片（跨平台版）', path: imageDir(), bytes: dirSize(imageDir()) },
  ]
  const icon = path.join(__dirname, 'build', 'icon.png')
  if (fs.existsSync(icon))
    rows.push({ title: 'App 图标（应用资源）', path: icon, bytes: fs.statSync(icon).size })
  storageCache = rows
  storageUpdatedAt = Date.now()
  return rows
}
function listFiles() {
  ensureDirs()
  return fs.readdirSync(recDir())
    .filter(f => /\.(wav|mp3)$/i.test(f))
    .map(f => {
      const p = path.join(recDir(), f), st = fs.statSync(p)
      return { name: f, path: p, url: pathToFileURL(p).href, size: st.size, modifiedAt: st.mtimeMs }
    })
    .sort((a, b) => b.modifiedAt - a.modifiedAt)
}
function state(extra = {}) {
  if (!storageCache) scanStorage()
  const files = listFiles()
  const recRow = storageCache.find(r => r.title.startsWith('录音目录'))
  return {
    dir: recDir(), files, count: files.length,
    storage: storageCache, storageBytes: recRow ? recRow.bytes : 0,
    storageUpdatedAt, retentionDays: settings.retentionDays, ...extra,
  }
}
// 原子增减：只改缓存中的录音目录占用，不触发全扫
function applyRecordingSizeChange(deltaBytes, context) {
  if (!storageCache) scanStorage()
  const row = storageCache.find(r => r.title.startsWith('录音目录') && r.path === recDir())
  const prev = row.bytes
  row.bytes = Math.max(0, prev + deltaBytes)
  storageUpdatedAt = Date.now()
  const diff = row.bytes - prev
  return diff === 0 ? `${context}：数据无变化`
    : `${context}：占用${diff > 0 ? '增加' : '减少'} ${fmtBytes(Math.abs(diff))}`
}
function fmtBytes(b) {
  if (b < 1000) return `${b} B`
  const units = ['KB', 'MB', 'GB', 'TB']; let v = b
  for (const u of units) { v /= 1000; if (v < 1000) return `${v.toFixed(1).replace(/\.0$/, '')} ${u}` }
  return `${v.toFixed(1)} TB`
}
async function trash(p) { await shell.trashItem(p) }

// 界面热更新：桌面源码 renderer-dist（~/Desktop/dji-mic-check/renderer-dist）存在就优先加载它，
// 不存在才退回包内界面。绝不按 mtime 和包内界面比新旧——打包后包内副本 mtime 更新，
// 会把桌面界面判成旧的、热更新失效（摄像头 App 已踩过，2026-12-21）。
// 改完界面只需把新构建 renderer-dist 同步到桌面源码（assets 先、index.html 最后），
// App 按 index.html 内容哈希判变自动刷新，不用重新打包；主进程 main.js 改动仍需打包一次。
// 路径可用环境变量 DJIMIC_RENDERER 覆盖（指向 index.html）。
const crypto = require('crypto')
const extDist = process.env.DJIMIC_RENDERER || path.join(os.homedir(), 'Desktop', 'dji-mic-check', 'renderer-dist', 'index.html')
const distFile = path.join(__dirname, 'renderer-dist', 'index.html')
const hotSigOf = f => { try { return crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') } catch { return '' } }
function startHotReload() {
  let hotSig = hotSigOf(extDist), hotTimer = null
  const checkHot = () => { // 同步工具常是整文件替换，fs.watch 易丢事件，2 秒轮询内容哈希兜底；touch 不改内容不重载
    const sig = hotSigOf(extDist)
    if (!sig || sig === hotSig) return
    hotSig = sig; clearTimeout(hotTimer)
    hotTimer = setTimeout(() => { if (win && !win.isDestroyed()) win.loadFile(extDist) }, 600) // 等 assets 同步完再刷，避免刷到一半白屏
  }
  try { fs.watch(path.dirname(extDist), checkHot) } catch {}
  setInterval(checkHot, 2000).unref?.()
}
let quitting = false
function createWindow() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return win }
  const w = new BrowserWindow({
    width: 900, height: 760, backgroundColor: '#f0f2fa',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  })
  win = w
  w.on('closed', () => { if (win === w) win = null })
  const curDist = fs.existsSync(extDist) ? extDist : distFile
  w.loadFile(curDist)
  return w
}
// 电量读取走渲染进程 WebUSB（被动读接收器状态推送，不发命令，见 src/dji-battery.js）。
// 主进程只负责授权：仅放行 DJI 厂商 ID 0x2ca3 的 USB 设备，其余权限维持原行为。
function setupWebUsb() {
  try {
    const ses = session.defaultSession
    ses.on('select-usb-device', (event, details, callback) => {
      event.preventDefault()
      const list = details.deviceList || []
      const supported = [0x4011, 0x4015, 0x4115]
      const d = list.find(x => x.vendorId === 0x2ca3 && supported.includes(x.productId))
        || list.find(x => x.vendorId === 0x2ca3)
      callback(d ? d.deviceId : undefined)
    })
    ses.setDevicePermissionHandler(details =>
      details.deviceType === 'usb' && !!details.device && details.device.vendorId === 0x2ca3)
    ses.setPermissionCheckHandler((_wc, permission) =>
      permission === 'usb' || permission === 'media' || permission === 'notifications')
  } catch (e) { console.error('WebUSB 授权设置失败', e) }
}
app.whenReady().then(() => { setupWebUsb(); loadSettings(); ensureDirs(); createWindow(); startHotReload() })
// macOS 点 X 只关窗口不退出 App，点 Dock 图标 activate 重开窗口；真正退出走 Cmd+Q/右键退出
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (!quitting) createWindow() })

// 低电量系统通知：渲染进程判定低于 20% 后经此通道发 macOS/Windows 系统通知，点通知唤回窗口。
ipcMain.handle('dji:notify', (_e, title, body) => {
  if (!Notification.isSupported()) return { ok: false, error: '当前系统不支持通知' }
  try {
    const n = new Notification({
      title: String(title || 'DJI 麦克风电量低').slice(0, 120),
      body: String(body || '').slice(0, 240),
    })
    n.on('click', () => { if (!quitting) createWindow() })
    n.on('failed', (_ev, err) => console.error('系统通知发送失败', err))
    n.show()
    return { ok: true }
  } catch (e) { return { ok: false, error: e.message } }
})
ipcMain.handle('dji:list', () => state())
ipcMain.handle('dji:refresh', () => {
  const prevTotal = storageCache ? storageCache.reduce((s, r) => s + r.bytes, 0) : null
  scanStorage()
  const total = storageCache.reduce((s, r) => s + r.bytes, 0)
  const notice = prevTotal === null || total === prevTotal
    ? '重新扫描完成：数据无变化'
    : `重新扫描完成：合计${total > prevTotal ? '增加' : '减少'} ${fmtBytes(Math.abs(total - prevTotal))}`
  return state({ storageNotice: notice })
})
ipcMain.handle('dji:save', (_e, name, data) => {
  ensureDirs()
  const buf = Buffer.from(data)
  const p = path.join(recDir(), path.basename(name))
  fs.writeFileSync(p, buf)
  const storageNotice = applyRecordingSizeChange(buf.length, '录音保存后')
  return state({ saved: { name: path.basename(p), path: p }, storageNotice })
})
ipcMain.handle('dji:delete', async (_e, p) => {
  let size = 0
  try { size = fs.statSync(p).size } catch {}
  try { await trash(p) } catch (err) { return state({ error: `删除录音失败：${err.message}` }) }
  const inRecDir = path.dirname(p) === recDir()
  const storageNotice = inRecDir ? applyRecordingSizeChange(-size, '删除录音后') : undefined
  return state({ storageNotice })
})
ipcMain.handle('dji:choose-audio', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: '音频', extensions: ['mp3', 'wav'] }],
  })
  if (r.canceled) return null
  const p = r.filePaths[0]
  // 外部文件只播放不复制，不计入录音目录占用
  return { name: path.basename(p), path: p, url: pathToFileURL(p).href, size: fs.statSync(p).size, external: true }
})
ipcMain.handle('dji:open-dir', async () => {
  ensureDirs()
  const err = await shell.openPath(recDir())
  return err ? `macOS 未能打开录音目录：${recDir()}` : ''
})
ipcMain.handle('dji:reveal', (_e, p) => { shell.showItemInFolder(p) })
ipcMain.handle('dji:open-with', async (_e, p) => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择音频编辑软件',
    message: '选择 Audacity、GarageBand、Logic Pro 或其他可编辑音频的应用。',
    properties: ['openFile'],
  })
  if (r.canceled) return
  const appPath = r.filePaths[0]
  if (process.platform === 'darwin') spawn('open', ['-a', appPath, p], { detached: true }).unref()
  else spawn(appPath, [p], { detached: true }).unref()
})
ipcMain.handle('dji:choose-dir', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择 DJI 麦克风录音目录',
    message: '之后录制的 WAV 文件会保存在这里。已有录音不会移动。',
    buttonLabel: '使用此目录',
    properties: ['openDirectory', 'createDirectory'],
  })
  if (r.canceled) return null
  settings.recordingDirectory = r.filePaths[0]
  if (!settings.managedDirectories.includes(r.filePaths[0]))
    settings.managedDirectories.push(r.filePaths[0])
  saveSettings(); ensureDirs(); scanStorage()
  return state()
})
ipcMain.handle('dji:clear-recordings', async () => {
  const files = listFiles()
  let moved = 0, movedBytes = 0; const failures = []
  for (const f of files) {
    try { await trash(f.path); moved++; movedBytes += f.size }
    catch (err) { failures.push(`${f.name}：${err.message}`) }
  }
  const storageNotice = movedBytes ? applyRecordingSizeChange(-movedBytes, '清理当前目录音频后') : undefined
  return state({ moved, failures, storageNotice })
})
ipcMain.handle('dji:cleanup-expired', async (_e, retentionDays) => {
  settings.retentionDays = Math.min(30, Math.max(1, retentionDays | 0 || 7))
  saveSettings()
  const cutoff = Date.now() - settings.retentionDays * 86400000
  const audioExt = ['wav', 'aif', 'aiff', 'caf', 'm4a', 'mp3']
  const imageExt = ['png', 'jpg', 'jpeg', 'heic', 'tif', 'tiff', 'gif', 'webp']
  let matching = 0, moved = 0, checked = 0; const failures = []
  const sweep = async (dir, exts) => {
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) { await sweep(p, exts); continue }
      if (!e.isFile()) continue
      if (exts && !exts.includes(path.extname(e.name).slice(1).toLowerCase())) continue
      let st; try { st = fs.statSync(p) } catch { continue }
      checked++
      if (st.mtimeMs >= cutoff) continue
      matching++
      try { await trash(p); moved++ } catch (err) { failures.push(`${e.name}：${err.message}`) }
    }
  }
  for (const d of new Set(settings.managedDirectories)) await sweep(d, audioExt)
  await sweep(imageDir(), imageExt)
  await sweep(cacheDir(), null)
  scanStorage() // 清理后全扫纠偏（手动清理动作，非日常保存/删除路径）
  return state({ matching, moved, checked, failures })
})

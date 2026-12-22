// DJIMicTool（大疆麦克风Mini）Electron 主进程
// 存储统一 DJIMicTool：Application Support/DJIMicTool（recordings/recovery/images）+ Library/Caches/DJIMicTool。
// 旧目录（DJI麦克风检测-跨平台版/录音等）首次启动自动迁移设置与文件。appId 保持不变以保留麦克风权限记录。
// 保存/删除录音时在同一操作内原子增减录音目录占用并返回；手动刷新才全目录扫描纠偏。
const { app, BrowserWindow, ipcMain, dialog, shell, session, Notification } = require('electron')
const path = require('path'), fs = require('fs'), os = require('os')
const { pathToFileURL } = require('url')
const { spawn } = require('child_process')

let win
let storageCache = null // [{title,path,bytes}]，手动刷新前不全扫
let storageUpdatedAt = null

const supportDir = () => path.join(app.getPath('appData'), 'DJIMicTool')
// Electron userData 也统一到 DJIMicTool（旧默认 dji-mic-tool 残留 Local Storage/缓存）；
// 一次性复制 Local Storage，旧目录保留备份，marker 防重复。appId 不改保麦克风权限。
function migrateUserData() {
  const dir = supportDir(), marker = path.join(dir, '.user-data-migrated.json')
  try { fs.mkdirSync(dir, { recursive: true }) } catch {}
  try { app.setPath('userData', dir) } catch {}
  if (fs.existsSync(marker)) return
  for (const name of ['dji-mic-tool', 'dji-mic-check']) {
    try { const src = path.join(app.getPath('appData'), name, 'Local Storage'), dst = path.join(dir, 'Local Storage')
      if (fs.existsSync(src) && !fs.existsSync(dst)) fs.cpSync(src, dst, { recursive: true }) } catch {}
  }
  try { fs.writeFileSync(marker, JSON.stringify({ migratedAt: new Date().toISOString() })) } catch {}
}
migrateUserData()
const defaultRecDir = () => path.join(supportDir(), 'recordings')
const recoveryDir = () => path.join(supportDir(), 'recovery')
const imageDir = () => path.join(supportDir(), 'images')
const cacheDir = () => path.join(app.getPath('cache'), 'DJIMicTool')
const settingsFile = () => path.join(supportDir(), 'settings.json')
const legacySupportDir = () => path.join(app.getPath('appData'), 'DJI麦克风检测-跨平台版')
// 旧路径 -> 新路径（旧支持目录内的子目录映射到英文名；目录外路径原样保留）
function remapLegacyPath(p) {
  if (!p) return p
  const legacy = legacySupportDir()
  if (p === legacy) return supportDir()
  if (p.startsWith(legacy + path.sep)) {
    const rest = p.slice(legacy.length + 1)
    const map = { '录音': 'recordings', '异常录音恢复': 'recovery', '图片': 'images' }
    const first = rest.split(path.sep)[0]
    return path.join(supportDir(), map[first] || first, ...rest.split(path.sep).slice(1))
  }
  return p
}
function migrateLegacy() {
  try {
    const legacy = legacySupportDir()
    if (!fs.existsSync(legacy)) return
    for (const [oldName, newDir] of [['录音', defaultRecDir()], ['异常录音恢复', recoveryDir()], ['图片', imageDir()]]) {
      const oldDir = path.join(legacy, oldName)
      if (!fs.existsSync(oldDir)) continue
      fs.mkdirSync(newDir, { recursive: true })
      for (const f of fs.readdirSync(oldDir)) {
        const dst = path.join(newDir, f)
        if (!fs.existsSync(dst)) fs.copyFileSync(path.join(oldDir, f), dst)
      }
    }
  } catch {}
}

let settings = { recordingDirectory: '', managedDirectories: [], retentionDays: 7 }
function loadSettings() {
  migrateLegacy()
  let raw = null
  try { raw = fs.readFileSync(settingsFile(), 'utf8') } catch {}
  if (raw == null) { try { raw = fs.readFileSync(path.join(legacySupportDir(), 'dji-settings.json'), 'utf8') } catch {} }
  try { if (raw) settings = { ...settings, ...JSON.parse(raw) } } catch {}
  const isSwiftDir = p => /DJI ?麦克风检测([/\\]|$)/.test(p || '') && !/跨平台版/.test(p || '')
  settings.recordingDirectory = remapLegacyPath(settings.recordingDirectory)
  if (!settings.recordingDirectory || isSwiftDir(settings.recordingDirectory))
    settings.recordingDirectory = defaultRecDir()
  settings.managedDirectories = [...new Set((settings.managedDirectories || []).map(remapLegacyPath).filter(p => !isSwiftDir(p)))]
  if (!settings.managedDirectories.includes(settings.recordingDirectory))
    settings.managedDirectories.push(settings.recordingDirectory)
}
function saveSettings() {
  try {
    fs.mkdirSync(supportDir(), { recursive: true })
    const f = settingsFile(), tmp = f + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2))
    fs.renameSync(tmp, f) // 原子替换：写到一半崩溃不会留下半截 JSON 导致设置丢失
    return true
  } catch (e) { console.error('保存设置失败', e); return false }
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
    { title: '录音目录', path: recDir(), bytes: dirSize(recDir()) },
    { title: '异常录音恢复副本', path: recoveryDir(), bytes: dirSize(recoveryDir()) },
    ...settings.managedDirectories
      .filter(p => p !== recDir())
      .map(p => ({ title: '以前使用的录音目录', path: p, bytes: dirSize(p) })),
    { title: '应用缓存', path: cacheDir(), bytes: dirSize(cacheDir()) },
    { title: '应用图片', path: imageDir(), bytes: dirSize(imageDir()) },
  ]
  storageCache = rows
  storageUpdatedAt = Date.now()
  return rows
}
function listFiles() {
  ensureDirs()
  return fs.readdirSync(recDir())
    .filter(f => /\.(wav|mp3)$/i.test(f))
    .map(f => {
      const p = path.join(recDir(), f)
      try {
        const st = fs.statSync(p)
        return { name: f, path: p, url: pathToFileURL(p).href, size: st.size, modifiedAt: st.mtimeMs }
      } catch { return null } // 并发删除/移动：跳过不可读文件，不让整个列表 IPC 失败
    })
    .filter(Boolean)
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

// 界面热更新：桌面源码 renderer-dist（~/Desktop/DJIMicTool/renderer-dist）存在就优先加载它，
// 不存在才退回包内界面。绝不按 mtime 和包内界面比新旧——打包后包内副本 mtime 更新，
// 会把桌面界面判成旧的、热更新失效（摄像头 App 已踩过，2026-12-21）。
// 改完界面只需把新构建 renderer-dist 同步到桌面源码（assets 先、index.html 最后），
// App 按 index.html 内容哈希判变自动刷新，不用重新打包；主进程 main.js 改动仍需打包一次。
// 路径可用环境变量 DJIMIC_RENDERER 覆盖（指向 index.html）。
const crypto = require('crypto')
const extDist = process.env.DJIMIC_RENDERER || path.join(os.homedir(), 'Desktop', 'DJIMicTool', 'renderer-dist', 'index.html')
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
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('dji:window-shown'); return win }
  const w = new BrowserWindow({
    width: 900, height: 760, backgroundColor: '#f0f2fa',
    // 窗口/任务栏图标（Windows/Linux 与开发运行）；macOS Dock/Finder 图标由打包的 icon.icns 决定
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  })
  win = w
  // macOS 点 X 只隐藏窗口、App 后台常驻（渲染进程活着，唤回时重读电量）；真正退出走 Cmd+Q。
  w.on('close', e => { if (process.platform === 'darwin' && !quitting) { e.preventDefault(); w.hide() } })
  w.on('closed', () => { if (win === w) win = null })
  const curDist = fs.existsSync(extDist) ? extDist : distFile
  const failMsg = e => { try { console.error('页面加载失败', e) } catch {} }
  w.loadFile(curDist).catch(e => {
    failMsg(e)
    // 热更新入口文件缺失/损坏：退回包内界面，避免窗口白屏
    if (curDist !== distFile) w.loadFile(distFile).catch(failMsg)
  })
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
  .catch(e => {
    try { console.error('启动失败', e) } catch {}
    try { dialog.showErrorBox('DJI麦克风检测启动失败', String(e && e.message ? e.message : e)) } catch {}
  })
// macOS 点 X 只关窗口不退出 App，点 Dock 图标 activate 重开窗口；真正退出走 Cmd+Q/右键退出
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (!quitting) createWindow() })

// 低电量系统通知：渲染进程判定 29%/14% 且 App 在后台时经此通道发系统通知，点通知唤回窗口。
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
// 全局/业务错误日志：渲染进程 src/main.js 未捕获异常弹框后经此追加写支持目录 client-error.log（append-only）。
// 主进程+preload 改动，需重新打包一次进包；旧打包版无此通道时渲染层降级 console，弹框仍显示。
ipcMain.handle('dji:client-error', (_e, payload) => {
  try {
    fs.mkdirSync(supportDir(), { recursive: true })
    const p = path.join(supportDir(), 'client-error.log')
    try { if (fs.statSync(p).size > 2 * 1024 * 1024) fs.renameSync(p, p + '.old') } catch {} // 超 2MB 轮转，防无限增长
    const line = `[${String(payload?.at || new Date().toISOString())}] [${String(payload?.source || 'unknown').slice(0, 80)}] ${String(payload?.message || '未知错误').slice(0, 2000)}\n${String(payload?.stack || '').slice(0, 8000)}\n`
    fs.appendFileSync(p, line, { mode: 0o600 })
    try { fs.chmodSync(p, 0o600) } catch {}
    return { ok: true, path: p }
  } catch (e) { console.error('client-error 日志写入失败', e); return { ok: false, error: e.message } }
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
  try {
    ensureDirs()
    const buf = Buffer.from(data)
    const base = path.basename(String(name || ''))
    if (!/\.(wav|mp3)$/i.test(base)) return state({ error: '保存录音失败：文件名必须以 .wav 或 .mp3 结尾' })
    const p = path.join(recDir(), base)
    fs.writeFileSync(p, buf)
    const storageNotice = applyRecordingSizeChange(buf.length, '录音保存后')
    return state({ saved: { name: base, path: p }, storageNotice })
  } catch (e) {
    return state({ error: `保存录音失败：${e && e.message ? e.message : e}` })
  }
})
ipcMain.handle('dji:delete', async (_e, p) => {
  // 只允许删当前录音目录下的音频文件：渲染层传入的任意路径一律拒绝，防误删/被注入删除其他文件
  let dir = '', base = ''
  try { dir = path.dirname(path.resolve(String(p || ''))); base = path.basename(String(p || '')) } catch {}
  if (!base || !/\.(wav|mp3)$/i.test(base) || dir !== path.resolve(recDir())) return state({ error: '删除录音失败：只能删除当前录音目录里的音频文件' })
  let size = 0
  try { size = fs.statSync(p).size } catch {}
  try { await trash(p) } catch (err) { return state({ error: `删除录音失败：${err && err.message ? err.message : err}` }) }
  const storageNotice = applyRecordingSizeChange(-size, '删除录音后')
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
  try { return { name: path.basename(p), path: p, url: pathToFileURL(p).href, size: fs.statSync(p).size, external: true } }
  catch { return { error: '打开音频文件失败：文件不存在或无法读取' } }
})
ipcMain.handle('dji:open-dir', async () => {
  try { ensureDirs() } catch (e) { return `录音目录不可用：${recDir()}（${e && e.message ? e.message : e}）` }
  const err = await shell.openPath(recDir())
  return err ? `未能打开录音目录：${recDir()}（${err}）` : ''
})
ipcMain.handle('dji:reveal', (_e, p) => { try { shell.showItemInFolder(String(p || '')) } catch {} return { ok: true } })
ipcMain.handle('dji:open-with', async (_e, p) => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择音频编辑软件',
    message: '选择 Audacity、GarageBand、Logic Pro 或其他可编辑音频的应用。',
    properties: ['openFile'],
  })
  if (r.canceled) return { ok: false, canceled: true }
  const appPath = r.filePaths[0]
  if (!appPath) return { ok: false, error: '没有选择应用' }
  try {
    // detached 子进程必须监听 error：spawn 失败（目标不存在等）不处理会变成主进程未捕获异常
    const cmd = process.platform === 'darwin' ? 'open' : appPath
    const args = process.platform === 'darwin' ? ['-a', appPath, p] : [p]
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' })
    child.on('error', err => { try { console.error('打开音频编辑应用失败', err) } catch {} })
    child.unref()
    return { ok: true }
  } catch (e) { return { ok: false, error: `打开应用失败：${e && e.message ? e.message : e}` } }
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

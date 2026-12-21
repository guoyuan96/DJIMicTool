// 启动自检 / 渲染测试：Electron 加载 renderer-dist，断言关键文字已渲染、无全局错误弹框、无空白页。
// 用法：npm run build && npm run test:render
// 跨平台：node 直接运行本文件时自动找 Electron 二进制启动自己；Linux 无 DISPLAY 时自动套 xvfb-run。
// 退出码：0 通过；非 0 失败（空白/致命错误/超时/Electron 缺失），原因打印到 stderr。
const path = require('path')
const fs = require('fs')
const os = require('os')

const root = path.join(__dirname, '..')
const indexHtml = path.join(root, 'renderer-dist', 'index.html')
const KEYWORDS = ['大疆麦克风Mini', 'USB 接收器', '电量', '刷新设备', '开始录音']

if (!process.versions.electron) {
  // ---- node 启动器模式 ----
  const { spawn } = require('child_process')
  function electronBinary() {
    if (process.env.ELECTRON_PATH && fs.existsSync(process.env.ELECTRON_PATH)) return process.env.ELECTRON_PATH
    try { const p = require('electron'); if (typeof p === 'string' && fs.existsSync(p)) return p } catch {}
    // VM 里本项目 electron 二进制未下载时的兜底（同级项目已下载的二进制）；正式环境走上面的 require('electron')
    const candidates = [
      path.join(root, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron'),
      path.join(root, '..', 'proxy-app', 'node_modules', 'electron', 'dist', 'electron'),
    ]
    return candidates.find(p => fs.existsSync(p)) || null
  }
  const bin = electronBinary()
  if (!bin) {
    console.error('render-check FAIL: 找不到 Electron 二进制，请先 npm install（或设 ELECTRON_PATH）')
    process.exit(2)
  }
  const args = ['--no-sandbox', '--disable-gpu', __filename]
  let cmd = bin, cmdArgs = args
  if (process.platform === 'linux' && !process.env.DISPLAY) {
    cmd = 'xvfb-run'; cmdArgs = ['-a', bin, ...args]
  }
  const child = spawn(cmd, cmdArgs, { stdio: 'inherit', env: process.env })
  const killer = setTimeout(() => { console.error('render-check FAIL: 超时 60s'); child.kill('SIGKILL') }, 60000)
  child.on('error', e => { clearTimeout(killer); console.error('render-check FAIL: 启动失败', e.message); process.exit(2) })
  child.on('exit', code => { clearTimeout(killer); process.exit(code ?? 1) })
} else {
  // ---- Electron 模式 ----
  const { app, BrowserWindow } = require('electron')
  app.disableHardwareAcceleration()
  const fail = msg => { console.error('render-check FAIL:', msg); app.exit(1) }
  if (!fs.existsSync(indexHtml)) fail(`renderer-dist/index.html 不存在，先 npm run build（${indexHtml}）`)

  // 临时 preload：stub window.api，避免无主进程 IPC 时 onMounted 抛错误报致命错误
  const preloadPath = path.join(os.tmpdir(), `djimic-render-check-preload-${process.pid}.cjs`)
  fs.writeFileSync(preloadPath, `
    const { contextBridge } = require('electron')
    const state = { dir: '', files: [], count: 0, storage: [], storageBytes: 0, storageUpdatedAt: Date.now(), retentionDays: 7 }
    const ok = async () => state
    contextBridge.exposeInMainWorld('api', {
      list: ok, refresh: ok, save: ok, remove: ok, chooseAudio: async () => null,
      openDir: async () => '', reveal: () => {}, openWith: () => {}, chooseDir: async () => null,
      clearRecordings: async () => ({ ...state, moved: 0, failures: [] }),
      cleanupExpired: async () => ({ ...state, matching: 0, moved: 0, checked: 0, failures: [] }),
      notify: async () => ({ ok: true }), clientError: async () => ({ ok: true }),
    })`)

  const consoleErrors = []
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      show: false, width: 900, height: 760,
      webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    })
    win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) consoleErrors.push(message) })
    win.webContents.on('render-process-gone', (_e, d) => fail(`渲染进程退出 ${JSON.stringify(d)}`))
    try {
      await win.loadFile(indexHtml)
    } catch (e) { return fail(`加载 renderer-dist 失败：${e.message}`) }
    // 等 Vue mount + onMounted 异步完成
    await new Promise(r => setTimeout(r, 2500))
    let result
    try {
      result = await win.webContents.executeJavaScript(`(() => ({
        text: document.body ? document.body.innerText : '',
        appHtmlLen: document.querySelector('#app') ? document.querySelector('#app').innerHTML.length : 0,
        overlay: !!document.querySelector('#global-error-overlay'),
        overlayText: document.querySelector('#global-error-overlay')?.innerText || '',
      }))()`)
    } catch (e) { return fail(`读取 DOM 失败：${e.message}`) }
    try { fs.unlinkSync(preloadPath) } catch {}
    if (!result.appHtmlLen || result.text.trim().length < 20) return fail(`空白页：#app innerHTML=${result.appHtmlLen}，正文长度=${result.text.trim().length}`)
    if (result.overlay) return fail(`出现全局错误弹框：${result.overlayText.slice(0, 300)}`)
    const missing = KEYWORDS.filter(k => !result.text.includes(k))
    if (missing.length) return fail(`DOM 缺关键文字：${missing.join('、')}；正文前 300 字：${result.text.slice(0, 300)}`)
    const fatal = consoleErrors.filter(m => !/client-error/.test(m))
    if (fatal.length) return fail(`控制台致命错误：${fatal.join(' | ').slice(0, 500)}`)
    console.log(`render-check PASS: DOM 含 ${KEYWORDS.join(' / ')}，#app innerHTML=${result.appHtmlLen}，无全局错误弹框`)
    app.exit(0)
  }).catch(e => fail(e.message))
  setTimeout(() => fail('Electron 内超时 30s'), 30000).unref?.()
}

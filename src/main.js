import { createApp } from 'vue'
import App from './App.vue'

// 全局错误处理：未捕获异常（mount 失败 / window error / unhandledrejection / Vue errorHandler）
// 才弹全局错误框并写日志；业务错误（录音、刷新、清理等）由 App.vue 内联提示，只写 log 不弹全局框。
// 日志经 preload 的 api.clientError 走主进程 IPC 追加到支持目录 client-error.log（旧打包版无此通道时静默降级到 console）。
function logClientError(source, err) {
  const payload = {
    source: String(source || 'unknown'),
    message: String(err?.message || err || '未知错误'),
    stack: String(err?.stack || ''),
    at: new Date().toISOString(),
  }
  try { console.error('[client-error]', payload.source, payload.message, payload.stack) } catch {}
  try { window.api?.clientError?.(payload)?.catch?.(() => {}) } catch {}
  return payload
}
// 业务代码可调用：只写日志、不弹窗
window.logClientError = (source, err) => logClientError(source, err)

let overlayEl = null
function showGlobalError(source, err) {
  const payload = logClientError(source, err)
  try {
    if (!overlayEl || !document.body.contains(overlayEl)) {
      overlayEl = document.createElement('div')
      overlayEl.id = 'global-error-overlay'
      overlayEl.setAttribute('role', 'alertdialog')
      overlayEl.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(20,24,40,.55);display:flex;align-items:center;justify-content:center;padding:24px'
      overlayEl.innerHTML = `
        <div style="background:#fff;color:#1f293d;border-radius:16px;max-width:560px;width:100%;padding:22px;box-shadow:0 18px 50px rgba(0,0,0,.3);font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif">
          <h2 style="margin:0 0 10px;font-size:19px;color:#c62828">程序出错</h2>
          <p class="ge-msg" style="margin:0 0 10px;word-break:break-word"></p>
          <pre class="ge-stack" style="margin:0 0 14px;max-height:180px;overflow:auto;background:#f4f6fb;border-radius:10px;padding:10px;font-size:12px;white-space:pre-wrap;word-break:break-word"></pre>
          <p style="margin:0 0 14px;color:#5e6b82;font-size:13px">错误已写入日志文件 client-error.log（应用支持目录）。可关闭此框继续使用，或重新加载界面。</p>
          <div style="display:flex;gap:10px;justify-content:flex-end">
            <button class="ge-reload" style="border:0;border-radius:10px;padding:9px 16px;cursor:pointer;background:#e8edf7;color:#1f293d">重新加载</button>
            <button class="ge-close" style="border:0;border-radius:10px;padding:9px 16px;cursor:pointer;background:#146e9e;color:#fff">关闭</button>
          </div>
        </div>`
      overlayEl.querySelector('.ge-close').addEventListener('click', () => { overlayEl.remove(); overlayEl = null })
      overlayEl.querySelector('.ge-reload').addEventListener('click', () => location.reload())
      document.body.appendChild(overlayEl)
    }
    overlayEl.querySelector('.ge-msg').textContent = payload.message
    overlayEl.querySelector('.ge-stack').textContent = payload.stack || payload.message
  } catch (e) {
    try { console.error('全局错误弹框显示失败', e) } catch {}
  }
}

window.addEventListener('error', e => showGlobalError('window.error', e.error || e.message))
window.addEventListener('unhandledrejection', e => showGlobalError('unhandledrejection', e.reason))

try {
  const app = createApp(App)
  app.config.errorHandler = (err, _instance, info) => showGlobalError(`vue:${info || 'errorHandler'}`, err)
  app.mount('#app')
} catch (err) {
  showGlobalError('mount', err)
}

<template>
<div class="app">
  <header>
    <div class="logo"><b>DJI</b>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="9" y="2" width="6" height="11" rx="3" fill="#fff"/><path d="M10.5 6h3M10.5 8.5h3" stroke="#000" stroke-width="1.1" stroke-linecap="round"/><path d="M12 13v3" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M6.5 15.5a5.5 5.5 0 0 0 11 0" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M3.5 8v4M20.5 8v4" stroke="#38b6e8" stroke-width="1.8" stroke-linecap="round"/></svg>
    </div>
    <div class="titles"><h1>大疆麦克风Mini</h1><p>实时监听 · 频段分析 · 录音回放 · v{{ appVersion }}</p></div>
    <div class="spacer"></div>
    <button class="small" :disabled="updateChecking" @click="checkUpdate">{{ updateChecking ? '检查中…' : '检查更新' }}</button>
    <button v-if="updateUrl" class="small cyan-btn" @click="openUpdateDownload">打开下载</button>
  </header>
  <p v-if="updateMsg" class="muted small" style="margin:4px 0">{{ updateMsg }}</p>
  <nav class="tabs">
    <button v-for="(t,i) in ['测试','音频','设置']" :key="t" :class="{active:page===i}" @click="page=i">{{ ['∿','◉','⚙'][i] }} {{ t }}</button>
    <button class="refresh tab-refresh" :disabled="refreshingDevices" @click="refreshDevices(true)">{{ refreshingDevices ? '刷新中…' : '刷新设备' }}</button>
  </nav>
  <main>
    <!-- 测试页顺序：状态三卡 / 电量小行 / 操作 / 输入波形 / 实际输入与录音格式 / 指南 -->
    <section v-if="page===0" class="page">
      <div class="status-grid">
        <div class="card status">
          <div class="status-head"><small>USB 接收器</small><i class="dot" :style="{background:usbName?'#21854f':'#ab660a'}"></i></div><b>{{ usbName ? 'USB 已枚举' : '未枚举' }}</b><p>{{ usbName || '通过 USB 设备描述识别' }}</p>
        </div>
        <div class="card status">
          <div class="status-head"><small>macOS DJI 音频输入</small><i class="dot" :style="{background:audioStateColor}"></i></div><b>{{ audioInputTitle }}</b><p>{{ micName || 'macOS 未枚举 DJI 音频设备' }}</p>
        </div>
        <div class="card status">
          <div class="status-head"><small>麦克风权限</small><i class="dot" :style="{background:permissionColor}"></i></div><b>{{ permissionTitle }}</b><p>{{ permissionDetail }}</p>
        </div>
      </div>

      <!-- 电量紧凑小行：不占大卡片，保证开始录音后输入波形同屏可见；详细说明放悬停 title -->
      <div class="batt-strip" :title="batteryTitle">
        <svg class="batt-icon" viewBox="0 0 32 16" width="32" height="16" aria-hidden="true"><rect x="1" y="2.5" width="26" height="11" rx="3.5" fill="none" :stroke="tx1 ? battColor(tx1Pct) : '#9aa3b2'" stroke-width="1.6"/><rect x="28.5" y="5.5" width="2.5" height="5" rx="1" :fill="tx1 ? battColor(tx1Pct) : '#9aa3b2'"/><rect v-if="tx1" x="3" y="4.5" width="22" height="7" rx="2" :fill="battColor(tx1Pct)" :style="{transform:`scaleX(${Math.max(tx1Pct,4)/100})`,transformOrigin:'3px 8px'}"/><path v-if="tx1?.charging" d="M16.5 3.5 12 9h3l-1.5 3.5L18 7h-3z" fill="#fff" stroke="rgba(0,0,0,.25)" stroke-width=".5"/></svg>
        <template v-if="battery?.ok && tx1">
          <span class="batt-chip">发射器1电量 <b :style="{color:battColor(tx1Pct)}">{{ tx1Pct }}%</b><span v-if="tx1.charging" class="green-text">充电中</span><span v-else-if="tx1.gauge>=6" class="red-text">请充电</span></span>
          <span class="muted small">读取于 {{ timeShort(battery.at) }}</span>
        </template>
        <span v-else class="muted small batt-note">{{ batteryReading ? '正在读取…' : (battery?.ok ? (battery.txNote || '未读到发射器1电量（发射器开机配对后重新打开 App 读取）') : (battery?.message || '打开 App 时自动读取电量')) }}</span>
      </div>
      <p v-if="batteryNotice" class="amber-text small" style="margin:0">{{ batteryNotice }}</p>

      <div class="actions">
        <div class="row">
          <button class="big" :class="running?'red':'green'" @click="running?stopDetection():startDetection()">{{ running ? (awaiting?'■ 取消等待':'■ 停止并保存') : '◉ 开始录音' }}</button>
        </div>
        <p v-if="deviceRefreshNotice" class="cyan-text small">✓ {{ deviceRefreshNotice }}</p>
        <p v-if="error" class="red-text small">⚠ {{ error }}</p>
        <p v-else-if="awaiting" class="amber-text small">∿ {{ recordingNotice || '等待实际声音；未创建录音文件。' }}</p>
        <p v-else-if="recording" class="red-text small">● 正在检测并录音：{{ fmtHMS(recSeconds) }}。点击上方按钮停止并保存。</p>
        <p v-else-if="recordingNotice" class="muted small" style="white-space:pre-line">✓ {{ recordingNotice }}</p>
        <p v-else class="muted small">开始录音会同步检测实际输入；停止时自动保存。实时波形和频段在下方显示。</p>
      </div>

      <div class="card">
        <div class="card-head"><div><h2>输入波形</h2><p>{{ micName || '开始录音后等待实际声音' }}</p></div>
          <div class="sound-pill" :style="{color:soundColor,background:soundColor+'1f'}"><i :style="{background:soundColor}"></i>{{ soundTitle }}</div></div>
        <canvas ref="wave" width="880" height="108" class="wave"></canvas>
        <div class="level-row">
          <div class="level-main">
            <div class="between"><small class="muted">当前音量</small><b class="mono">{{ running?dbLabel(rmsDb):'— dBFS' }}</b></div>
            <div class="levelbar"><div :style="{width:levelPct+'%'}"></div></div>
            <div class="between mono small"><span class="muted">-60 dBFS</span><span :class="{'red-text':peakHold>-1,'muted':peakHold<=-1}">峰值保持  {{ running?dbLabel(peakHold):'— dBFS' }}</span></div>
          </div>
          <div class="peak mono"><div>峰值 {{ running?peak.toFixed(3):'—' }}</div>
            <div :style="{color:running?adviceColor:'#5e6b82'}">{{ running?advice:'讲话峰值参考 -24 至 -6 dBFS' }}</div></div>
        </div>
        <div class="bands">
          <div v-for="b in bands" :key="b.title" class="band">
            <div class="between"><b>{{ b.title }}</b><span class="mono muted small">{{ running?dbLabel(b.db):'— dBFS' }}</span></div>
            <div class="bandbar"><div :style="{width:(running?bandPct(b.db):0)+'%',background:b.color}"></div></div>
            <small class="muted">{{ b.range }}</small>
          </div>
        </div>
      </div>

      <div class="card">
        <h3>∿ 实际输入与录音格式</h3>
        <p class="muted small" style="font-weight:600">输入样本（运行时实测）</p>
        <div class="params" v-if="inputInfo">
          <div><span>采样率</span><b>{{ inputInfo.sampleRate }} Hz</b></div>
          <div><span>输入通道</span><b>{{ inputInfo.channels }} ch</b></div>
          <div><span>编码 / 位深</span><b>Linear PCM · Float · 32-bit</b></div>
          <div><span>字节序</span><b>Little Endian</b></div>
          <div><span>样本布局</span><b>非交错 Planar</b></div>
          <div><span>分析方式</span><b>{{ inputInfo.channels }} 声道平均混为单声道</b></div>
        </div>
        <p v-else class="muted small">开始检测后，这里显示实际交付的采样率、通道数、编码、位深、字节序和交错方式。</p>
        <p class="cyan-text small">录音输出：{{ settingsSummary }}。持续写入磁盘。</p>
      </div>

      <details class="card disclosure amber-border"><summary class="amber-text">怎样看音量、频段和收音位置</summary>
        <p><b class="green-text">低频 · 60–250 Hz</b><br><span class="muted small">声音厚度和低音，也容易看到风声、桌面震动、衣物摩擦或碰麦克风的闷响。</span></p>
        <p><b class="amber-text">中频 · 315 Hz–1.8 kHz</b><br><span class="muted small">人声主体和清晰度主要所在区域；正常说话时通常会明显变化。</span></p>
        <p><b class="purple-text">高频 · 2.5–7.5 kHz</b><br><span class="muted small">齿音、气声和辅音细节；键盘轻响、杯子碰撞等也可能带来短促变化。</span></p>
        <p class="muted small">dBFS 是数字音量刻度：越接近 0 越响，0 是数字上限；彩条从绿色过渡到黄色、红色代表电平变高。收到高于 RMS -50 dBFS 或峰值 -36 dBFS 的输入时，应用才确认有声音并开始写入录音。</p>
        <p class="muted small">佩戴建议：先夹在上胸部、离嘴约 15–20 cm，保持麦克风开孔无遮挡，避开项链、头发和衣料摩擦。桌面放置也能录到声音，但键盘、敲桌和房间回声会更明显。边说正常音量边看峰值，常用目标约 -24 至 -6 dBFS；峰值碰到 0 dBFS 附近就可能失真。</p>
      </details>
    </section>

    <!-- 音频页 -->
    <section v-if="page===1" class="page">
      <div class="card">
        <div class="card-head"><h3>最近录音</h3>
          <div class="row tight"><span class="mono muted small">共 {{ count }} 个 · 显示最新 10 条</span>
            <span v-if="listUpdatedAt" class="mono muted small">更新 {{ timeShort(listUpdatedAt) }}</span>
            <button class="small cyan-btn" @click="refreshList">刷新</button></div></div>

        <div v-if="current" class="player">
          <div class="row tight"><span class="mono small">{{ fmtPlay(cur) }}</span>
            <input type="range" min="0" :max="duration>0?duration:1" step="0.1" :value="cur" @input="seek" style="flex:1">
            <span class="mono small">{{ fmtPlay(duration) }}</span></div>
          <div class="row tight">
            <button class="small" @click="toggleCurrent" :title="playing?'停止回放':'播放录音'">{{ playing?'❚❚ 暂停':'▶ 播放' }}</button>
            <button class="small" @click="skip(-10)">后退10秒</button>
            <button class="small" @click="skip(10)">前进10秒</button>
            <label class="small">倍速 <select v-model.number="rate" @change="applyRate"><option v-for="r in [1,1.2,1.25,1.5,1.75,2]" :key="r" :value="r">{{ r }}x</option></select></label>
            <button class="small" @click="chooseAudio">选择其他音频文件播放</button>
            <span class="muted small">{{ current.name }}</span>
          </div>
        </div>
        <div v-else class="player"><button class="small" @click="chooseAudio">选择其他音频文件播放</button></div>

        <div v-for="f in files.slice(0,10)" :key="f.path" class="rec-row">
          <button class="icon-btn" @click="toggleFile(f)" :title="isPlayingFile(f)?'停止回放':'播放录音'">{{ isPlayingFile(f)?'❚❚':'▶' }}</button>
          <div class="menu-wrap">
            <button class="icon-btn round" @click="actionsPath=actionsPath===f.path?'':f.path" title="打开目录或选择编辑软件">…</button>
            <div v-if="actionsPath===f.path" class="menu">
              <div class="menu-name">{{ f.name }}</div><hr>
              <button @click="actionsPath='';revealFile(f)">在 Finder 中显示</button>
              <button @click="actionsPath='';openWith(f)">选择应用编辑…</button>
            </div>
          </div>
          <div class="rec-info"><div class="rec-name">{{ f.name }}</div>
            <small class="mono muted">{{ dateShort(f.modifiedAt) }} · {{ fmtSize(f.size) }}</small></div>
          <button class="icon-btn" @click="remove(f)" :title="'删除此录音'">🗑</button>
        </div>
      </div>
    </section>

    <!-- 设置页顺序照原 Swift：自动清理 / 自动录音设置 / 存储路径与占用空间 -->
    <section v-if="page===2" class="page">
      <div class="card"><h3>自动清理</h3>
        <div class="cleanup-grid">
          <span class="cleanup-label muted small">保留最近</span>
          <select v-model.number="retention" @change="retentionChanged"><option v-for="d in 30" :key="d" :value="d">{{ d }} 天</option></select>
          <button class="orange-btn" :disabled="cleaning" @click="cleanup(true)">{{ cleaning ? '清理中…' : '立即清理超期文件' }}</button>
          <button class="small" :disabled="recording||choosingDir" @click="chooseDir">{{ choosingDir ? '选择中…' : '更改录音目录…' }}</button>
          <button class="small cyan-btn" @click="openDir">打开录音目录</button>
          <button class="small red-text" @click="clearRecordings">清空当前目录音频…</button>
        </div>
        <p v-if="cleanupNotice" class="green-text small cleanup-notice">{{ cleanupNotice }}</p>
      </div>

      <div class="card"><div class="card-head"><h3>自动录音设置</h3><button class="small" @click="resetSettings">恢复默认</button></div>
        <p class="muted small">自定义文件名前缀（可选，最多 32 字符）</p>
        <div class="row tight"><input v-model="prefixDraft" maxlength="32" placeholder="留空使用 DJI 默认命名" :disabled="recording" style="flex:1">
          <span class="mono muted small">{{ prefixDraft.length }}/32</span>
          <button class="small cyan-btn" :disabled="recording||prefixDraft===prefix" @click="savePrefix">保存名称</button></div>
        <p v-if="prefixError" class="red-text small">⚠ {{ prefixError }}</p>
        <p class="muted small">命名规则：留空为 DJI_yyyyMMdd_HHmmss_SSS.{{ format }}；填写后为 前缀_yyyyMMdd_HHmmss_SSS.{{ format }}。时间精确到毫秒。</p>
        <div class="setting"><span>文件格式</span><select v-model="format" @change="normalizeSettings"><option value="wav">WAV</option><option value="mp3">MP3</option></select></div>
        <div class="setting"><span>采样率</span><select v-model.number="sampleRate" @change="normalizeSettings"><option v-for="r in sampleRates" :key="r" :value="r">{{ sampleRateLabel(r) }}</option></select></div>
        <div class="setting"><span>声道</span><select v-model.number="channels"><option :value="1">单声道 · Mono</option><option :value="2">双声道 · Stereo</option></select></div>
        <div class="setting" v-if="format==='wav'"><span>PCM 位深</span><select v-model.number="bitDepth"><option :value="16">16-bit（默认，兼容性好）</option><option :value="24">24-bit（更大动态范围）</option><option :value="32">32-bit 整数 PCM</option></select></div>
        <template v-else>
          <div class="setting"><span>MP3 比特率</span><select v-model.number="bitrate"><option v-for="r in supportedBitrates" :key="r" :value="r">{{ r }} kbps</option></select></div>
          <div class="row"><label class="small"><input type="checkbox" v-model="vbr"> 可变比特率 VBR（目标比特率为平均上限）</label></div>
          <div class="setting" v-if="channels===2"><span>立体声模式</span><select v-model="jointStereo"><option :value="true">联合立体声（推荐）</option><option :value="false">普通立体声</option></select></div>
          <div class="row tight"><span class="muted small">编码质量</span>
            <input type="range" min="0" max="9" step="1" v-model.number="mp3Quality" style="flex:1">
            <span class="mono muted small">{{ mp3Quality }} / 9</span><span class="muted small">0 质量最高；9 编码最快</span></div>
        </template>
        <p class="cyan-text small">当前：{{ settingsSummary }}。约 {{ estimatedMBPerMinute }} MB/分钟；不做自动增益或响度归一化。双声道输出会将单声道麦克风信号复制到左右声道。</p>
        <p class="muted small">默认：WAV、48 kHz、单声道、16-bit PCM。设置会保存；不修改就使用默认参数。</p>
        <p v-if="settingsNotice" class="green-text small">✓ {{ settingsNotice }}</p>
      </div>

      <div class="card"><div class="card-head"><h3>存储路径与占用空间</h3>
        <div class="row tight"><span v-if="storageUpdatedAt" class="mono muted small">更新于 {{ timeShort(storageUpdatedAt) }}</span>
          <button class="small green-btn" :disabled="refreshingStorage" @click="refreshStorage">↻ {{ refreshingStorage?'读取中…':'刷新大小' }}</button></div></div>
        <p v-if="storageNotice" class="cyan-text small">✓ {{ storageNotice }}</p>
        <div v-for="row in storage" :key="row.title+row.path" class="storage-row">
          <div class="between"><b class="small">{{ row.title }}</b><span class="mono cyan-text small">{{ fmtSize(row.bytes) }}</span></div>
          <p class="mono muted small">{{ row.path }}</p>
        </div>
        <hr>
        <p class="muted small">录音、异常恢复、缓存和图片都在 DJIMicTool 目录（Application Support/DJIMicTool、Library/Caches/DJIMicTool）。实时波形和频段图在内存中绘制，不生成图片文件。</p>
      </div>
    </section>
  </main>
  <audio ref="audio" @timeupdate="onTimeUpdate" @loadedmetadata="onDuration" @durationchange="onDuration" @ended="onEnded"></audio>
  <div v-if="modal" class="modal-mask"><div class="modal"><h4>操作结果</h4><p style="white-space:pre-line">{{ modal }}</p><button class="small cyan-btn" @click="modal=''">好</button></div></div>
  <div v-if="lowBatteryModal" class="modal-mask"><div class="modal"><h4>⚠ DJI 麦克风电量低</h4><p style="white-space:pre-line">{{ lowBatteryModal }}</p><button class="small cyan-btn" @click="lowBatteryModal=''">知道了</button></div></div>
  <div v-if="confirmClear" class="modal-mask"><div class="modal">
    <h4>将当前录音目录里的音频文件移到废纸篓？</h4>
    <p style="white-space:pre-line">目录：{{ dir }}
共 {{ count }} 个音频文件</p>
    <div class="row" style="justify-content:center"><button class="small red-text" @click="doClear">移到废纸篓（可恢复）</button>
    <button class="small" @click="confirmClear=false">取消</button></div></div></div>
</div>
</template>
<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { readBattery } from './dji-battery.js'
import { APP_VERSION, checkForUpdate } from './update-check.js'
const appVersion = APP_VERSION
const updateChecking = ref(false), updateMsg = ref(''), updateUrl = ref('')
async function checkUpdate() {
  if (updateChecking.value) return
  updateChecking.value = true; updateMsg.value = '正在检查更新…'; updateUrl.value = ''
  try { const r = await checkForUpdate('DJIMicTool'); updateMsg.value = r.message; updateUrl.value = r.status === 'available' ? r.url : '' }
  catch (e) { updateMsg.value = String(e?.message || e) }
  finally { updateChecking.value = false }
}
function openUpdateDownload() { if (updateUrl.value) window.open(updateUrl.value, '_blank') }

const api = window.api
const page = ref(0), running = ref(false), recording = ref(false), awaiting = ref(false), recSeconds = ref(0)
const micName = ref(''), usbName = ref(''), permissionState = ref('prompt'), deviceScanAt = ref(0)
const battery = ref(null), batteryReading = ref(false), batteryNotice = ref(''), lowBatteryModal = ref('')
const error = ref(''), recordingNotice = ref(''), deviceRefreshNotice = ref(''), modal = ref(''), refreshingDevices = ref(false)
const files = ref([]), count = ref(0), dir = ref(''), storage = ref([]), storageUpdatedAt = ref(0)
const storageNotice = ref(''), refreshingStorage = ref(false), listUpdatedAt = ref(0)
const current = ref(null), audio = ref(null), cur = ref(0), duration = ref(0), playing = ref(false), rate = ref(1)
const actionsPath = ref(''), confirmClear = ref(false), cleanupNotice = ref(''), cleaning = ref(false), choosingDir = ref(false)
const rmsDb = ref(-90), peak = ref(0), peakHold = ref(-90), inputInfo = ref(null), wave = ref(null)
const soundDetected = ref(false)
const retention = ref(7)
const saved = JSON.parse(localStorage.getItem('dji-settings') || '{}')
const prefix = ref(saved.prefix || ''), prefixDraft = ref(saved.prefix || ''), prefixError = ref('')
const format = ref(saved.format || 'wav'), sampleRate = ref(saved.sampleRate || 48000)
const channels = ref(saved.channels || 1), bitDepth = ref(saved.bitDepth || 16), bitrate = ref(saved.bitrate || 128)
const vbr = ref(!!saved.vbr), jointStereo = ref(saved.jointStereo !== false), mp3Quality = ref(saved.mp3Quality ?? 5)
const settingsNotice = ref('')
const bands = ref([
  { title: '低频', range: '60–250 Hz', db: -90, color: '#21854f' },
  { title: '中频', range: '315 Hz–1.8 kHz', db: -90, color: '#ab660a' },
  { title: '高频', range: '2.5–7.5 kHz', db: -90, color: '#6b4fb0' },
])
watch([prefix, format, sampleRate, channels, bitDepth, bitrate, vbr, jointStereo, mp3Quality], () => {
  localStorage.setItem('dji-settings', JSON.stringify({
    prefix: prefix.value, format: format.value, sampleRate: sampleRate.value, channels: channels.value,
    bitDepth: bitDepth.value, bitrate: bitrate.value, vbr: vbr.value,
    jointStereo: jointStereo.value, mp3Quality: mp3Quality.value }))
})

// ---- 格式化（照原 Swift） ----
const fmtPlay = s => (!isFinite(s) || s == null || s < 0) ? '--:--'
  : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const fmtHMS = s => [s / 3600, (s / 60) % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':')
const fmtSize = b => {
  if (b < 1000) return `${b} B`
  const u = ['KB', 'MB', 'GB', 'TB']; let v = b
  for (const x of u) { v /= 1000; if (v < 1000) return `${v.toFixed(1).replace(/\.0$/, '')} ${x}` }
  return `${v.toFixed(1)} TB`
}
const dbLabel = db => db <= -89 ? '— dBFS' : `${Math.round(db)} dBFS`
const sampleRateLabel = r => r >= 1000 ? `${(r / 1000).toFixed(1)} kHz` : `${r} Hz`
const timeShort = ts => new Date(ts).toLocaleTimeString('zh-CN', { hour: 'numeric', minute: '2-digit' })
const dateShort = ts => new Date(ts).toLocaleString('zh-CN',
  { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// ---- 设置选项（照原 Swift / STORAGE_AND_AUDIO.md） ----
const WAV_RATES = [8000, 11025, 16000, 22050, 32000, 44100, 48000, 96000]
const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000]
const sampleRates = computed(() => format.value === 'wav' ? WAV_RATES : MP3_RATES)
const supportedBitrates = computed(() => sampleRate.value <= 24000
  ? [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
  : [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320])
function normalizeSettings() {
  if (!sampleRates.value.includes(sampleRate.value)) sampleRate.value = 48000
  if (!supportedBitrates.value.includes(bitrate.value))
    bitrate.value = supportedBitrates.value.includes(128) ? 128 : supportedBitrates.value.at(-1)
  settingsNotice.value = ''
}
const settingsSummary = computed(() => {
  const ch = channels.value === 1 ? '单声道' : '双声道'
  return format.value === 'wav'
    ? `WAV · ${sampleRateLabel(sampleRate.value)} · ${ch} · 未压缩有符号 PCM ${bitDepth.value}-bit · Little Endian`
    : `MP3 · ${sampleRateLabel(sampleRate.value)} · ${ch} · ${channels.value === 1 ? 'Mono' : jointStereo.value ? 'Joint Stereo' : 'Stereo'} · ${bitrate.value} kbps ${vbr.value ? 'VBR（平均上限）' : 'CBR'} · 质量 ${mp3Quality.value}/9`
})
const estimatedMBPerMinute = computed(() => {
  const bps = format.value === 'wav'
    ? sampleRate.value * channels.value * (bitDepth.value / 8)
    : bitrate.value * 1000 / 8
  return (bps * 60 / 1e6).toFixed(1)
})
function resetSettings() {
  prefix.value = ''; prefixDraft.value = ''; format.value = 'wav'; sampleRate.value = 48000
  channels.value = 1; bitDepth.value = 16; bitrate.value = 128; vbr.value = false
  jointStereo.value = true; mp3Quality.value = 5
  settingsNotice.value = '已恢复 WAV、48 kHz、单声道、16-bit PCM 默认参数。'
}
function safePrefix(v) {
  let t = v.trim()
  if (/\.(wav|mp3)$/i.test(t)) t = t.slice(0, -4)
  const s = t.split(/[/\\:*?"<>|\n\r]/).filter(Boolean).join('_').replace(/^[\s.]+|[\s.]+$/g, '')
  return s ? s.slice(0, 32) : null
}
function savePrefix() {
  const t = prefixDraft.value.trim()
  if (t.length > 32) { prefixError.value = '文件名前缀最多 32 个字符。'; return }
  if (!t) { prefix.value = ''; prefixDraft.value = ''; prefixError.value = ''
    settingsNotice.value = '已保存：录音将使用 DJI 默认时间戳命名。'; return }
  const s = safePrefix(t)
  if (!s) { prefixError.value = '文件名前缀去除不支持的符号后为空，请换一个名称。'; return }
  prefix.value = s; prefixDraft.value = s; prefixError.value = ''
  settingsNotice.value = `已保存文件名前缀：${s}`
}

// ---- 状态文案（照原 Swift；未开始时音频输入/权限显示“待检测”） ----
const permissionTitle = computed(() =>
  permissionState.value === 'granted' ? '已授权' : permissionState.value === 'denied' ? '未授权' : '待检测')
const permissionDetail = computed(() =>
  permissionState.value === 'granted' ? 'macOS 已允许访问麦克风'
    : permissionState.value === 'denied' ? '需在系统设置中允许' : '开始检测时会请求权限')
const permissionColor = computed(() =>
  permissionState.value === 'granted' ? '#21854f' : permissionState.value === 'denied' ? '#c73340' : '#ab660a')
const audioInputTitle = computed(() => {
  if (!micName.value) return '未枚举'
  if (soundDetected.value) return '收到实际声音'
  if (awaiting.value) return '等待实际声音'
  return running.value ? '当前无声音' : '待检测'
})
const audioStateColor = computed(() =>
  !micName.value ? '#c73340' : soundDetected.value ? '#21854f' : '#ab660a')
const soundTitle = computed(() => !running.value ? '待检测'
  : awaiting.value ? '等待实际声音' : soundDetected.value ? '收到实际声音' : '等待声音')
const soundColor = computed(() => !running.value ? '#5e6b82' : soundDetected.value ? '#21854f' : '#ab660a')
const levelPct = computed(() => Math.max(0, Math.min(100, (rmsDb.value + 60) / 60 * 100)))
const bandPct = db => Math.max(0, Math.min(100, (db + 60) / 60 * 100))
const advice = computed(() => peakHold.value >= -1 ? '峰值接近 0 dBFS，可能削波。'
  : peakHold.value >= -24 && peakHold.value <= -6 ? '讲话峰值处于常用参考区间（约 -24 至 -6 dBFS）。'
  : peakHold.value < -24 ? '讲话峰值偏低，可靠近麦克风或提高输入增益。'
  : '峰值较高但尚未削波；建议避免持续接近 0 dBFS。')
const adviceColor = computed(() => peakHold.value >= -1 ? '#c73340'
  : peakHold.value >= -24 && peakHold.value <= -6 ? '#21854f'
  : peakHold.value > -6 ? '#ab660a' : '#5e6b82')

// ---- 设备 ----
const isDJI = label => /dji|wireless mic/i.test(label || '')
async function queryPermission() {
  try {
    const st = await navigator.permissions.query({ name: 'microphone' })
    permissionState.value = st.state
    st.onchange = () => { permissionState.value = st.state }
  } catch {}
}
async function enumerateDJI() {
  const ds = await navigator.mediaDevices.enumerateDevices()
  const inputs = ds.filter(d => d.kind === 'audioinput')
  return { inputs, dji: inputs.find(d => isDJI(d.label)) || null }
}
// ---- 电量（只读：WebUSB 被动读接收器状态推送，见 dji-battery.js 协议说明）----
// 只显示发射器1：图标填充+百分比，颜色按百分比变（>=80 绿满 / 50-79 黄绿 / 30-49 橙 / 21-29 橙红 / <=20 红）
const tx1 = computed(() => battery.value?.transmitters?.find(t => t.unit === 1 && t.gauge) || battery.value?.transmitters?.find(t => t.gauge) || null)
const tx1Pct = computed(() => tx1.value?.approx ?? 0)
// 7档7色（100/7≈14.3%一档）：1深绿 2绿 3黄绿 4黄 5橙 6橙红 7红
const BATT_COLORS = ['#15803d','#22c55e','#84cc16','#eab308','#f97316','#ea580c','#dc2626']
const battColor = pct => BATT_COLORS[Math.min(6, Math.max(0, 7 - Math.ceil(pct / (100/7))))] || '#dc2626'
const batteryTitle = computed(() => {
  const b = battery.value
  const head = (b?.modelName || b?.family || '发射器1电量（只读读取，不发送设置命令）')
    + (b?.productId ? ` · 2ca3:${b.productId.toString(16).padStart(4,'0')}` : '')
  const notes = [b?.receiverNote, b?.txNote].filter(Boolean).join('；')
  return head + (notes ? '。' + notes : '')
    + '。协议只有 7 档粗粒度、没有更细的百分比字段，所以显示的百分比是估算值，按 100/7≈14.3% 一档，只会出现在 100/86/71/57/43/29/14 这几个数上，每掉一档约 14%，不会 1% 慢慢掉；这是发射器上报的粒度，不是刷新慢。只在打开/唤回 App 时读取，不定时刷新、不用手动点；29%（第6档）/14%（第7档）且未充电时，前台弹框、后台发系统通知。'
})
// 低电量提醒：29%（6档，官方低电量警告）/14%（7档，即将关机）且未充电时提醒。
// App 在前台（窗口可见且聚焦）弹框；后台/未聚焦发系统通知。同一档位只提醒一次，
// 29%→14% 变差再提醒；回升到 43% 以上、开始充电或设备断开后重置。
const lowBatteryNotified = new Map()
let batteryBusy = false
const isLowBattery = x => !!x?.gauge && !x.charging && x.gauge >= 6
const appInForeground = () => document.visibilityState === 'visible' && document.hasFocus()
const lowBatteryBody = items => items.map(x => `发射器1电量 ${x.approx}%${x.gauge >= 7 ? '，即将关机' : ''}`).join('，') + '，请及时充电。'
async function sendLowBatteryNotification(items) {
  const title = 'DJI 麦克风电量低'
  const body = lowBatteryBody(items)
  try {
    if (api?.notify) { // 主进程 Electron Notification（可靠路径）
      const r = await api.notify(title, body)
      if (r && r.ok === false) throw new Error(r.error || '系统通知发送失败')
    } else if ('Notification' in window) { // 旧打包版无 notify 通道时的兜底
      let perm = Notification.permission
      if (perm === 'default') perm = await Notification.requestPermission()
      if (perm !== 'granted') throw new Error(`系统通知权限未授予（${perm}）`)
      await new Promise((resolve, reject) => {
        const n = new Notification(title, { body, tag: 'dji-low-battery' })
        n.onshow = resolve
        n.onerror = () => reject(new Error('系统通知被系统拒绝'))
        setTimeout(resolve, 1200)
      })
    } else throw new Error('当前环境不支持系统通知')
    batteryNotice.value = `已发送系统通知：${body}`
  } catch (e) {
    batteryNotice.value = `电量低，但系统通知发送失败：${e.message}。请确认系统设置→通知中允许 DJI麦克风检测，并使用含通知通道的最新打包版。`
  }
}
function checkLowBattery(b) {
  if (!b?.ok) return
  const units = (b.transmitters || []).filter(tx => tx.unit === 1 && tx.gauge)
    .map(tx => ({ key: 'tx-1', name: '发射器1', ...tx }))
  const present = new Set(units.map(u => u.key))
  for (const k of [...lowBatteryNotified.keys()]) if (!present.has(k)) lowBatteryNotified.delete(k)
  const newly = []
  for (const u of units) {
    if (!isLowBattery(u)) { lowBatteryNotified.delete(u.key); continue }
    const prev = lowBatteryNotified.get(u.key)
    if (prev == null || u.gauge > prev) newly.push(u)
    lowBatteryNotified.set(u.key, u.gauge)
  }
  if (!newly.length) return
  if (appInForeground()) { lowBatteryModal.value = lowBatteryBody(newly); batteryNotice.value = '' }
  else sendLowBatteryNotification(newly)
}
async function readBatteryNow(allowRequest, silent = false) {
  if (batteryBusy) return
  batteryBusy = true
  if (!silent) batteryReading.value = true
  try {
    const r = await readBattery({ allowRequest })
    if (r.ok) { battery.value = r; checkLowBattery(r) }
    else if (!silent) battery.value = r // 自动重读失败保留上次电量，不闪成错误
  } catch (e) {
    if (!silent) battery.value = { ok: false, message: `读取电量失败：${e.message}` }
  } finally { batteryBusy = false; batteryReading.value = false }
}
async function refreshDevices(show) {
  if (refreshingDevices.value) return
  refreshingDevices.value = true
  if (show) deviceRefreshNotice.value = '正在重新扫描 USB 接收器和音频输入…'
  try {
    if (!navigator.mediaDevices?.enumerateDevices) throw new Error('当前环境不支持设备枚举')
    const { inputs, dji } = await enumerateDJI()
    micName.value = dji ? dji.label : ''
    usbName.value = dji ? dji.label : ''
    deviceScanAt.value = Date.now()
    await queryPermission()
    if (show) await readBatteryNow(true) // 首次 USB 授权需用户手势，借刷新设备点击完成；之后打开 App 自动读
    if (show) {
      const t = new Date().toLocaleTimeString('zh-CN', { hour12: false })
      const unlabeled = inputs.length && inputs.every(d => !d.label)
      deviceRefreshNotice.value = dji
        ? `${t} 刷新完成：已枚举 USB 接收器；音频设备已枚举（${dji.label}，等待实际声音验证）`
        : unlabeled
          ? `${t} 刷新完成：发现 ${inputs.length} 个音频输入，但未获得麦克风权限，设备名称不可见，无法确认 DJI 接收器；点“开始录音”授权后会自动重新识别`
          : `${t} 刷新完成：未枚举到 DJI USB 接收器；macOS 未枚举到 DJI 音频输入（共 ${inputs.length} 个音频输入）`
    }
  } catch (e) {
    error.value = `刷新设备失败：${e.message}`
    if (show) deviceRefreshNotice.value = ''
  } finally { refreshingDevices.value = false }
}

// ---- 录音采集：WebAudio PCM（单声道混音）→ 线性插值重采样 → WAV 编码 ----
let stream, ctx, analyser, raf, timer, awaitTimer, workletNode, scriptNode, mp3Recorder, mp3Chunks = []
let pcmChunks = [], pcmLength = 0, inputRate = 48000, lastAbove = 0, waveHistory = []
const WORKLET = `
class Capture extends AudioWorkletProcessor {
  constructor(){ super(); this.buf=[]; this.len=0 }
  process(inputs){
    const chs = inputs[0]
    if (chs && chs.length && chs[0].length) {
      const n = chs[0].length, mono = new Float32Array(n)
      for (let i=0;i<n;i++){ let s=0; for (const c of chs) s+=c[i]; mono[i]=s/chs.length }
      this.buf.push(mono); this.len+=n
      if (this.len>=4096){
        const out=new Float32Array(this.len); let o=0
        for (const b of this.buf){ out.set(b,o); o+=b.length }
        this.port.postMessage(out,[out.buffer]); this.buf=[]; this.len=0
      }
    }
    return true
  }
}
registerProcessor('dji-capture', Capture)`

function resetLevels() {
  rmsDb.value = -90; peak.value = 0; peakHold.value = -90; soundDetected.value = false
  bands.value.forEach(b => b.db = -90); inputInfo.value = null; waveHistory = []; drawWave()
}
async function startDetection() {
  error.value = ''; recordingNotice.value = ''; modal.value = ''
  if (format.value === 'mp3' && !(window.MediaRecorder && MediaRecorder.isTypeSupported('audio/mpeg'))) {
    modal.value = '当前 Electron/Chromium 没有可用的 MP3 编码器，无法生成真正的 MP3 文件，已取消录音。请在“设置”页改选 WAV 后再录音。'
    return
  }
  stopPlayback()
  try {
    await refreshDevices(false)
    const constraints = deviceId => ({ audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      channelCount: { ideal: 2 } } })
    let { dji, inputs } = await enumerateDJI()
    stream = await navigator.mediaDevices.getUserMedia(constraints(dji?.deviceId))
    permissionState.value = 'granted'
    // 授权后标签才可见；若刚才没选到 DJI 设备，重新枚举并切换到 DJI 输入
    ;({ dji, inputs } = await enumerateDJI())
    const trackLabel = stream.getAudioTracks()[0]?.label || ''
    if (dji && !isDJI(trackLabel)) {
      stream.getTracks().forEach(t => t.stop())
      stream = await navigator.mediaDevices.getUserMedia(constraints(dji.deviceId))
    }
    if (!dji) {
      stream.getTracks().forEach(t => t.stop()); stream = null
      micName.value = ''; usbName.value = ''
      error.value = 'macOS 尚未识别 DJI 音频输入设备。'
      modal.value = '未找到 macOS 枚举的 DJI 音频输入，不能开始录音。请检查接收器连接后刷新设备。'
      return
    }
    micName.value = dji.label; usbName.value = dji.label
    const track = stream.getAudioTracks()[0], s = track.getSettings()
    ctx = new AudioContext()
    inputRate = ctx.sampleRate
    inputInfo.value = { sampleRate: s.sampleRate || ctx.sampleRate, channels: s.channelCount || 1 }
    const source = ctx.createMediaStreamSource(stream)
    if (!s.channelCount) inputInfo.value.channels = source.channelCount || 1
    analyser = ctx.createAnalyser(); analyser.fftSize = 2048
    source.connect(analyser)
    pcmChunks = []; pcmLength = 0
    const onPcm = data => { if (recording.value) { pcmChunks.push(data); pcmLength += data.length } }
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
      await ctx.audioWorklet.addModule(url)
      workletNode = new AudioWorkletNode(ctx, 'dji-capture')
      workletNode.port.onmessage = e => onPcm(e.data)
      source.connect(workletNode)
    } catch {
      scriptNode = ctx.createScriptProcessor(4096, inputInfo.value.channels, 1)
      scriptNode.onaudioprocess = e => {
        const n = e.inputBuffer.length, mono = new Float32Array(n)
        for (let c = 0; c < e.inputBuffer.numberOfChannels; c++) {
          const d = e.inputBuffer.getChannelData(c)
          for (let i = 0; i < n; i++) mono[i] += d[i] / e.inputBuffer.numberOfChannels
        }
        onPcm(mono)
      }
      source.connect(scriptNode); scriptNode.connect(ctx.destination)
    }
    running.value = true; awaiting.value = true; recording.value = false
    recSeconds.value = 0; peakHold.value = -90; lastAbove = 0; waveHistory = []
    recordingNotice.value = '等待麦克风输入实际声音；这 5 秒内不会创建录音文件。'
    awaitTimer = setTimeout(cancelIfNoAudio, 5000)
    const td = new Float32Array(analyser.fftSize), fd = new Float32Array(analyser.frequencyBinCount)
    const tick = () => {
      analyser.getFloatTimeDomainData(td); analyser.getFloatFrequencyData(fd)
      let sum = 0, pk = 0
      for (const v of td) { sum += v * v; pk = Math.max(pk, Math.abs(v)) }
      const rms = Math.sqrt(sum / td.length)
      rmsDb.value = rms > 0 ? Math.max(-90, 20 * Math.log10(rms)) : -90
      peak.value = pk
      const peakDb = pk > 0 ? 20 * Math.log10(pk) : -90
      if (peakDb > peakHold.value) peakHold.value = peakDb
      const hasSignal = rmsDb.value > -50 || peakDb > -36
      if (hasSignal) lastAbove = Date.now()
      soundDetected.value = Date.now() - lastAbove < 600
      if (awaiting.value && hasSignal) beginRecording()
      const hz = ctx.sampleRate / 2 / fd.length
      const bandDb = (lo, hi) => {
        let m = -90
        for (let i = Math.floor(lo / hz); i < Math.min(fd.length, Math.ceil(hi / hz)); i++)
          if (isFinite(fd[i])) m = Math.max(m, fd[i])
        return Math.max(-90, Math.min(0, m))
      }
      bands.value[0].db = bandDb(60, 250); bands.value[1].db = bandDb(315, 1800); bands.value[2].db = bandDb(2500, 7500)
      for (let k = 0; k < 12; k++) waveHistory.push(td[Math.floor(k * td.length / 12)])
      if (waveHistory.length > 720) waveHistory.splice(0, waveHistory.length - 720)
      drawWave()
      raf = requestAnimationFrame(tick)
    }
    tick()
  } catch (e) {
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
      permissionState.value = 'denied'
      error.value = '麦克风权限未授权。请在系统设置的隐私与安全性 → 麦克风中允许本应用。'
    } else error.value = `无法开始实际音频采集：${e.message}`
    cleanupCapture()
  }
}
function beginRecording() {
  awaiting.value = false; recording.value = true; recordingNotice.value = ''
  clearTimeout(awaitTimer); recSeconds.value = 0
  timer = setInterval(() => recSeconds.value++, 1000)
  if (format.value === 'mp3') {
    mp3Chunks = []
    mp3Recorder = new MediaRecorder(stream, { mimeType: 'audio/mpeg', audioBitsPerSecond: bitrate.value * 1000 })
    mp3Recorder.ondataavailable = e => mp3Chunks.push(e.data)
    mp3Recorder.start()
  }
}
function cancelIfNoAudio() {
  if (!awaiting.value) return
  cleanupCapture(); resetLevels()
  const msg = '5 秒内没有检测到实际声音，已取消录音，也没有生成音频文件。请确认发射器已开机、未静音并靠近麦克风说话后重试。'
  recordingNotice.value = ''; error.value = msg; modal.value = msg
}
function cleanupCapture() {
  cancelAnimationFrame(raf); clearInterval(timer); clearTimeout(awaitTimer)
  stream?.getTracks().forEach(t => t.stop()); stream = null
  workletNode?.disconnect(); scriptNode?.disconnect()
  ctx?.close().catch(() => {}); ctx = null
  running.value = false; awaiting.value = false; recording.value = false
}
async function stopDetection() {
  if (awaiting.value) {
    cleanupCapture(); resetLevels()
    recordingNotice.value = '已取消：尚未收到声音，没有生成录音文件。'
    return
  }
  if (!recording.value) { cleanupCapture(); resetLevels(); return }
  recordingNotice.value = '正在完成并保存录音文件…'
  const useMp3 = format.value === 'mp3' && mp3Recorder
  let blob
  if (useMp3) {
    blob = await new Promise(res => {
      mp3Recorder.onstop = () => res(new Blob(mp3Chunks, { type: 'audio/mpeg' }))
      mp3Recorder.stop()
    })
  }
  const chunks = pcmChunks, total = pcmLength, inRate = inputRate
  cleanupCapture(); resetLevels()
  if (!useMp3) blob = encodeWav(chunks, total, inRate)
  const d = new Date(), pad = (n, l = 2) => String(n).padStart(l, '0')
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}_${pad(d.getMilliseconds(), 3)}`
  const name = `${prefix.value || 'DJI'}_${stamp}.${useMp3 ? 'mp3' : 'wav'}`
  try {
    const r = await api.save(name, await blob.arrayBuffer())
    if (r?.error || !r?.saved) {
      modal.value = r?.error || '保存录音失败：主进程未返回保存结果'
      recordingNotice.value = `${modal.value}（录音数据未能写入磁盘，请检查磁盘空间和目录权限后重试）`
      return
    }
    applyState(r)
    const mode = prefix.value ? `自定义前缀「${prefix.value}」` : '默认命名'
    recordingNotice.value = `${mode}：${r.saved.name} 已录制并保存。\n路径：${r.saved.path}`
  } catch (e) {
    modal.value = `保存录音失败：${e?.message || e}`
    recordingNotice.value = modal.value
  }
}
function encodeWav(chunks, total, inRate) {
  const mono = new Float32Array(total); let o = 0
  for (const c of chunks) { mono.set(c, o); o += c.length }
  // 线性插值重采样到所选采样率（照原版）
  const outRate = sampleRate.value
  const outLen = Math.max(1, Math.round(total * outRate / inRate))
  const resampled = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const pos = i * inRate / outRate, j = Math.floor(pos), frac = pos - j
    const a = mono[Math.min(j, total - 1)] || 0, b = mono[Math.min(j + 1, total - 1)] || 0
    resampled[i] = a + (b - a) * frac
  }
  const ch = channels.value, bytesPerSample = bitDepth.value / 8
  const dataBytes = outLen * ch * bytesPerSample
  const buf = new ArrayBuffer(44 + dataBytes), v = new DataView(buf)
  const wstr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)) }
  wstr(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); wstr(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true)
  v.setUint32(24, outRate, true); v.setUint32(28, outRate * ch * bytesPerSample, true)
  v.setUint16(32, ch * bytesPerSample, true); v.setUint16(34, bitDepth.value, true)
  wstr(36, 'data'); v.setUint32(40, dataBytes, true)
  let off = 44
  for (let i = 0; i < outLen; i++) {
    const s = Math.max(-1, Math.min(1, resampled[i]))
    for (let c = 0; c < ch; c++) { // 双声道复制单声道信号到左右声道
      if (bitDepth.value === 16) { v.setInt16(off, s < 0 ? s * 32768 : s * 32767, true); off += 2 }
      else if (bitDepth.value === 24) {
        let n = Math.round(s < 0 ? s * 8388608 : s * 8388607)
        v.setUint8(off, n & 255); v.setUint8(off + 1, (n >> 8) & 255); v.setUint8(off + 2, (n >> 16) & 255); off += 3
      } else { v.setInt32(off, s < 0 ? s * 2147483648 : s * 2147483647, true); off += 4 }
    }
  }
  return new Blob([buf], { type: 'audio/wav' })
}
function drawWave() {
  const c = wave.value; if (!c) return
  const g = c.getContext('2d'), W = c.width, H = c.height
  g.clearRect(0, 0, W, H)
  for (const f of [0.25, 0.5, 0.75]) {
    g.strokeStyle = `rgba(31,41,61,${f === 0.5 ? 0.18 : 0.08})`; g.lineWidth = 1
    g.beginPath(); g.moveTo(0, H * f); g.lineTo(W, H * f); g.stroke()
  }
  if (waveHistory.length < 2) return
  const max = waveHistory.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  const scale = Math.max(0.025, Math.min(1, max * 1.15))
  g.strokeStyle = '#146e9e'; g.lineWidth = 1.7; g.lineJoin = 'round'; g.lineCap = 'round'
  g.beginPath()
  waveHistory.forEach((v, i) => {
    const x = i / (waveHistory.length - 1) * W, y = H * 0.5 - v / scale * H * 0.44
    i ? g.lineTo(x, y) : g.moveTo(x, y)
  })
  g.stroke()
}

// ---- 播放（进度/暂停继续/±10秒/倍速/外部文件；时长 NaN 显示 --:--） ----
function onDuration() { if (audio.value && isFinite(audio.value.duration)) duration.value = audio.value.duration }
function onTimeUpdate() { if (audio.value && isFinite(audio.value.currentTime)) cur.value = audio.value.currentTime }
function onEnded() { playing.value = false; if (isFinite(duration.value)) cur.value = duration.value }
function play(f) {
  current.value = f; cur.value = 0; duration.value = 0
  nextTick(() => {
    audio.value.src = f.url; audio.value.playbackRate = rate.value
    audio.value.play().then(() => playing.value = true).catch(e => { modal.value = `回放录音失败：${e.message}` })
  })
}
function stopPlayback() {
  if (audio.value) { audio.value.pause(); audio.value.removeAttribute('src') }
  playing.value = false; current.value = null; cur.value = 0; duration.value = 0
}
const isPlayingFile = f => current.value?.path === f.path && playing.value
function toggleFile(f) {
  if (current.value?.path === f.path) toggleCurrent()
  else play(f)
}
function toggleCurrent() {
  if (!current.value || !audio.value) return
  if (playing.value) { audio.value.pause(); playing.value = false }
  else audio.value.play().then(() => playing.value = true).catch(e => { modal.value = `继续播放失败：${e?.message || e}` })
}
function seek(e) { const t = Number(e.target.value); cur.value = t; if (audio.value) audio.value.currentTime = t }
function skip(s) {
  if (!audio.value) return
  const max = isFinite(audio.value.duration) ? audio.value.duration : Infinity
  audio.value.currentTime = Math.min(max, Math.max(0, audio.value.currentTime + s))
  cur.value = audio.value.currentTime
}
function applyRate() { if (audio.value) audio.value.playbackRate = rate.value }
async function chooseAudio() {
  try {
    const f = await api.chooseAudio()
    if (!f) return
    if (f.error) { modal.value = f.error; return }
    play(f)
  } catch (e) { modal.value = `选择音频文件失败：${e?.message || e}` }
}
async function revealFile(f) { try { await api.reveal(f.path) } catch (e) { modal.value = `打开文件位置失败：${e?.message || e}` } }
async function openWith(f) {
  try {
    const r = await api.openWith(f.path)
    if (r?.ok === false && !r.canceled) modal.value = r.error || '打开音频编辑应用失败'
  } catch (e) { modal.value = `打开音频编辑应用失败：${e?.message || e}` }
}

// ---- 存储 / 列表 ----
function applyState(r) {
  if (!r) return
  files.value = r.files; count.value = r.count; dir.value = r.dir
  storage.value = r.storage; storageUpdatedAt.value = r.storageUpdatedAt
  if (r.retentionDays) retention.value = r.retentionDays
  if (r.storageNotice) storageNotice.value = r.storageNotice
  listUpdatedAt.value = Date.now()
}
async function refreshList() {
  try { applyState(await api.refresh()) } catch (e) { modal.value = `刷新列表失败：${e?.message || e}` }
}
async function refreshStorage() {
  refreshingStorage.value = true
  storageNotice.value = '正在重新读取所列目录的占用空间…'
  try { applyState(await api.refresh()) }
  catch (e) { storageNotice.value = ''; modal.value = `重新读取存储占用失败：${e?.message || e}` }
  finally { refreshingStorage.value = false }
}
async function remove(f) {
  try {
    if (current.value?.path === f.path) stopPlayback()
    const r = await api.remove(f.path)
    applyState(r)
    if (r?.error) modal.value = r.error
  } catch (e) { modal.value = `删除录音失败：${e?.message || e}` }
}
async function openDir() {
  try {
    const err = await api.openDir()
    if (err) modal.value = err
    else settingsNotice.value = `已打开录音目录：${dir.value}`
  } catch (e) { modal.value = `打开录音目录失败：${e.message}` }
}
async function chooseDir() {
  if (choosingDir.value) return
  choosingDir.value = true
  try {
    const r = await api.chooseDir()
    if (!r) { settingsNotice.value = '已取消更改录音目录，仍使用当前目录。'; return }
    applyState(r)
    recordingNotice.value = '录音目录已更新；旧录音仍保留在原目录。'
    settingsNotice.value = `录音目录已更改为：${dir.value}；已有录音仍在原目录。`
  } catch (e) { modal.value = `更改录音目录失败：${e.message}` }
  finally { choosingDir.value = false }
}
function clearRecordings() {
  if (recording.value) { modal.value = '请先停止录音，再清理文件。'; return }
  if (!count.value) { modal.value = '当前录音目录没有可清理的 WAV 或 MP3 文件。'; return }
  confirmClear.value = true
}
async function doClear() {
  confirmClear.value = false
  let r
  try { r = await api.clearRecordings() } catch (e) { modal.value = `清空当前目录音频失败：${e.message}`; return }
  if (current.value && !current.value.external) stopPlayback()
  applyState(r)
  modal.value = r.failures?.length
    ? `清理当前目录音频：已移到废纸篓 ${r.moved} 个文件，失败 ${r.failures.length} 个：${r.failures[0]}`
    : `清理当前目录音频：已移到废纸篓 ${r.moved} 个文件。`
}
async function cleanup(showReport) {
  if (cleaning.value) return
  if (recording.value) { if (showReport) modal.value = '录音正在进行。请先停止录音，再清理超期文件。'; return }
  cleaning.value = true
  cleanupNotice.value = `正在检查超过 ${retention.value} 天的文件…`
  try {
    const r = await api.cleanupExpired(retention.value)
    applyState(r)
    const checked = r.checked ?? 0
    const msg = r.matching === 0 && !r.failures?.length
      ? `检查完成：共检查 ${checked} 个文件，没有找到超过 ${retention.value} 天的文件，无需清理。`
      : `超期清理：共检查 ${checked} 个文件，已移到废纸篓 ${r.moved} 个文件。` +
        (r.failures?.length ? `失败 ${r.failures.length} 个：${r.failures[0]}` : '')
    cleanupNotice.value = msg
    if (showReport) modal.value = msg
  } catch (e) {
    cleanupNotice.value = ''
    modal.value = `立即清理超期文件失败：${e.message}`
  } finally { cleaning.value = false }
}
function retentionChanged() { cleanup(false) }

onMounted(async () => {
  normalizeSettings()
  try { applyState(await api.list()) } catch (e) { modal.value = `读取录音列表失败：${e?.message || e}` }
  await refreshDevices(false)
  // 电量只在打开 App 时读一次已授权设备，不定时刷新、不用手动点。
  // requestDevice 需用户手势、打开时调用会被 Chromium 拒绝，故首次 USB 授权借“刷新设备”点击完成一次，之后打开自动读。
  // 从 Dock 唤回隐藏窗口时主进程发 dji:window-shown，再读一次；旧打包版无此通道时靠下次打开。
  await readBatteryNow(false)
  api?.onWindowShown?.(() => { readBatteryNow(false) })
  nextTick(drawWave)
})
onBeforeUnmount(() => { cleanupCapture(); stopPlayback() })
</script>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f293d;background:linear-gradient(135deg,#fafdff,#f0f2fa)}
.app{min-height:100vh}header{display:flex;align-items:center;gap:11px;padding:12px 26px 4px}
.logo{width:46px;height:46px;border-radius:12px;background:#000;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;flex:none}
.logo b{font-size:15px;font-weight:900;letter-spacing:-.5px;line-height:1.1}
h1{font-size:19px;margin:0}.titles p{margin:2px 0 0;color:#5e6b82;font-size:11px}.spacer{flex:1}
.sound-pill i{width:8px;height:8px;border-radius:50%;background:#9aa3b2;display:inline-block}.tabs{display:flex;align-items:center;gap:4px;padding:2px 26px 0;border-bottom:1px solid #dbe0f0}
.tabs button{border:0;background:transparent;padding:6px 16px;font-size:13px;color:#5e6b82;cursor:pointer;border-radius:10px 10px 0 0}
.tabs button.active{background:#fefeff;color:#146e9e;font-weight:700;box-shadow:0 -1px 4px rgba(30,40,80,.08)}
main{padding:8px 24px 14px}.page{max-width:960px;margin:0 auto;display:flex;flex-direction:column;gap:8px}
.card{background:#fefeff;border:1px solid #dbe0f0;border-radius:14px;padding:10px 14px}
.status-grid{display:flex;gap:8px}.status{flex:1;display:flex;flex-direction:column;gap:0;padding:6px 10px;border-radius:11px;min-height:0}
.status-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.status small{color:#5e6b82;font-size:10px;line-height:1.25}.status b{font-size:12.5px;line-height:1.3}.status p{margin:0;color:#5e6b82;font-size:9.5px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.disclosure{padding:16px;border-radius:15px}.disclosure summary{cursor:pointer;font-weight:600;font-size:14px;color:#146e9e}
.disclosure.amber-border summary{color:#ab660a}.cyan-border{border-color:rgba(20,110,158,.16)}.amber-border{border-color:rgba(171,102,10,.16)}
.params{margin-top:10px}.params>div{display:flex;gap:12px;padding:2px 0;font-family:ui-monospace,Menlo,monospace;font-size:11px}
.params span{color:#5e6b82;width:80px;flex:none}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.row.tight{gap:8px}
button{font-family:inherit;cursor:pointer}button:disabled{opacity:.45;cursor:default}
.big{width:172px;height:38px;border:0;border-radius:10px;color:#fff;font-size:13px;font-weight:600}
.big.green{background:#21854f}.big.red{background:#c73340}
.tab-refresh{height:auto;margin-left:10px;margin-bottom:6px;padding:7px 14px}.refresh{height:43px;border:0;border-radius:10px;background:#dee6f2;color:#146e9e;padding:0 12px;font-size:12px}
.small{border:1px solid #dbe0f0;background:#fff;border-radius:8px;padding:6px 12px;font-size:12px}
.cyan-btn{color:#146e9e}.green-btn{color:#21854f}.orange-btn{border:0;background:#c74f1c;color:#fff;border-radius:8px;padding:8px 14px}
.card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
h2{font-size:15px;margin:0}h3{font-size:15px;margin:0 0 10px}.card-head h3{margin:0}
.card-head p{color:#5e6b82;font-size:11px;margin:2px 0}
.sound-pill{display:flex;gap:6px;align-items:center;border-radius:999px;padding:5px 10px;font-size:12px;font-weight:600}
.wave{width:100%;height:78px;background:#e8f0fa;border-radius:10px;margin-top:7px}
.level-row{display:flex;gap:20px;margin-top:8px}.level-main{flex:1}.between{display:flex;justify-content:space-between;align-items:center}
.levelbar{height:8px;background:#dee6f2;border-radius:999px;overflow:hidden;margin:8px 0}
.levelbar>div{height:100%;background:linear-gradient(90deg,#21854f,#21854f,#ab660a,#c73340);transition:width .08s}
.peak{text-align:right;max-width:260px;font-size:11px}.mono{font-family:ui-monospace,Menlo,monospace}.small{font-size:11px}
.bands{display:flex;gap:20px;margin-top:12px}.band{flex:1;display:flex;flex-direction:column;gap:5px}.band b{font-size:12px;line-height:1.35}.band small{line-height:1.45}
.bandbar{height:6px;background:#dee6f2;border-radius:999px;overflow:hidden;margin:1px 0}
.bandbar>div{height:100%;transition:width .08s}
.muted{color:#5e6b82}.cyan-text{color:#146e9e}.red-text{color:#c73340}.amber-text{color:#ab660a}
.green-text{color:#21854f}.purple-text{color:#6b4fb0}
.player{margin:12px 0;display:flex;flex-direction:column;gap:8px}
.rec-row{display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid #dbe0f0}
.icon-btn{min-width:34px;height:30px;border:1px solid #dbe0f0;background:#fff;border-radius:8px}
.icon-btn.round{border-radius:50%;background:#dee6f2;border:0}
.rec-info{flex:1;min-width:0}.rec-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px;font-weight:500}
.menu-wrap{position:relative}.menu{position:absolute;left:0;top:34px;z-index:5;background:#fff;border:1px solid #dbe0f0;border-radius:10px;padding:14px;width:220px;box-shadow:0 8px 24px rgba(30,40,80,.14);display:flex;flex-direction:column;gap:10px}
.menu button{border:0;background:transparent;text-align:left;font-size:12px;padding:0;color:#146e9e}
.menu-name{font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.setting{display:flex;align-items:center;gap:12px;margin:10px 0}.setting span{width:120px;color:#5e6b82;font-size:11px;flex:none}
.setting select{max-width:360px;flex:1}
select,input:not([type=range]):not([type=checkbox]){border:1px solid #c9d2e4;border-radius:8px;padding:7px 10px;background:#fff;color:#1f293d}
.cleanup-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px;max-width:760px;margin:6px auto 0;align-items:stretch}.cleanup-grid>*{width:100%;min-height:38px}.cleanup-grid button,.cleanup-grid select{height:38px}.cleanup-label{display:flex;align-items:center;justify-content:center}.cleanup-notice{text-align:center;margin:12px 0 0}.storage-row{margin:10px 0}.storage-row p{word-break:break-all;margin:4px 0 0}hr{border:0;border-top:1px solid #dbe0f0;margin:6px 0}
.batt-strip{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:#fefeff;border:1px solid #dbe0f0;border-radius:11px;padding:4px 10px;font-size:13px;color:#1c2438}
.batt-icon{flex:none}.batt-chip{display:inline-flex;align-items:center;gap:6px;color:#1c2438;white-space:nowrap}
.batt-note{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px}
.modal-mask{position:fixed;inset:0;background:rgba(20,28,50,.35);display:flex;align-items:center;justify-content:center;z-index:10}
.modal{background:#fff;border-radius:16px;padding:26px 34px;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.18);max-width:520px}
</style>

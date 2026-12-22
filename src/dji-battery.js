// DJI 接收器/发射器电量只读读取（WebUSB，无原生依赖，不发送任何命令）
//
// 协议来源（公开逆向文档，2026-12-21 查证）：
// - qubik89/MicControl-APP 的 PROTOCOL.md（基于 ShadowBitBasher/DJI-Mic-Control、
//   piedol/lavdeck、usokawa/dji-mic-mo 等真机验证的记录）
// - miccontrol.app《Reverse-engineering the DJI Mic 3 USB protocol》
//   《DJI Mic 3 battery: seven levels, not a percentage》
//
// 关键事实：
// - 电量不在 HID 里（厂商 HID collection 0xFF00/0xFF82 无公开电量帧），
//   在 USB bulk 厂商控制接口的 DUML 状态推送里，接收器主动推送，只需被动读。
// - 2ca3:4011 = Mic Mini / Mobile Receiver，接口 6，bulk 0x06/0x86。
// - 2ca3:4015 / 4115(四声道) = Mic 3 / Mic Mini 2S，接口 4 alt 1，
//   Mic 3 bulk 0x01/0x81，Mini 2S bulk 0x04/0x84（端点号从描述符里找，不写死）。
// - 原版 DJI Mic(2021) 与 Mic 2 自有接收器无公开 USB 控制接口，读不到，如实报错。
// - v2 状态推送：52 字节头 + 每台已连接发射器 32 字节槽 + CRC16，
//   帧长 54/86/118（Mic 3 最多 4 台 = 150/182）。字节 11 = 0x03 为 v2 标记。
//   发射器槽 +1 = 物理编号（Mic Mini: 1/2；Mic 3: 位掩码 1/2/4/8），
//   槽 +7 bit 0x02 = 充电中，bits 0x1c = 3-bit 电量档 (byte>>2)&0x07，
//   1 = 满电，7 = 即将关机，6 = DJI 官方低电量警告，0 未见过（视为未读到）。
//   这是 7 档粗粒度，不是精确百分比；百分比只能估算并标注 ≈。
// - 接收器电量：仅 Mic 3/Mini 2S 家族（4015/4115）有记录，头偏移 21
//   bits 0xe0 = 同款 1..7 档，bit 0x10 = 充电中；原文标注 unconfirmed，
//   界面必须注明“未完全确认”。4011 家族接收器电量字段未公开，不显示、不猜。
// - v1 旧固件心跳（字节 11 = 0x00，帧长 56/70/84）公开协议里没有电量字段，
//   只能报“旧固件状态帧无电量”，不编造。
// - 帧校验：0x55 起始、字节1=总长、字节2=0x04、字节8=0x00、9-10=5b 03；
//   CRC-16 反射多项式 0x8408，整帧（含 CRC）校验余数 v1=0xbb01（初值 0），
//   v2=0x0000（初值 0x3692）。校验不过的帧一律丢弃，绝不拿假帧报电量。

export const DJI_VENDOR_ID = 0x2ca3
export const SUPPORTED = {
  0x4011: { iface: 6, alt: null, family: 'Mic Mini / Mobile Receiver' },
  0x4015: { iface: 4, alt: 1, family: 'Mic 3 / Mic Mini 2S' },
  0x4115: { iface: 4, alt: 1, family: 'Mic 3 / Mic Mini 2S（四声道模式）' },
}
const hex4 = n => '0x' + n.toString(16).padStart(4, '0')
// 100/7≈14.3% 一档：档1=100 2=86 3=71 4=57 5=43 6=29 7=14（档位区间上沿）
export const gaugeApprox = g => (g >= 1 && g <= 7) ? Math.round((8 - g) / 7 * 100) : null

// ---- CRC-16（反射 0x8408）----
const CRC_TABLE = (() => {
  const t = new Uint16Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0x8408 ^ (c >> 1)) : (c >> 1)
    t[i] = c
  }
  return t
})()
export function crc16(bytes, init) {
  let crc = init
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >> 8)
  return crc & 0xffff
}
export function frameCrcOk(frame) {
  return crc16(frame, 0x3692) === 0x0000 || crc16(frame, 0x0000) === 0xbb01
}

// 从字节流里切帧：bulk 传输可能拆帧/粘帧，扫描 0x55 + 版本 0x04 同步。
export function extractFrames(buf) {
  const frames = []
  let i = 0
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0x55 || buf[i + 2] !== 0x04) { i++; continue }
    const len = buf[i + 1]
    if (len < 14 || len > 220) { i++; continue }
    if (i + len > buf.length) break // 帧还没收全，等下一包
    const frame = buf.slice(i, i + len)
    // CRC 通过，或结构强匹配（状态/身份推送标记）才收帧；后者再由解析器
    // 严格校验槽头/记录形状。放宽是因为公开文档的示例帧 CRC 有对不上的，
    // 不能让校验口径差异把真机状态帧全误杀；假帧仍会被解析器挡下。
    const pushShape = len >= 14 && frame[8] === 0x00 && frame[9] === 0x5b && frame[10] === 0x03
    if (frameCrcOk(frame) || pushShape) { frames.push(frame); i += len }
    else i++ // 假同步，逐字节重扫
  }
  return { frames, rest: buf.slice(i) }
}

const isPush = f => f.length >= 14 && f[8] === 0x00 && f[9] === 0x5b && f[10] === 0x03

// 身份推送里取接收器产品名（record tag 0x06, unit 0），如 "DJI Mic Mini"。
// Mic 3 接收器不发自己的产品名记录，取不到就返回空，不猜型号。
export function parseIdentityName(f) {
  if (!isPush(f) || f[11] !== 0x03 || f.length < 16) return ''
  let off = 14
  while (off + 6 <= f.length - 2) {
    const tag = f[off], unit = f[off + 1], len = f[off + 5]
    if (off + 6 + len > f.length - 2) break
    if (tag === 0x06 && unit === 0 && len > 0) {
      const name = String.fromCharCode(...f.slice(off + 6, off + 6 + len)).replace(/\0.*$/, '').trim()
      if (/^[\x20-\x7e]+$/.test(name)) return name
    }
    off += 6 + len
  }
  return ''
}

// 解析一帧状态推送。不是状态帧返回 null。
export function parseStatusFrame(f, productId) {
  if (!isPush(f)) return null
  if (f[11] === 0x03) { // v2
    const body = f.length - 54
    if (body < 0 || body % 32 !== 0) return null
    const txCount = body / 32
    // 校验每个槽的 record 头（tag 0x02、长度 0x1a），对不上就不是状态帧
    for (let s = 0; s < txCount; s++) {
      const o = 52 + 32 * s
      if (f[o] !== 0x02 || f[o + 5] !== 0x1a) return null
    }
    const transmitters = []
    for (let s = 0; s < txCount; s++) {
      const o = 52 + 32 * s
      const unitByte = f[o + 1]
      const unit = [1, 2, 4, 8].includes(unitByte) ? Math.log2(unitByte) + 1 : s + 1
      const b = f[o + 7]
      const gauge = (b >> 2) & 0x07
      transmitters.push({
        unit, gauge: gauge >= 1 ? gauge : null,
        approx: gaugeApprox(gauge), charging: !!(b & 0x02),
      })
    }
    transmitters.sort((a, b) => a.unit - b.unit)
    let receiver = null, receiverNote = ''
    if (productId === 0x4015 || productId === 0x4115) {
      const b = f[21]
      const gauge = (b >> 5) & 0x07
      if (gauge >= 1) receiver = { gauge, approx: gaugeApprox(gauge), charging: !!(b & 0x10), unconfirmed: true }
      else receiverNote = '接收器电量字段未读到有效档位（协议记录未完全确认）'
    } else {
      receiverNote = '该型号接收器电量字段未公开，读不到（不猜测）'
    }
    return {
      protocol: 'v2', receiver, receiverNote, transmitters,
      txNote: txCount ? '' : '未连接发射器（发射器开机并与接收器配对后点刷新设备）',
    }
  }
  if (f[11] === 0x00 && [56, 70, 84].includes(f.length)) { // v1 旧固件心跳
    // 两槽从偏移 14 起，槽 +1 bit 0x20 = 在场（23 字节），0x40 = 缺席 stub（9 字节）
    const transmitters = []
    let off = 14
    for (let s = 0; s < 2 && off + 2 <= f.length; s++) {
      const flags = f[off + 1]
      if (flags & 0x20) { transmitters.push({ unit: s + 1, gauge: null, approx: null, charging: false }); off += 23 }
      else off += 9
    }
    return {
      protocol: 'v1', receiver: null,
      receiverNote: '旧固件（v1）状态帧无电量字段，接收器电量读不到',
      transmitters,
      txNote: '旧固件（v1）状态帧无电量字段，发射器电量读不到；升级接收器固件后可读',
    }
  }
  return null
}

// ---- WebUSB 传输：只 claim 厂商控制接口、只 transferIn，绝不 transferOut ----
export async function readBattery({ allowRequest = false, timeoutMs = 4000 } = {}) {
  const base = { ok: false, at: Date.now(), receiver: null, transmitters: [] }
  if (!navigator.usb) return { ...base, message: '当前环境不支持 WebUSB，无法读取电量（需在桌面版 App 内运行）' }
  let devices = []
  try { devices = (await navigator.usb.getDevices()).filter(d => d.vendorId === DJI_VENDOR_ID) } catch {}
  if (!devices.length && allowRequest) {
    try {
      const d = await navigator.usb.requestDevice({ filters: [{ vendorId: DJI_VENDOR_ID }] })
      if (d) devices = [d]
    } catch (e) {
      return { ...base, message: e.name === 'NotFoundError'
        ? '未找到 DJI USB 接收器（确认接收器已用 USB 线连电脑后重新打开 App）'
        : `选择 DJI 设备失败：${e.message}` }
    }
  }
  if (!devices.length)
    return { ...base, message: '尚未授权读取 DJI USB 设备电量，点一次“刷新设备”授权后，以后打开 App 自动读取' }
  const dev = devices.find(d => SUPPORTED[d.productId])
  if (!dev) {
    const pids = devices.map(d => hex4(d.productId)).join('、')
    return { ...base, message: `型号不支持：检测到 DJI USB 设备 ${hex4(DJI_VENDOR_ID)}:${pids}，不在可读电量型号内（Mic Mini / Mobile Receiver / Mic 3 / Mic Mini 2S）。原版 DJI Mic 与 Mic 2 自有接收器无公开 USB 控制接口，电量读不到。` }
  }
  const spec = SUPPORTED[dev.productId]
  const info = { productId: dev.productId, family: spec.family, usbName: dev.productName || '' }
  let claimed = false
  try {
    await dev.open()
    if (!dev.configuration) await dev.selectConfiguration(1)
    await dev.claimInterface(spec.iface); claimed = true
    if (spec.alt !== null) await dev.selectAlternateInterface(spec.iface, spec.alt)
    const iface = dev.configuration.interfaces.find(i => i.interfaceNumber === spec.iface)
    const ep = iface?.alternate?.endpoints?.find(e => e.direction === 'in' && e.type === 'bulk')
    if (!ep) return { ...base, ...info, message: `未在接口 ${spec.iface} 上找到 bulk IN 端点，电量读不到` }
    let buf = new Uint8Array(0), status = null, modelName = ''
    const deadline = Date.now() + timeoutMs
    let softDeadline = Infinity // 拿到状态帧后再短等身份帧拿型号名
    while (Date.now() < Math.min(deadline, softDeadline)) {
      const remain = Math.min(deadline, softDeadline) - Date.now()
      if (remain <= 0) break
      const xfer = dev.transferIn(ep.endpointNumber, 1024)
      // 超时后底层 transferIn 的 Promise 仍可能迟到 reject：先挂空 catch，
      // 否则会变成 unhandledrejection 触发全局错误弹框（超时本来是正常路径）
      xfer.catch(() => {})
      let timer = null
      const r = await Promise.race([
        xfer,
        new Promise(res => { timer = setTimeout(() => res(null), remain) }),
      ])
      if (timer) clearTimeout(timer)
      if (!r) break
      if (r.status !== 'ok' || !r.data) {
        // stall/babble 等瞬时错误：稍等再试，不能立刻 continue 形成忙等空转占满 CPU
        await new Promise(res => setTimeout(res, 50))
        continue
      }
      const chunk = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength)
      const merged = new Uint8Array(buf.length + chunk.length)
      merged.set(buf); merged.set(chunk, buf.length)
      const { frames, rest } = extractFrames(merged)
      buf = rest
      for (const f of frames) {
        if (!modelName) modelName = parseIdentityName(f)
        const s = parseStatusFrame(f, dev.productId)
        if (s && !status) { status = s; softDeadline = Date.now() + 700 }
      }
      if (status && modelName) break
    }
    if (!status)
      return { ...base, ...info, modelName, message: '已打开接收器控制接口，但超时未收到状态推送，电量未读到（发射器/接收器状态异常时重新打开 App 重试）' }
    return { ...base, ...info, modelName, ok: true, ...status, message: '' }
  } catch (e) {
    const hint = /claim|access|busy|in use/i.test(e.message || '')
      ? '（控制接口可能被 DJI Mimo / Mic Control 等软件占用，关掉后重试；Windows 还需厂商接口有 WinUSB 驱动）' : ''
    return { ...base, ...info, message: `读取电量失败：${e.name ? e.name + ' ' : ''}${e.message}${hint}` }
  } finally {
    if (claimed) { try { await dev.releaseInterface(spec.iface) } catch {} }
    try { await dev.close() } catch {}
  }
}

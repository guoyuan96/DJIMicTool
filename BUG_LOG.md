# BUG_LOG
- 2026-12-20 Electron+Vue3 跨平台重做，界面与 QQ 版统一清新绿圆角。
- 存储大小原子性：保存/删除在主进程同一操作内增减字节数并返回，不等手动刷新；刷新仅兜底全扫。
- 外部音频只播放不入目录，避免污染存储统计。
- 麦克风权限被拒时弹框说明原因，不静默失败。
- 一比一复刻原 Swift 版：浅蓝灰渐变底/白卡片/深蓝 DJI logo，三页签 测试/音频/设置，状态三卡、USB信息、开始录音、波形/电平/三频段、格式、指南、最近录音播放、自动清理/录音设置/存储路径。去掉统一绿色配色。

## 2026-12-20 对照原 Swift 版逐项修复
对照 `ContentView.swift`（1167 行）、`DetectionModel.swift`（904 行）、`STORAGE_AND_AUDIO.md`，布局/文案/状态/颜色/顺序一比一照抄，删除自创句（如“已刷新：发现 N 个音频输入”“已发现输入”）。

- 图标（未解决，缺原图）：全 `~/workspace` 查找（排除 node_modules/dist）无任何 `.icns`；只有生成的 `your_files/dji-icon.png` 与 `build/icon.png`（蓝底白麦克风，非原图标）；`scripts/generate-icon.swift` 也不在 VM（`dji-push/scripts/` 只有 build-app.sh）。原图标由 Mac 原工程 `scripts/generate-icon.swift` 在打包时生成 `DJIMicCheck.icns`。需从 Mac 原工程 `~/Documents/ChatGPT/DJI麦克风检测/` 拷贝 `DJIMicCheck.icns`，导出 512×512 PNG 覆盖 `build/icon.png`（package.json 图标配置已指向 build/icon.png 并写 `_iconNote` 占位说明）。未假装已换原图标。
- 状态文案照原版：USB 接收器 `USB 已枚举`/`未枚举`；macOS DJI 音频输入未开始 `待检测`（无设备 `未枚举`）、等待 `等待实际声音`、有声音 `收到实际声音`、录音中无声音 `当前无声音`；麦克风权限 `待检测`（原版“待请求”，按用户反馈）/`已授权`/`未授权`；波形胶囊 `待检测`/`等待实际声音`/`收到实际声音`/`等待声音`。刷新提示照原版公式“刷新完成：已枚举 USB 接收器；音频设备已枚举（名称，等待实际声音验证）”。开始录音强制选 DJI 输入（标签含 DJI/Wireless Mic），无 DJI 时照原版弹窗拦截，不再录默认麦克风。
- 播放：播放/暂停按钮保留（列表行 ▶/❚❚ + 播放器内“▶ 播放/❚❚ 暂停”，外部文件也有）；时长 NaN/Infinity 显示 `--:--`，loadedmetadata/durationchange 更新总时长；进度拖动、暂停继续、后退/前进10秒、倍速 1/1.2/1.25/1.5/1.75/2x、选择外部 MP3/WAV（不复制不计占用）保留，位置照原版（列表上方）。
- 录音格式真编码：弃用 MediaRecorder 的 webm/opus 冒充。WebAudio AudioWorklet 采集 PCM（各声道平均混单声道），线性插值重采样到所选采样率，编码真 WAV（16/24/32-bit PCM、单/双声道复制），扩展名/命名 `DJI_yyyyMMdd_HHmmss_SSS.wav` 与设置一致。采样率照原版：WAV 8/11.025/16/22.05/32/44.1/48/96 kHz，MP3 8/11.025/12/16/22.05/24/32/44.1/48 kHz，标签照原版 `48.0 kHz` 格式；MP3 比特率按采样率给 MPEG Layer III 支持表，VBR/联合立体声/编码质量 0–9 照原版补齐。
- MP3 限制（说明）：Electron/Chromium 无 MP3 编码器、项目无 lame 类依赖，无法真编码 MP3。选 MP3 点开始录音时弹窗说明并取消，不生成假 MP3；若运行时 `MediaRecorder.isTypeSupported('audio/mpeg')` 为真则走该编码。需真 MP3 须引入 lamejs 等编码库（未做）。
- 存储照原版目录：录音目录 / 异常录音恢复副本 / 以前使用的录音目录 / 应用缓存（`~/Library/Caches/com.local.djimiccheck/` 对应路径）/ 应用图片 / App 图标（应用资源），逐行显示路径与递归占用、更新于时间。保存/删除在主进程同一操作内原子增减录音目录占用并返回增减提示，不全扫；手动“刷新大小”才全扫并报告无变化/合计增减。删除/清理走废纸篓（可恢复）。补齐更改录音目录…/打开录音目录/清空当前目录音频…（确认弹窗照原版）/立即清理超期文件（管理目录超期音频+图片+缓存，保留 1–30 天）。
- 波形照原版：网格线、720 点历史、自适应缩放、青色 1.7 线；当前音量 dBFS、峰值保持（峰值 dB）、峰值、电平建议原句、三频段（低 60–250 Hz/中 315 Hz–1.8 kHz/高 2.5–7.5 kHz，标题不染色、条染色）。有声判定 RMS > -50 dBFS 或峰值 > -36 dBFS，5 秒无声照原版取消弹窗；等待中取消、保存完成提示（默认命名/自定义前缀+路径）照原版。
- 已知与原版差异：USB 详情 Electron 只能拿到设备标签，无厂商/硬件 ID/速率行；异常录音恢复检查点未实现（目录行保留，恢复卡片/恢复策略文案未照抄以免虚假承诺）；输入样本布局如实写“非交错 Planar”（WebAudio），原版 AVFoundation 为交错。
- 验证：`npx vite build` 通过；`node --check main.js preload.js` 通过。未打包，未改其他 App。

## 2026-12-20 用户逐项反馈修复（删文案/设置真功能/独立目录/刷新真反应）
- 删音频页空状态提示文本框（“还没有录音。到测试页…”整段删除，空列表不显示任何提示框）。
- 删右上角状态胶囊（待检测/实时监听等），含其 CSS；波形卡右边的收音状态胶囊保留。
- 存储目录串原版根因：productName 与原 Swift 版同名，`app.getPath('userData')` 落进 `~/Library/Application Support/DJI麦克风检测/`，与原版共用录音/异常恢复/图片目录，缓存也用了原版 `com.local.djimiccheck`。改为跨平台版自己的目录：`~/Library/Application Support/DJI麦克风检测-跨平台版/{录音,异常录音恢复,图片}`，缓存 `~/Library/Caches/com.guoyuan.dji-mic-check`；设置文件也随之独立，旧设置若指向原 Swift 目录会被重置并剔除托管列表。首次打开录音列表为空属正常（新目录），原版录音仍在原目录未动。
- “占用无变化”改为“数据无变化”（保存/删除原子增减提示与重新扫描提示两处）。
- 立即清理超期文件真功能+必有反应：按钮忙碌态“清理中…”、先显示正在检查、完成弹窗报“共检查 N 个文件/已移到废纸篓 M 个/无超期文件”、异常弹窗报原因不再静默。主进程 cleanup 返回新增 `checked` 检查总数。清理范围不变：当前及曾用录音目录超期音频+应用图片+应用缓存，移废纸篓可恢复。
- 更改录音目录/打开录音目录/清空当前目录音频：全部加忙碌态与结果提示（更改成功报新路径、取消也提示、打开成功提示、清空失败弹窗），异常不再静默。此前桌面同步只写了 App.vue/main.js 未同步 preload.js 时，`api.cleanupExpired/chooseDir` 不存在会点击无反应——同步桌面源码时必须连 preload.js 一起写。
- 刷新设备真反应：按钮“刷新中…”禁用态、状态行先显示正在扫描、完成带秒级时间戳报结果（已枚举/未枚举/共 N 个音频输入）；未授权时设备标签为空，明确提示“发现 N 个音频输入但未获得麦克风权限，名称不可见”，不再假装未枚举。异常显示失败原因。
- 录音参数照原 Swift 核对无误，不止四个：文件名前缀（可选≤32字符）+文件格式 WAV/MP3；WAV：采样率 8/11.025/16/22.05/32/44.1/48/96 kHz（可选，不是只能 96，默认 48）、声道单/双、PCM 位深 16/24/32；MP3：采样率 8–48 kHz、声道、比特率（按采样率支持表）、VBR 开关、双声道联合立体声、编码质量 0–9。WAV 模式下显示的就是格式/采样率/声道/位深四项，与原版一致；切 MP3 才出现其余参数。
- 验证：`node --check main.js preload.js` 通过；假 electron 驱动真 main.js IPC 实测通过（独立目录断言、超期清理 checked=2/matching=1/moved=1 且未超期文件保留、更改目录/取消、打开目录、清空、刷新提示“数据无变化”）；`npx vite build` 通过。未打包，需同步桌面源码（App.vue+main.js+preload.js）后重新打包实测。

## 2026-12-20 自动清理布局与存储路径标注
- 自动清理六个控件改为一行三个、两行居中网格，间距 15px，不再挤在左侧。
- 存储路径标题标注（跨平台版），页面说明明确使用 DJI麦克风检测-跨平台版 / com.guoyuan.dji-mic-check 自己的目录，不使用原 Swift 版目录。

## 2026-12-21 界面热更新（照 proxy-app）
- main.js 新增 extDist 热更新：启动优先加载 `~/Desktop/dji-mic-check/renderer-dist/index.html`（mtime 不旧于打包内才用），fs.watch+2 秒轮询 mtime/size，变化等 600ms 自动 loadFile；环境变量 `DJIMIC_RENDERER` 可覆盖路径。界面改动同步 renderer-dist 到桌面源码即自动刷新，不用打包；main.js/preload.js 改动仍需打包。
- 验证：node --check 通过；假 electron 驱动真 main.js，外部 index.html 变更后自动二次 loadFile；vite build 通过（index.html 366B、js 105329B、css 5977B，hash 与桌面既有产物一致）。桌面源码 main.js/README/BUG_LOG/renderer-dist 已同步并回读核对。未验证：打包后真机运行中热刷新（需重新打包一次让热更新代码进包，之后界面改动免打包）。

## 2026-12-21 接收器/发射器电量读取（只读）
- 根因/原理：macOS 音频接口不给电量；电量也不在厂商 HID（0xFF00/0xFF82 无公开电量帧）里，而在 USB bulk 厂商控制接口的 DUML 状态推送里，接收器主动推送，只需被动读、零命令发送。协议来源：qubik89/MicControl-APP 的 PROTOCOL.md（源自 ShadowBitBasher/DJI-Mic-Control、piedol/lavdeck、usokawa/dji-mic-mo 真机记录）与 miccontrol.app 两篇（Mic 3 协议逆向、电量七档）。
- 帧格式：2ca3:4011（Mic Mini/Mobile Receiver）接口 6 bulk 0x06/0x86；2ca3:4015/4115（Mic 3/Mic Mini 2S）接口 4 alt 1，端点号从描述符找（Mic 3 0x01/0x81、Mini 2S 0x04/0x84）。v2 状态帧 52 字节头+每台发射器 32 字节槽+CRC16，槽 +7 bit0x02=充电、bits0x1c 为 3-bit 电量档 (byte>>2)&7（1 满、6 低电量警告、7 即将关机、0 未见视为未读到）；百分比按 (7-档)/6 估算并标 ≈，不冒充精确值。接收器电量仅 4015/4115 有记录（头偏移 21 bits0xe0 档+bit0x10 充电，原文 unconfirmed，界面注明未完全确认）；4011 接收器字段未公开不显示。v1 旧固件心跳无电量字段，如实提示升级固件。原版 Mic/Mic 2 自有接收器无公开控制接口，报型号不支持并附 PID。
- 实现：不用 node-hid/原生依赖（避开打包坑），用 Electron 内置 WebUSB（渲染进程 claim 厂商接口、只 transferIn；主进程 select-usb-device/setDevicePermissionHandler 仅放行 vendor 0x2ca3）。新增 src/dji-battery.js（切帧/CRC-16 余数校验/身份帧型号名/状态解析/传输），App.vue 测试页加电量卡（低电量 5 档橙、6-7 档红），刷新设备时一起读（手动刷新才允许设备授权选择，自动刷新只用已授权设备）。同步桌面源码须连 src/dji-battery.js 一起写。
- 注意：公开文档示例 ACK 帧 CRC 对不上任一余数，故收帧条件放宽为“CRC 通过或推送结构强匹配”，解析器再严格校验槽头，假帧不报电量。控制接口被 DJI Mimo/Mic Control 占用或 Windows 无 WinUSB 驱动时 claim 失败，界面报原因。
- 验证：node 驱动真 dji-battery.js 解析通过（博客真帧 CRC、构造的 118B v2 双发射器帧 4015/4011 两种解析、拆帧/粘帧重组、身份帧型号名、v1 心跳、档位 0 未读到、ACK 非状态帧）；vite build 与 node --check 见本次交付记录。未验证：用户真机型号未确认，WebUSB 在其 Mac 上 claim 接口/收到推送/电量数值均未实测，需打包后插接收器点刷新设备确认；若报超时/失败，把电量卡原文发回再定位。

## 2026-12-21 点 X 不退出
- macOS 点窗口 X 只关窗口、不退出 App，点 Dock 图标经 activate 重开/唤回窗口；真正退出走 Cmd+Q 或 Dock 右键退出。主进程改动，需重新打包一次后生效，界面热更新机制不变。

## 2026-12-21 低电量系统通知（低于 20%）
- 判定：电量是 7 档粗粒度，百分比为估算，低于 20% 对应 6/7 档（约 17%）与 7/7 档（即将关机，approx 为 null 须单独判 gauge>=7，不能只比 approx<20 漏掉即将关机）。充电中不通知；同一设备同一档位只通知一次（Map 去重），6→7 再通知，回升/充电/断开重置，多台合并一条。
- 轮询：此前电量只在刷新设备/启动时读，录音中掉到低电量不会知道。改为读成功后每 60 秒静默重读（只用已授权设备、不弹选择框、不闪“读取中”），自动重读失败保留上次读数不覆盖成错误；手动读取/刷新行为不变。WebUSB 仍只 claim 厂商接口被动读、零命令。
- 通知通道：渲染层 Web Notification 在旧主进程下不可靠——已用 Electron 实测，`setPermissionCheckHandler` 未放行 notifications 时 `Notification.permission` 为 denied，`requestPermission()` 虽回 granted，构造通知仍触发 error 事件不显示。故主进程新增 `dji:notify` IPC 用 Electron Notification 发系统通知（点通知 activate 唤回窗口，failed 事件记日志），权限检查放行 notifications，preload 暴露 `api.notify`；渲染层保留 Web Notification 兜底并把失败原因显示在电量卡。
- 热更新边界：App.vue 判定/轮询/文案构建 renderer-dist 同步桌面源码即可热刷新；main.js/preload.js 通知通道是主进程改动，运行中的旧打包版没有该通道，需重新打包一次后系统通知才真正发出，之后界面改动继续热更新。

## 2026-12-21 删除 USB 接收器信息行
- 用户要求删除测试页「USB 接收器信息」这行 div。删除 App.vue 中 details.disclosure 折叠卡整块及注释里的对应项；usbName/deviceScanAt 逻辑保留（状态卡与刷新提示仍用 usbName）。纯界面改动，vite build 后同步 renderer-dist（assets 先、index.html 最后）到 ~/Desktop/dji-mic-check/ 热更新，不用打包。

## 2026-12-21 刷新设备移菜单栏、电量改 5 分钟定时
- 用户要求：刷新设备移到菜单栏设置旁边；电量显示当前最新即可、不需实时，5 分钟定时跑一次。
- 改动：App.vue 删除测试页操作行刷新按钮，菜单栏 nav 在设置 tab 后加同功能按钮（tab-refresh 样式对齐菜单栏，禁用/刷新中状态保留）；batteryPollTimer 由 60000 改 5*60*1000，且不再要求此前读成功才轮询——静默重读 allowRequest=false，未授权时 getDevices 为空直接返回不弹窗，授权后/插上接收器后下一个 5 分钟周期能自动读到最新；自动失败保留上次电量。文案同步改“每 5 分钟”。
- 验证：vite build 通过，产物含 5 分钟定时与菜单栏刷新按钮。纯界面改动，同步 renderer-dist（assets 先、index.html 最后）+ src/App.vue/README/BUG_LOG 到桌面源码热更新，不用打包。未验证：真机菜单栏位置外观与 5 分钟后自动更新（需等一个周期或手动刷新确认最新）。

- 2026-12-21 构建目录防递归膨胀（全 App 统一）：vite（界面构建，类似 webpack 的打包器）输出只用 `renderer-dist/`，electron-builder（把 Electron 打成 .app/.dmg）输出只用 `release/`，`build.files` 只收 `renderer-dist/**` 并明确排除 `!dist/**`、`!release/**`。原理：两者若同用 `dist/` 且 files 含 `dist/**`，builder 生成 `dist/mac-arm64/*.app` 的同时会把这个半成品 .app 当普通文件塞进 app.asar，下一轮再把上一轮的塞进去，体积滚雪球（摄像头实测 asar 268MB），还会损坏 preload/main。打包命令相应改为 `cp -R release/mac*/*.app ~/Desktop/`。旧 `dist/` 只是历史打包产物，不再使用，可移废纸篓。

## 2026-12-21 热更新失效：刷新设备/电量不是最新
- 根源：①运行中的已打包 App 是旧主进程，凌晨的热更新/WebUSB 授权（select-usb-device 只放行 0x2ca3）/低电量通知通道都没进包，桌面源码再新也进不去；②main.js 原按 mtime 比较桌面 renderer-dist 与包内界面，打包后包内副本 mtime 更新，桌面界面被判旧、热更新失效（与摄像头 App 同一 bug）。
- 核对证据：桌面 ~/Desktop/dji-mic-check 与 VM 字节一致——src/App.vue 55760B、src/dji-battery.js 11538B、renderer-dist/assets/index-FAxaDiNs.js 114672B，产物含「刷新设备」「读取电量」「每 5 分钟自动重读」。凌晨功能没丢。
- 修复：桌面 renderer-dist 存在就优先加载、不存在才退回包内；判变改 index.html 内容 sha1 哈希，同步 touch 不整页重载。node --check main.js/preload.js 通过，vite build 通过。
- 打包：主进程改动，先 Cmd+Q 完全退出旧 App（点 X 不退出，open 只唤回旧进程），不删桌面 App，cd ~/Desktop/dji-mic-check && npm install && npm run pack && cp -R release/mac*/*.app ~/Desktop/ && open ~/Desktop/DJI麦克风检测.app。这次之后改界面热更新自动刷新，只有主进程改动才打包。
- 未验证：真机打包后菜单栏刷新设备位置、电量读取最新值、5 分钟自动重读、低电量通知。

## 2026-12-21 版本号/检查更新/DMG
- 此前有版本号但界面不显示、无检查更新、DMG 产物名不带版本且无发布配置。现界面显示 v1.0.0，手动检查更新查 `guoyuan96/DJIMicCheck` Releases（私有/无 Release 时 404 如实提示），DMG 配置补齐。单测补版本号比对与 404/新版/最新版判定（假 fetch）。
- 2026-12-21 改名 DJIMicTool：文件夹/仓库/热更新路径/检查更新同步改名，旧名仅保留在本日志历史条目与原 Swift 工程图标文件名中；appId/缓存目录不改。主进程路径改动需打包一次。

## 2026-12-21 DJI生成App没图标
- 现象：打包生成的桌面 App 图标不显示。
- 排查：桌面源码 build/icon.png 在（1024x1024，52876B），打包产物 Contents/Resources/icon.icns 在（141365B，含 ic11/ic12/ic07/ic08/ic13/ic09/ic14/ic10 全尺寸），Info.plist CFBundleIconFile=icon.icns。图标文件与配置本身完整，显示异常为 macOS IconServices/Finder 图标缓存未刷新（cp -R 覆盖同 bundleId/同版本旧 App 时常见）。
- 修复：源码新增 build/icon.icns（由 icon.png 生成多尺寸），package.json build.mac.icon 改指 build/icon.icns 并加入 files，删除过时 _iconNote；新增单测校验 icns 存在/魔数/大小与 mac.icon 配置。重新打包后若仍显示旧图标，执行 touch App + lsregister 刷新或改版本号。

## 2026-12-21 图标复核 + 启动自检 + 全局错误弹框
- 图标复核（补充上条）：VM 与桌面 `build/icon.png` 字节一致（52876B，md5 21cb316626fe64db225c43f6d07a2f1d，1024x1024 黑底 DJI 图）；桌面 `~/Desktop/DJI麦克风检测.app` 与 `release/mac-arm64/` 产物内 `Contents/Resources/icon.icns` 均在（141365B），解析 ic10 为 1024 PNG 且与源 icon.png 字节一致，Info.plist `CFBundleIconFile=icon.icns`。即 electron-builder 配置（files 含 build/icon、mac.icon 路径、中文 productName）无问题、icns 生成成功；「没图标」根源是 cp -R 覆盖同 bundleId/同版本旧 App 后 macOS Finder/Dock 图标缓存未刷新，不是缺文件。已按上条新增 build/icon.icns 并改 mac.icon 指向它，本次另补 linux.icon、BrowserWindow icon（win/linux/开发运行窗口图标）、删除 README 过时「蓝底占位图」说明。打包后仍不显示时：先 Cmd+Q，`touch ~/Desktop/DJI麦克风检测.app`，必要时 `/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f ~/Desktop/DJI麦克风检测.app && killall Finder Dock`。
- 启动自检：新增 `scripts/render-check.cjs` + `npm run test:render`（跨平台启动器，Linux 无 DISPLAY 自动 xvfb-run，show:false/backgroundThrottling:false 加载 renderer-dist，stub window.api，断言关键文字/非空白/无全局错误弹框，失败 exit 非 0）。VM 实跑 PASS（DOM 含 DJI 无线麦克风检测/USB 接收器/电量/刷新设备/开始录音）；npm test 10/10 过，npm run build 过。
- 全局错误弹框：此前无日志机制（只有 console.error）。`src/main.js` 加 try/catch mount + error/unhandledrejection + Vue errorHandler，未捕获异常弹 DOM 全局框并写 log；新增主进程 `dji:client-error` IPC + preload `api.clientError`，追加写支持目录 client-error.log；业务错误只写 log 不弹全局框。负向验证：无 api 时 overlay 正确弹出「程序出错」。主进程/preload 改动需打包一次；界面热更新同步 renderer-dist 即可先行（旧包日志降级 console）。

## 2026-12-21 电量大卡片挤掉输入波形
- 现象：电量大 DIV 卡片占高，点开始录音后看不到下方输入波形。
- 修复：改为紧凑小行（电池图标+小电量条+百分比+读取时间+按钮），详细说明移悬停 title；单测新增 battery compact strip 回归（11/11），渲染测试 PASS。真机热更新后波形同屏待用户确认。

## 2026-12-21 电量显示与布局（用户反馈）
- 现象：电量绿条+1/7 档看不懂、接收器不可读占位、百分比长时间不动后一次掉二三十；USB 卡与标题过大，输入波形低/中/高频看不完整；左上角蓝图标与 App 黑图标不一致。
- 根源：协议电量是 3-bit 7 档（1=满、7=即将关机），无精确百分比字段，估算值每档约 17% 跳变，非刷新慢；原 5 分钟静默刷新更显迟钝。
- 修复：只显示发射器1图标+百分比（颜色分段、充电闪电保留），30 秒静默刷新，悬停说明写清 7 档跳变原因；标题改大疆麦克风Mini、黑图标、三卡与波形卡缩小（截图验证 900x760 低/中/高频底边 699px < 窗口 732px）。
- 存储统一 DJIMicTool 并迁移旧设置；Swift 原版与旧残留目录移回收站（用户确认录音不要）。

## 2026-12-21 图标仍不显示深查 + 电量100/7七档七色
- 真机实查：桌面上已无 DJI麦克风检测.app（只有 DJIMicTool/release/mac-arm64 里的包），此前 touch/lsregister 刷的是不存在的桌面路径，所以一直没效果。release 包内 icon.icns 104401B 完整、Info.plist CFBundleIconFile=icon.icns、bundle com.guoyuan.dji-mic-check、版本1.0.0。已把 release 包复制回桌面。
- 电量改100/7≈14.3%一档：100/86/71/57/43/29/14，七档七色深绿→红；第6档起请充电/通知。

## 2026-12-21 电量刷新方式纠正（只打开时读）
- 此前 30 秒静默轮询 + 手动「读取电量」按钮，用户明确不要：7 档每档约 14%，定时刷无意义。改为只打开/唤回 App 时读一次，删手动按钮与全部电量定时器，刷新设备也不再顺带读电量。
- 29%/14% 提醒分前后台：前台（visibilityState visible + hasFocus）弹专用低电量框，后台走主进程系统通知；去重/重置逻辑保留。无定时器意味着后台长时间运行不会主动发现掉档，通知只在读取完成时 App 在后台才发，已在 README 写明取舍。
- 主进程：macOS close 改 hide 后台常驻（此前窗口销毁、渲染进程没了，唤回只能重建），activate/createWindow 发 dji:window-shown 触发重读，backgroundThrottling:false；preload 暴露 onWindowShown。需打包一次。

## 2026-12-21 首页三框图标与频段拥挤
- 现象：三状态框图标占高，输入波形偏下，低/中/高频数字与下方内容挨太近看不完。
- 修复：删三框图标保留绿黄红状态点，三框 padding/字号缩小，页面间距收紧波形上提；频段列间距 12→20px、列内 gap 5px、范围行高加大。
- 验证：单测 15/15、vite build、渲染 PASS；900×760 截图三框高 55px、波形 top 390、频段 bottom 629（内高 732）完整可见。

## 2026-12-22 全量代码扫描修复（#bug #内存泄漏 #错误提示 #优化）
- 主进程：`dji:open-with` 子进程补 `error` 监听 + `stdio:'ignore'` + `unref` 并返回 `{ok,error}`（此前 spawn 失败变主进程未捕获异常）；`dji:save` 校验扩展名并捕获写盘异常返回 `state({error})`；`dji:delete` 只允许删当前录音目录下的 wav/mp3（防渲染层传任意路径误删）；`dji:choose-audio` 文件消失不再抛异常；`dji:open-dir` 失败文案带真实原因；`listFiles` 跳过并发删除的文件；`saveSettings` 改临时文件+rename 原子写；`client-error.log` 0600 + 超 2MB 轮转；`loadFile` 失败回退包内界面；启动异常弹 `showErrorBox` 而非静默。
- 电量读取 `dji-battery.js`：transferIn 超时后底层 Promise 迟到 reject 先挂空 catch（否则 unhandledrejection 触发全局错误弹框）；非 ok 状态等 50ms 再重试，消除忙等空转占满 CPU；超时计时器清理。
- 渲染层：`stopDetection` 保存失败（IPC reject / 主进程返回 error）弹框并提示数据未写入磁盘，不再未捕获拒绝；`chooseAudio`/`remove`/`refreshList`/`refreshStorage`/`reveal`/`openWith`/`toggleCurrent`/启动 `api.list` 全部加异常提示；`update-check` 友好中文错误。
- 验证：`node --check`、单测 15/15、`vite build` 通过；主进程改动需重新打包生效。

## 更新日志
- 2026-12-22 代码扫描修复：open-with/save/delete 错误处理与路径校验、电量读取超时未处理拒绝与忙等、渲染层 IPC 异常提示全覆盖、原子保存设置、日志权限与轮转。

# DJI麦克风检测（Electron + Vue3 跨平台桌面版）
Mac / Windows 同一套界面，一比一复刻原 Swift 版布局、文案与配色（浅蓝灰底、白卡片、深蓝 DJI logo，三页签 测试/音频/设置）。

## 运行
```bash
npm install
npm start
```
## 打包（不签名）
```bash
npm run pack
```
未签名 App 发给别人会被 Gatekeeper/SmartScreen 拦截，正式分发需签名公证。

> 图标占位：`build/icon.png` 是生成的蓝底白麦克风图，不是原图标。VM 里没有原 `DJIMicCheck.icns`。打包前需从 Mac 原工程 `~/Documents/ChatGPT/DJI麦克风检测/` 拷贝 `DJIMicCheck.icns` 并导出 512×512 PNG 覆盖 `build/icon.png`（详见 package.json 的 `_iconNote` 与 BUG_LOG.md）。

## 功能
- 设备状态照原版：USB 已枚举/未枚举、音频输入待检测/等待实际声音/收到实际声音/当前无声音、权限待检测/已授权/未授权；刷新设备提示照原版
- 开始录音强制使用 DJI 输入；5 秒无声自动取消且不生成文件；有声才开始写入
- 录音真 WAV 编码：采样率 8/11.025/16/22.05/32/44.1/48/96 kHz、单/双声道、16/24/32-bit PCM，与设置一致；MP3 设置照原版保留，但 Electron 无 MP3 编码器，选 MP3 录音会弹窗说明并取消（见 BUG_LOG.md）
- 播放：播放/暂停、进度条拖动、当前/总时长（未知时长显示 --:--）、后退/前进10秒、倍速 1/1.2/1.25/1.5/1.75/2x、选择外部 MP3/WAV 播放（不复制、不计入占用）
- 存储目录照原版逐行列出占用（录音/异常恢复/以前使用的录音目录/应用缓存/应用图片/App 图标）；保存即增加、删除即减少（原子更新），手动刷新才全扫；删除与清理走废纸篓可恢复

## 界面热更新（2026-12-21）
- 照 proxy-app/ClashData 机制：启动优先加载桌面源码目录 `~/Desktop/DJIMicTool/renderer-dist/index.html`（存在就用，不按 mtime 和包内比新旧——打包后包内 mtime 更新会把桌面界面判旧、热更新失效）；`fs.watch` + 2 秒轮询 index.html 内容哈希，变化后等 600ms 自动 `loadFile` 刷新，touch 不改内容不重载。
- 改界面不用重新打包：`vite build` 后把 `renderer-dist/`（assets 先、index.html 最后）同步到桌面源码目录，运行中的 App 自动刷新。主进程 `main.js`/`preload.js` 改动仍需重新打包/重启。
- 路径可用环境变量 `DJIMIC_RENDERER` 覆盖（指向 index.html）。`package.json` 的 `build.files` 已含 `renderer-dist/**`，无需改。
- 电量（测试页电量卡，刷新设备时一起读）：接收器用 USB 线连电脑后，只读读取接收器主动推送的状态帧，显示每台发射器电量（7 档粗粒度，1 档满电、6 档低电量标红、7 档即将关机，百分比为估算并标 ≈）与充电状态。支持 Mic Mini / Mobile Receiver（2ca3:4011）与 Mic 3 / Mic Mini 2S（2ca3:4015、4115）；Mic 3/Mini 2S 接收器电量一并显示但注明协议未完全确认，4011 接收器电量字段未公开不显示。原版 DJI Mic、Mic 2 自有接收器无公开 USB 控制接口，界面会明确报“型号不支持”，不假报电量。全程不发送任何设置命令。Windows 需厂商接口有 WinUSB 驱动才能读，macOS 直接可读（真机待验证，见 BUG_LOG.md）。

## 2026-12-21 点 X 不退出
- macOS 点窗口 X 只关窗口、不退出 App，点 Dock 图标经 activate 重开/唤回窗口；真正退出走 Cmd+Q 或 Dock 右键退出。主进程改动，需重新打包一次后生效，界面热更新机制不变。

## 2026-12-21 低电量系统通知
- 电量读成功后每分钟自动重读（未授权不反复打扰，自动重读失败保留上次电量）。接收器或任一发射器低于 20%（7 档粗粒度下即 6/7 档约 17% 或 7/7 档即将关机）且未充电时，发 macOS/Windows 系统通知；同一设备同一档位只通知一次，6→7 档变差再通知，回升到 5 档以上、开始充电或设备断开后重置。多台同时低电量合并成一条通知。通知发送失败会在电量卡里显示原因，不静默。
- 通知走主进程 Electron Notification（`dji:notify` IPC，点通知唤回窗口）；渲染层低电量判定/去重/轮询可热更新同步，但主进程+preload 的通知通道需打包一次进包。旧打包版无此通道时渲染层兜底 Web Notification，且旧主进程权限检查未放行 notifications，兜底会被系统拒绝并在电量卡报错——打包一次后即走主进程通道。

## 2026-12-21 删除 USB 接收器信息行
- 测试页删除「ⓘ USB 接收器信息」折叠卡整行（含 USB 产品名/未读取提示/设备信息刷新时间），状态三卡里的 USB 接收器状态卡保留。纯界面改动，构建 renderer-dist 同步桌面源码目录即热更新，不用打包。

## 2026-12-21 刷新设备移菜单栏、电量 5 分钟定时
- 「刷新设备」从测试页操作行移到菜单栏（测试/音频/设置）中设置旁边，任意页可点，刷新中按钮显示“刷新中…”；手动刷新仍一起重读最新电量。
- 电量不实时更新：启动/手动刷新读最新，之后每 5 分钟静默重读一次最新电量（取代此前每分钟轮询）；未授权不弹窗，自动重读失败保留上次读数。电量卡“读取于”时间即最近一次成功读取时间。低电量系统通知判定不变。纯界面改动，热更新不用打包。

- 2026-12-21 构建目录防递归膨胀（全 App 统一）：vite（界面构建，类似 webpack 的打包器）输出只用 `renderer-dist/`，electron-builder（把 Electron 打成 .app/.dmg）输出只用 `release/`，`build.files` 只收 `renderer-dist/**` 并明确排除 `!dist/**`、`!release/**`。原理：两者若同用 `dist/` 且 files 含 `dist/**`，builder 生成 `dist/mac-arm64/*.app` 的同时会把这个半成品 .app 当普通文件塞进 app.asar，下一轮再把上一轮的塞进去，体积滚雪球（摄像头实测 asar 268MB），还会损坏 preload/main。打包命令相应改为 `cp -R release/mac*/*.app ~/Desktop/`。旧 `dist/` 只是历史打包产物，不再使用，可移废纸篓。

## 2026-12-21 热更新判旧修复（刷新设备/电量不是最新）
- 现象：凌晨做好的菜单栏「刷新设备」、电量读取/5 分钟重读在运行中的 App 里不是最新。核对：桌面源码与 VM 字节一致（src/App.vue、src/dji-battery.js、renderer-dist 产物都在），功能没丢；是运行中的旧打包版主进程没有热更新/WebUSB 授权/通知通道，界面进不去。
- 修复：main.js 热更新改桌面 renderer-dist 存在就优先加载（不再 mtime 比包内），判变改 index.html 内容 sha1 哈希。主进程改动，需打包一次装入；之后改界面同步 renderer-dist（assets 先、index.html 最后）自动热刷新，不用打包。

## 版本号 / 检查更新 / DMG（2026-12-21）
- 当前版本 v1.0.0，唯一来源 `package.json` 的 `version`；界面显示版本号。
- 「检查更新」手动触发：查 GitHub 仓库 `guoyuan96/DJIMicTool` 的 Releases 最新版并比对版本号；有新版显示「打开下载」下 DMG 手动安装。仓库私有/未发 Release 时接口 404，界面如实提示未找到公开版本，不假装最新。不自动下载安装（未签名自动更新会被 Gatekeeper 拦）。
- DMG：electron-builder mac target 为 dmg+zip，产物名带版本号和架构，`npm run pack` 在 `release/` 生成 DMG（本地打包不发布）；`npm run dist` 额外发布到 GitHub Releases（需 GH_TOKEN）。
- 发版流程：改代码 → `npm test` 全过 → 升版本号 → 打包真机验证 → 推 GitHub → 打 tag 发 Release 并上传 DMG。

- 2026-12-21 改名：桌面源码文件夹 `dji-mic-check` → `DJIMicTool`，GitHub 仓库 `DJIMicCheck` → `DJIMicTool`；热更新路径、检查更新仓库名、package name 同步。appId 与数据/缓存目录不变。打包：`cd ~/Desktop/DJIMicTool && npm install && npm run pack && cp -R release/mac*/*.app ~/Desktop/ && open ~/Desktop/DJI麦克风检测.app`（先 Cmd+Q）。

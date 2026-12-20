---
name: openfalcon-app
description: Build and test Youdao Dictionary Pen OpenFalcon MiniApps, custom launchers, and SysUIs using @openfalcon/sdk, @openfalcon/ui, VitePress Strip-CSS rules (240spx), Browser Web Strip Simulator (`falcon dev --web`), and ADB deployment (`falcon run`). Use when creating, debugging, or adapting OpenFalcon applications across R3, X3S, P5, X6 Pro, and X7 Pro.
---

# OpenFalcon MiniApp 开发 Skill (`openfalcon-app`)

使用本 Skill 基于官方 `@openfalcon/sdk`、`@openfalcon/ui` 与 `@openfalcon/vite-plugin`（OpenFalcon Runtime `v0.4.0 / API Level 3`）从零开发、调试或迁移词典笔应用。无需 Linux 宿主机或交叉编译链，可在 Windows / macOS / Linux 直接完成构建与 Web 条形屏模拟器预览。

## 标准开发闭环

1. **初始化工程**：`npx falcon create <dir> [--template app|2d-game|native-game|launcher|sysui] [--open-source | --closed-source]`
2. **编写页面与 UI**：Vue 2 SFC（配合 `@openfalcon/ui` Pure-Black Material 3）或 2D/原生游戏（`@openfalcon/sdk/game` / `openfalcon_game.h`）。
3. **浏览器热重载预览**：`npx falcon dev --web --profile p5`（在浏览器条形屏模拟器中验证 `r3`/`x5`/`x3s`/`p5`/`x6pro_cv1826`/`x6pro`/`x7pro`、180° 握笔翻转、`越界: 0`、虚拟 `openIme`、游戏键盘映射与「模拟 128MB 驱逐」）。
4. **打包与离线校验**：`npx falcon build && npx falcon verify`（`native-game` 使用 `./tools/build-amr.sh && npx falcon verify`；校验双入口字节码 `BC_VERSION=5`/`BC_VERSION=1`、无反斜杠 ZIP 路径与 `of_game/bin/game_*` ELF 架构）。
5. **真机一键联调（可选）**：`npx falcon doctor` 确认设备后执行 `npx falcon run` 或 `npx falcon dev --adb`，并用 `npx falcon logs --tail 50` 查验零异常。

## 不可跳过的工程边界

1. **必须用 `240spx` 等高适配**：词典笔屏幕矮而宽（`640×172` 到 `936×280`）。所有字体、行高、组件尺寸用 `spx`；禁止把设备整屏像素写死；禁止在页面里写 `if (model === "R3")` 分支，改用 `getRuntimeInfo()` 与 `hasCapability()`。
2. **三大内置标签铁律**：
   - 所有文本必须包裹在 `<text>` 内，不可直接写在 `<div>` 里；
   - `<scroller>` 必须显式指定 `scrollDirection="horizontal" | "vertical"` 且有主轴长度/flex 约束；
   - `<image>` 必须同时显式指定 `width` 与 `height`（图标优先用 `<MdIcon name="..." />` 自动打包）。
3. **严格遵守 Strip-CSS 白名单**：
   - 容器默认 `display: flex; flex-direction: column`；
   - **禁止**：`display: grid`、`position: fixed|sticky`、`box-shadow`、`backdrop-filter`、`filter`、`--css-var`、`calc()`、`float`、`@media`、复合选择器（`.a > .b` / `:hover`）；一律使用单类名 `.card` 或动态 `:style`；
   - `MdNavRail` 推荐 `<= 3` 个高频导航项（超出时组件自动开启纵向 `<scroller>` 滑动）；任何弹窗模态层高度必须 `<= 210spx`（优先直接用 `MdDialog`）。
4. **生命周期与 128MB Lite 设备兼容**：
   - 拉起输入法会触发 `onHide`——`onHide` 只做 `definePageState(...).save(...)` 快照，绝不销毁活跃请求或清理编辑状态；
   - 定时器、SSE、广播、扫描监听必须在 `beforeDestroy` 中清理，`fetch`/`fetchSSE` 配合 `AbortController` 并在回调校验页面未销毁；
   - **禁止使用宿主绝对路径**，统一使用 `app://`（只读）、`data://`（持久化）、`tmp://`（临时）、`shared://`（应用交换区）、`storage://`（MTP 用户公共盘 `Documents`/`Books` 等）与跨应用 `grant://` 能力句柄。
5. **真机验收标准**：打包后必须跑通 `falcon verify`，在 Web 模拟器同时通过 `P5 (960×266)` 与 `R3 (640×172)` 零越界检查，并在有设备时做「两次进入/退出」确认零 JS 错误与零内存/监听泄漏。

## 常用 API 速查（SDK `v0.4.0`）

- **跨应用 Intent 与文件授权**：`openWith`、`pickFile`、`shareContent`、`startIntent`、`startIntentForResult`、`queryIntentHandlers`、`canOpenWith`、`onIntent`、`finishIntent`、`persistUriPermission`、`releaseUriPermission`、`getUriGrantInfo`（配合 `manifest.json` `openfalcon.intents` 与 `storage://` 大文件分片 `readRangeSync` + `sha256` 头部指纹）。

- **流式网络与下载**：`fetchSSE`、`httpStream`、`downloadToFile`、`request`、`fetchJson`，以及全局 Web API（流式 `fetch` + `body.getReader()`、`AbortController`、`TextDecoder({ stream: true })`、`URL`、`Headers`、`structuredClone`、`crypto`、`navigator.clipboard`、`performance.now`）。
- **本地存储、数据库与压缩**：`fs`（`readBytesSync`、`writeBytesSync`、`readRangeSync`、`writeRangeSync`、`copyFileSync`、`renameSync`、`getStorageSpace`、`joinPath`）、`kv`（`kvKeys`、`kvHas`、`kvClear`、`createPreferences`、`definePageState`）、`openDatabase`（SQLite3 事务 + `SAVEPOINT` 回滚）、`zip`（`packDir`、`listZip`、`extractZip`）。
- **系统交互与开发自检**：`openIme`（Promise）、`setKeepScreenOn`/`isKeepScreenOn`、`getMemoryInfo`、`sha256`/`hmacSha256`/`md5`/`randomUUID`、`clipboard`、`createEventBus`、`emitBroadcast`/`onBroadcast`、`inspectAppDom`、`captureViewport`、`getAppLogs`/`getAppErrors`、`validateStripCss`、`installAmr`。
- **音频、`<video>` 与控制中心**：`createAudioPlayer`、`playAudio`/`pauseAudio`/`resumeAudio`/`stopAudio`/`seekAudio`/`setAudioRate`、Web 全局 `new Audio(src)`（运行时静态集成 `miniaudio`+`stb_vorbis` 兜底 MP3/WAV/FLAC/OGG，`ffmpeg` 可选增强）、`<video src="app://..." poster="..." loop />`、`updateMediaSession`/`onMediaAction`/`clearMediaSession`。
- **2D 与原生 C/C++ 游戏 (`@openfalcon/sdk/game` & `native-game-v1`)**：`createGameLoop`、`setGameImmersiveMode`、`playRetroTone`、`createSoundPool`、`createMultiTouchState`、`createVirtualDpad`/`createVirtualButton`、`onGameKey`（统一 `PEN_TIP`/`PEN_BTN`/`FUNC` 与模拟器按键）、`createSpriteSheet`、`blitRgbaFramebuffer`；原生 C/C++ 单头文件 [`openfalcon_game.h`](../../native/include/openfalcon_game.h) 支持 5 指触控、48kHz 音频环、`of_game_set_render_size(w, h, nearest)` 子分辨率邻近放大（支持 ≥200 MiB `armv7l glibc` 软渲染与 `aarch64` EGL/GLES 3D）及 `of_game_open_ime` 系统输入法；`manifest.json` 需用 `openfalcon.requires` 声明 `runtime.native_game.v1`（及按需 `gpu.gles2`）。
- **Strip UI (`@openfalcon/ui`)**：`MdScaffold`、`MdNavRail`、`MdTopAppBar`、`MdScroller`、`MdCard`、`MdButton`、`MdIconButton`、`MdChip`、`MdSwitch`、`MdListItem`、`MdLinearProgress`、`MdDivider`、`MdIcon`、`MdTextField`、`MdPromptBar`、`MdCodeView`、`MdDialog`、`MdBadge`、`MdEmptyState`。

详细 API 示例与排障手册见 `docs/`（以及文档站构建产物 `/llms-full.txt`）。

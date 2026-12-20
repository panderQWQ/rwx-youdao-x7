# 多机型适配 (R3 / X5 / X3S / P5 / X6P / X7P)

遵循一条核心准则：**所有布局、坐标、内存策略和外设差异必须通过 `getRuntimeInfo()` 与 `hasCapability()` 收口**，禁止在业务页面里写 `if (model === "R3")` 等型号硬编码分支。

## 硬件画像矩阵

| 设备Preset | 分辨率 | 等级 (`tier`) | 后端 / 架构 | 左手 180° 翻转 | 后台常驻数 | `1spx` 对应像素 |
|---|---|---|---|---|---|---|
| **Youdao R3** (`r3`) | `640 × 172` | `lite` (128MB) | `armv7l uClibc` / KMS | 否 | `0`（单任务快照） | `0.717 px` |
| **Youdao X5** (`x5`) | `800 × 254` | `pro` (344MB) | `armv7l glibc 2.23` / FBDEV Static Cairo | 是 | `0`（软渲染可跑 `native-game-v1`） | `1.058 px` |
| **Youdao X3S** (`x3s`) | `800 × 254` | `pro` (1GB) | `aarch64 glibc 2.29` / Wayland GLES2 | 是 | `2` | `1.058 px` |
| **Youdao P5** (`p5`) | `960 × 266` | `pro` (1GB) | `aarch64 glibc 2.29` / Wayland GLES2 | 是 | `3 ~ 4` | `1.108 px` |
| **Youdao X6 Pro Gen1** (`x6pro_cv1826`) | `960 × 266` | `pro` | CV1826(`armv7l glibc 2.23`) / FBDEV | 是 | `0`（支持软件帧缓冲游戏） | `1.108 px` |
| **Youdao X6 Pro Gen2** (`x6pro`) | `960 × 266` | `pro` | RK3562(`aarch64 glibc 2.36`) / Wayland GLES2 | 是 | `4` | `1.108 px` |
| **Youdao X7 Pro** (`x7pro`) | `936 × 280` | `pro` | `aarch64 glibc 2.36` / Wayland GLES2 | 是 | `12` | `1.167 px` |

> [!WARNING]
> **R3 极窄屏警戒线**：`R3` 在 `240spx` 标尺下的物理高只有 `172px`，而总可用宽度高达 `893spx`。
> 1. **任何弹窗/模态层高度切勿超过 `210spx`**（`@openfalcon/ui` 的 `MdDialog` 已内置 `maxHeight: "210spx"`）。
> 2. **左侧 `MdNavRail` 推荐放 `<= 3` 个高频导航项**；超出单屏高度时（开启 `showBack` 时 4 项及以上，否则 5 项及以上）`MdNavRail` 会自动切换为纵向 `<scroller>` 支持上下滑动。
> 3. **列表与长文章**：避免一次性挂载成百上千个响应式 Vue DOM 节点；长列表应分段加载并在 `beforeDestroy` 清理定时器、广播与大缓存。

## 按能力开关而非按型号判断

```ts
import { getRuntimeInfo, hasCapability, isLiteTier } from "@openfalcon/sdk";

const rt = getRuntimeInfo();

// 1. 根据内存等级控制缓存容量
const maxHistoryItems = isLiteTier() ? 20 : 200;

// 2. 运行时动态探测新能力（兼容旧版 runtime，防止白屏）
const canStreamSse = hasCapability("http.stream");
const canKeepScreenOn = hasCapability("wakelock");
const canLeftHandFlip = hasCapability("hand.left");
```

## 常用能力标签 (`DeviceCapability`)

- 核心底座：`openfalcon`、`spx`、`virtual_fs`、`fs`、`kv`、`sqlite`、`zip`、`zip.pack`
- 网络与加密：`http`、`http.stream`、`http.download`、`crypto`、`crypto.sha256`、`crypto.hmac`
- 媒体与图形：`audio.sfx`、`canvas.2d`、`canvas.batch`、`canvas.putRgba`、`canvas.glesBatch`、`gpu.gles2`、`gfx.2d_accel`（预留）
- 交互与系统：`ime.prompt`、`clipboard`、`wakelock`、`broadcast`、`dev.inspector`、`hand.left`、`grip.flip180`、`ai.aid`、`input.multitouch`、`input.keyEvents`
- 扩展运行时：`background.multiTask`、`runtime.flutter.v1`、`runtime.native_game.v1`（非 uClibc 且 ≥200 MiB 设备开放）

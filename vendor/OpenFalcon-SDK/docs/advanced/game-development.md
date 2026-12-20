# 条形屏 2D 游戏与 C/C++ 原生游戏 (native-game-v1)

OpenFalcon SDK `v0.4.0`（Runtime `API Level 3`）为词典笔条形屏提供两套游戏开发路径：零交叉编译的 **TypeScript `<canvas>` 2D 游戏**，以及面向 C/C++ 移植与高性能引擎的 **零拷贝共享内存 `native-game-v1` 子引擎**。

---

## 1. 能力分级与机型适配矩阵

| 形态 | 模板 / 运行时 | `manifest.json` 能力要求 (`requires`) | 目标机型覆盖 |
|---|---|---|---|
| **TS + `<canvas>` 2D 游戏** | `--template 2d-game` (`@openfalcon/sdk/game`) | 默认免声明（可选 `audio.sfx` / `input.multitouch`） | **全主流机型**：`X5`、`X6 Pro (CV1826/RK3562)`、`X3S`、`P5`、`X7 Pro`（兼容 Web 模拟器热重载） |
| **C/C++ 软件帧缓冲原生游戏** | `--template native-game` (`native-game-v1`) | `["runtime.native_game.v1"]` | **≥200 MiB `glibc` 机型**：`X5`、`X6 Pro CV1826 (armv7l)`、`X3S`、`P5`、`X6 Pro RK3562`、`X7 Pro`、`host` |
| **C/C++ OpenGL ES 3D 原生游戏** | `native-game-v1` + `of_game_init_gl` | `["runtime.native_game.v1", "gpu.gles2"]` | **带 Headless EGL/GLES 机型**：`P5`、`X3S`、`X6 Pro RK3562`、`X7 Pro`、`host` |

> [!IMPORTANT]
> - **宿主会在启动子进程前前置校验 `openfalcon.minApiLevel` 与 `requires`**：如果标有 `"gpu.gles2"` 的 3D 游戏在无 GPU 的 CV1826 (`X5` / `X6 Pro Gen1`) 上启动，运行时会直接挂载能力提示页，不会空启动失败。
> - **128 MiB Lite 设备 (`R3 / uClibc`) 默认关闭 `runtime.native_game.v1`**，确保资源留给轻量 JS 应用与系统核心能力。
> - 能力位 `gfx.2d_accel` 已在类型定义与设备画像中预留，用于后续对接 SoC 2D DMA/VPSS/GDC 硬件加速。

### CV1826 等纯软渲染机型的子分辨率缩放

在无 GPU 机型上渲染完整 `800×254` 或 `960×266` 像素缓冲压力较大。`native-game-v1` 提供 `of_game_set_render_size(w, h, nearest)`（例如设为 `480×133` 并开启 `nearest = true`）：
- 游戏进程只需渲染 1/4 像素量；
- 宿主合成器通过 Wayland `GL_NEAREST`（`wl_gles_renderer`）或 Pixman NEON `CAIRO_FILTER_NEAREST`（`wl_cairo_window`）完成零额外开销的像素级邻近放大；
- 宿主分发进来的多点触控事件坐标 `(ev.x, ev.y)` 会自动等比缩放到当前 `(renderW, renderH)`，游戏无需手写反向换算。

---

## 2. TypeScript 2D 游戏开发 (`@openfalcon/sdk/game`)

快速初始化模板并打开浏览器条形屏模拟器：

```bash
npx falcon create my-2d-game --template 2d-game
cd my-2d-game && npx falcon dev --web --profile p5
```

`@openfalcon/sdk/game` 提供下列轻量工具集：

### 固定步长主循环与沉浸模式

```ts
import {
  createGameLoop,
  setGameImmersiveMode,
  isGameImmersiveMode,
} from "@openfalcon/sdk/game";

setGameImmersiveMode(true); // 隐藏/让位系统边缘条，保留侧滑呼出控制中心

const loop = createGameLoop({
  fixedDt: 1 / 60,
  maxSubSteps: 4,
  update(dt, elapsed) { /* 物理与角色逻辑 */ },
  render(alpha) { /* 批量绘制到 2D CanvasContext */ },
  onFps(fps) { /* 每秒回调一次 FPS */ },
});
loop.start();
```

### 低延迟复用音效 (`SfxMixer`)

```ts
import { playRetroTone, createSoundPool } from "@openfalcon/sdk/game";

// 零资源占用：即时合成复古波形音效（jump / shoot / hit / coin / click / explode）
playRetroTone("jump");
playRetroTone({ freqHz: 520, slideToHz: 880, durationMs: 90, wave: "square", volume: 0.3 });

// 预解码 PCM 音频池，支持并发复用而不阻塞 JS 线程
const sfx = createSoundPool({
  hit: "app://assets/hit.wav",
  coin: "app://assets/coin.ogg",
});
sfx.play("coin", { volume: 0.7 });
```

### 5 指并发触控、虚拟摇杆/按键与实体按键统一监听

```ts
import {
  createMultiTouchState,
  createVirtualDpad,
  createVirtualButton,
  onGameKey,
  createSpriteSheet,
  blitRgbaFramebuffer,
} from "@openfalcon/sdk/game";

const touch = createMultiTouchState();
const dpad = createVirtualDpad({ cx: 78, cy: 196, radius: 44 });
const btnA = createVirtualButton({ cx: 882, cy: 196, radius: 34, label: "A" });

// 同时适配真机实体按键（PEN_TIP / PEN_BTN / FUNC / 音量键）与浏览器键盘（WASD/方向键/Space/J/K/Esc）
const offKey = onGameKey(({ key, down }) => {
  if (down && key === "PEN_TIP") sfx.play("hit");
});

// 精灵图集与 RGBA 字节帧缓冲直写
const sheet = createSpriteSheet("app://assets/hero.png", 32, 32);
// blitRgbaFramebuffer(ctx, rgbaUint8Array, w, h, 0, 0);
```

页面销毁（`beforeDestroy`）时请务必调用 `loop.stop()`、`sfx.unloadAll()`、`offKey()` 并清理屏幕常亮锁。

---

## 3. 原生 C/C++ 游戏开发 (`native-game-v1`)

### 创建独立工程

```bash
npx falcon create my-native-game --template native-game
cd my-native-game
./tools/build-amr.sh
npx falcon verify
```

生成的工程会在 `third_party/openfalcon/` 自动携带 [`openfalcon_game.h`](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/main/native/include/openfalcon_game.h) 与 `glibc_229_compat.cpp`，不依赖单仓相对路径。

### `.amr` 目录约定与 `manifest.json`

```text
my-native-game.amr
├── manifest.json
├── app.js.bin / index.js.bin   # 原厂兼容兜底提示存根（由 build-amr.sh 自动生成）
└── of_game/
    ├── bin/
    │   ├── game_arm64          # aarch64 (P5 / X3S glibc 2.29 或 RK3562 glibc 2.36)
    │   ├── game_arm32          # armv7l hard-float (X5 / X6 Pro Gen1 CV1826 glibc 2.23)
    │   └── game_x64            # x86_64 (OpenFalcon 宿主机桌面模拟器)
    └── lib/                    # （可选）应用私有 .so 依赖目录
```

`manifest.json` 最小声明：

```json
{
  "appName": "Native Strip Arena",
  "appid": "org.openpen.starter-native-game",
  "version": "1.0.0",
  "openfalcon": {
    "runtime": "native-game-v1",
    "minApiLevel": 3,
    "designHeight": 266,
    "requires": ["runtime.native_game.v1"]
  }
}
```

### 核心 C/C++ API（`#include "openfalcon_game.h"`）

`openfalcon_game.h` 为单头文件 SDK，已在 C++17 下使用 external `inline` 链接安全设计，支持多 `.cpp` 翻译单元安全包含：

1. **初始化与事件轮询**：
   - `of_game_init()`：建立控制通道、共享内存像素槽与音频环形缓冲。
   - `of_game_display_width()` / `of_game_display_height()`：获取物理逻辑视口尺寸（如 `960×266` 或 `800×254`）。
   - `of_game_set_render_size(rw, rh, nearest)`：切换内部渲染缓冲分辨率与最近邻放大；通过 `of_game_render_width()`、`of_game_render_height()`、`of_game_render_stride()` 读取实际尺寸。
   - `of_game_poll_event(&ev)`：处理 `OF_GAME_EVENT_TOUCH`（5 槽位 `OF_GAME_TOUCH_DOWN/MOVE/UP/CANCEL`）、`OF_GAME_EVENT_KEY`（`PEN_TIP`/`PEN_BTN`/`FUNC`/`VOLUMEDOWN`/`VOLUMEUP`）、`OF_GAME_EVENT_LIFECYCLE_SHOW`、`OF_GAME_EVENT_IME_RESULT`、`OF_GAME_EVENT_NAVIGATE_BACK`、`OF_GAME_EVENT_SHUTDOWN`。
2. **软件双缓冲提交**：
   - `uint32_t *fb = of_game_begin_software_frame(&strideBytes);`（写入 ARGB8888 / XRGB8888 像素后调用 `of_game_present_software();`）。
3. **OpenGL ES 离屏渲染提交**（需声明 `"gpu.gles2"`）：
   - `of_game_init_gl(apiVersion)` -> 在绑定离屏 FBO 后调用 `of_game_present_gl_fbo()`，由宿主完成跨进程读取与 Wayland 合成。
4. **48kHz 立体声音频与系统输入法**：
   - `of_game_audio_write_f32(interleavedStereoF32, frames)`：写入 48kHz 双声道 `float` 采样到无锁共享环形缓冲；
   - `of_game_open_ime(initialText, hint, confirmLabel)`：唤起 OpenFalcon 宿主统一系统输入法，并通过 `OF_GAME_EVENT_IME_RESULT`（`ev.imeConfirmed` / `ev.text`）异步接收结果。

### 多架构 ABI 与打包校验提醒

- **64 位 `P5` / `X3S`（glibc 2.29）兼容性**：若使用现代交叉编译器为 `aarch64` 编译 `game_arm64`，请配合 `p5-sysroot`、`glibc_229_compat.cpp` 与 `-Wl,--wrap=__libc_start_main`（`templates/starter-native-game/tools/build-amr.sh` 已内置完整参数）；`glibc_229_compat.cpp` 会按架构自动匹配 `_STAT_VER_LINUX`（AArch64/RISC-V=`0`、x86_64=`1`、ARM32=`3`）。
- **打包验证**：始终使用 `npx falcon verify <app.amr>` 检查 `of_game/bin/game_*` 的 ELF 架构头；在有 OpenFalcon 宿主机二进制时，还可用 `amr_compat_scan <app.amr>` 一次性静态扫描所有 `game_arm32` / `game_arm64` / `game_x64` 动态依赖符号。

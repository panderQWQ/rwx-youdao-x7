# Flutter Sidecar 与原生 C/C++ JSAPI

## Flutter MiniApp (`runtime: "flutter-v1"`) & 原生游戏 (`runtime: "native-game-v1"`)

对于高帧率列表、复杂手势或已有 Dart 生态应用，可通过仓库 `flutter/` 目录提供的 `openfalcon_flutter` 插件编写，并作为 `compat-flutter-v1` Sidecar 进程运行。详细协议见 [OpenFalcon Flutter Sidecar 架构文档](https://github.com/POSC-PMC/OpenFalcon)。在运行时切换临时控制中心（`openfalcon-sysui`）遮罩时，处于返回栈中的前景 Flutter / NativeGame 子引擎会话会被保留；仅在回到桌面或切换到其他全屏应用时按内存策略回收。

若需开发高帧率 C/C++ 软件帧缓冲或 OpenGL ES 游戏，请直接使用零拷贝子引擎 [`native-game-v1` 游戏开发指南](/advanced/game-development) 与单头文件 `openfalcon_game.h`。

## 自研 C/C++ JSAPI 扩展边界

纯 TypeScript / Vue 应用无需任何交叉编译器；仅当你必须捆绑自定义 `.so` 原生库时，需严格核对以下 ABI 边界：

| 目标平台系列 | 架构 | C 库基线 | 关键约束 |
|---|---|---|---|
| **P5 / X3S** | `aarch64` (`lib64`) | `glibc 2.29` / `GLIBCXX <= 3.4.28` | 严禁出现 `GLIBC_2.30+` 未定义符号（编译后执行 `nm -D --undefined-only lib*.so \| grep GLIBC_2\.3` 应为空） |
| **X7 Pro / X6P RK3562** | `aarch64` | `glibc 2.36` | 与旧版 2.29 分开打包或向下兼容编译 |
| **R3 / RV1106** | `armv7l` hard-float | `uClibc-ng` | 与 `glibc` 二进制完全不兼容；避免依赖现代 GNU glibc 扩展或 C++17 `std::filesystem` |
| **X5 / X6P CV1826** | `armv7l` hard-float | 旧版 `glibc 2.23` | 与 X3S/P5 64 位严格隔离 |

打包时 `.so` 应放入 `.amr` 内对应架构子目录（`native-game-v1` 可执行文件放入 `of_game/bin/game_{arm64,arm32,x64}`），并在合入前用 `npx falcon verify <app.amr>` 检查包内所有 ELF 头与架构是否匹配目标。

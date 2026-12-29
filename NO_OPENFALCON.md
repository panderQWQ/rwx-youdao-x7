# 脱离 OpenFalcon（no-openfalcon 分支）设计草案

目标：让本移植在**没有装 OpenFalcon** 的词典笔（尤其 CVI / CV1826 机型）上也能启动。

## 现状（为什么现在离不开）

当前 `of_game/bin/game_arm64` 是 OpenFalcon `native-game-v1` 子引擎，启动参数由宿主传入：

```
game_arm64 --subengine --profile <device_profile.json> --socket <sock> --app <appid> --app-dir <dir>
```

它依赖宿主提供的一切：
- 帧缓冲：`OPENFALCON_SHM_FD` 共享内存（960×266 BGRA 双缓冲）
- 输入：`OPENFALCON_IPC_FD` 上的 touch/key/back 事件
- 音频：`OPENFALCON_AUDIO_SHM_FD` 环形缓冲
- 生命周期：宿主拉起、杀进程、bootDone/bootFailed

`openfalcon_game.h` 里这些全是 `of_game_init()` 读环境变量后 mmap。**没有宿主 = 没有这些 fd**。
所以"脱 Falcon"= 自己写一个最小宿主，替代这 4 件事。

## 方案（分层，先能跑，再补体验）

### 阶段 0：自立宿主 `penhost`（新写，C，不用 SDK）
一个独立进程，直接跑 `of_game/bin/game_arm64`：
1. **显示**：`/dev/fb0` 不存在，X7 上没有 fbdev；需要看机型。
   - 有 DRM/KMS：`/dev/dri/card*` + `DRM_IOCTL_MODE_*` 双缓冲 page flip（纯 C，无 libdrm 也能 ioctl）。
   - 有 Wayland/EGL：直接 nl_socket + EGL surfaceless 渲染（Mali-G52 上可行）。
   - 都没有时退化为「h264/raw 写文件 + 排查」，不交付。
2. **输入**：`/dev/input/event*` 读 `evdev`（ABS_MT_*），做 960×266 坐标映射（注意 tp_direction=270 / tp_xoffset）。
3. **音频**：ALSA `snd_pcm_*`（设备 `speaker`），48k 立体声。
4. **帧输出**：把共享内存那套换成「penhost 侧内存映射 + 同一份协议头」，game_arm64 侧读同一个环境变量即可——
   即：penhost 自己造 SHM fd 并 setenv，游戏侧代码**完全不用改**。

### 阶段 1：把 game_arm64 的 shm 协议抽成可替换后端
- `of_game_init()` 现在硬依赖 3 个 fd 环境变量；分支里改为 `pen_platform.h`：
  - `pen_fb_*` → penhost 共享内存或直接 draw
  - `pen_input_*` → evdev 事件
  - `pen_audio_*` → ALSA ring
- 编译期选后端：`-DPEN_HOST=openfalcon|standalone`。

### 阶段 2：启动器（AMR 外壳）
- 没装 OpenFalcon 时，桌面上点 amr 的 `app.js.bin` 守卫页现在只会显示「请先安装 OpenFalcon」。
- 分支里改为：守卫页检测旁边有没有 `penhost` 可执行文件，有就直接 exec，不依赖 OF 的 sub-engine 机制。
- 但 miniapp 沙箱里能否 exec 任意进程、能否打开 /dev/dri、能否读 /dev/input —— 需要先做权限探测（见「前置检查」）。

## 前置检查（还没做，必须先跑）
- [ ] `ls -l /dev/dri/card*` 权限（是否 root）
- [ ] `/dev/input/event*` 可读？
- [ ] `/dev/snd/*` 可写？
- [ ] miniapp 进程能不能 fork/exec？能不能 dlopen 任意 .so？
- [ ] 设备上有没有 weston/wayland（X7 有，其它机型不一定）
- [ ] CVI (CV1826, armv7l, glibc 2.23) 上我们的 aarch64 二进制**根本跑不了** →
      必须同时做 armv7l 编译（skiko 无 arm32 版，要么不用 skiko 渲染，要么自己编）。

## 关键风险
1. **架构**：CV1826 是 armv7l，现有产物（aarch64）无法直接用；需要 armv7l 工具链 + 重编全部 .so（skiko 无 arm32 版本）。
2. **显示**：CV1826 无 GPU，走 framebuffer；X7 走 Wayland/GLES。后端要两套。
3. **无 OpenFalcon 的权限**：miniapp 沙箱是否允许设备节点访问尚未验证。
4. **工作量**：显示/输入/音频/生命周期/启动器外壳 = 本来 OpenFalcon 提供的全部，属于重写一遍。

## 结论
短期建议：保留 OpenFalcon 依赖（当前），在分支上做**权限探测 + 独立宿主原型**（先从 X7 上 `/dev/input` + `/dev/dri` 起），
确认可跑通「一个 C 程序起来 -> 打开一个窗口 -> 收到触摸」再往移植里接。
CVI 机型需要单独 armv7l 目标，不是改个开关的事。

---

## 进展（X7 真机已跑通原型）

`tools/penhost/penhost.c` 已经能在**完全不依赖 OpenFalcon** 的情况下把原版 `game_arm64` 拉起来：

```
penhost --game <appdir>/of_game/bin/game_arm64 --app-dir <appdir>         --drm /dev/dri/card0 --input /dev/input/event4 --tpdir 270 --tpxoff 113
```

实测结果（X7，960×266，OpenFalcon 的 miniapp/weston 还在跑的时候）：

| 项 | 做法 | 结果 |
|---|---|---|
| 帧缓冲 | 自己 `memfd_create` + mmap，按 `OfGameShmHeader` 填 header（magic `OFSH`、960×266、双 slot），`OPENFALCON_SHM_FD` 传下去 | `game_arm64` 原样启动，`of_game_init()` 直接成功 |
| IPC | `socketpair(AF_UNIX, SOCK_SEQPACKET)`，子端在 exec 前清 `FD_CLOEXEC` | 帧事件（type 1）、退出（type 2）都能收到 |
| 音频 | memfd + `OfGameAudioRing` 头（magic `OFAU`/48k/2ch/8192 帧） | 游戏侧不报错（静音） |
| 显示 | `drmSetMaster` + `CREATE_DUMB` + `AddFB` + `SetCrtc`，480×960 dumb buffer；把 960×266 转置写进 x=113 起的窗口 | 真机屏幕能看到「游戏启动器」页面；转置方向对了（验证图见下） |
| 显示（无 DRM 机型） | `--fb /dev/fb0`：读 sysfs virtual_size/bits_per_pixel/stride，mmap 后同样转置写 32/16bpp | 代码已写（`PENHOST_HAVE_DRM` 未定义时编 fbdev-only 版），尚未在 CVI 实机验证 |
| 触摸 | 读 `/dev/input/event4`（hyn_ts）`ABS_MT_POSITION_X/Y` + `TRACKING_ID` + `BTN_TOUCH`，`SYN_REPORT` 后才发 DOWN（坐标要等到 SYN 才齐） | 真机点「启动游戏」→ 能进 JVM，帧率 33–44 fps |
| 语言 | 自己 `setenv LANG/LC_ALL=zh_CN.utf8` | 界面中文（之前是英文） |
| GPU 库路径 | 子进程 `LD_LIBRARY_PATH` 补 `<openfalcon>/current/gpu-runtime/mali/lib` | skiko 的 libGL.so.1 / libmali 能找到 |

**已知限制（原型阶段）**
- `drmSetMaster` 在 OpenFalcon 的 miniapp 还活着时会 `Device or resource busy`——这条路径本来就是给「没有 OpenFalcon」的机器用的；有 Falcon 时走原路。
- 帧传输是 CPU 逐像素转置（960×266 ≈ 25 万像素/帧，40fps 下可接受），没上 GPU/双缓冲 page flip。
- 还没有触摸在「有 OpenFalcon 的这张机器上」的完整验证：`/dev/input/event4` 被 miniapp 读着，evdev 事件能收到；合起来跑过一趟「自造显示 + evdev 点击 → 进主菜单」。
- 只有 aarch64。CV1826/CVI（armv7l, glibc 2.23）还需要：

### CVI / CV1826（armv7l, glibc 2.23）还缺什么

0. **armv7 交叉 sysroot 还不完整**：本机 `_work/noof/armv7tk` 里的 armhf 工具链只解了 gcc/binutils/libc，`linux-libc-dev` 的 `asm/` 头是悬空符号链接（指向不存在的 `usr/lib/linux/uapi/arm/asm`），`/usr/include/linux` 也没有——直接在 sysroot 里 `arm-linux-gnueabihf-gcc penhost.c` 会在 `<asm/errno.h>` 上失败。需要补一份完整的 armhf sysroot（linux-libc-dev-armhf-cross + 正确 uapi 路径，或从 X5/CV1826 真机 `/usr/include` 抄）。
1. **libjvm.so**：当前 `/userdisk/shared/jre-pen` 是 aarch64 的 JDK25；CV1826 需要 armv7l + glibc 2.23 的 JRE（OpenJDK 没有官方 building 之外的 32 位 glibc2.23 包，需要自己找 Zero/Client VM 或换轻量 JVM）。
2. **libskiko**：Skiko 没有 linux-arm32 产物（maven 只有 linux-arm64）；要么自编 skiko for arm32，要么在 arm32 上只用 Composer 的 raster 路径（native skiko 必须有 .so）。
3. **game_arm64 要重编成 game_arm32**：`tools/penhost` + jvmhost 是 C，交叉编译 armv7 即可；但 jni.h 和 JVM 调用必须按 armv7 ABI。
4. **显示**：CV1826 是 FBDEV（/dev/fb0），不是 DRM/KMS → penhost 已加 `--fb /dev/fb0` 输出路径（读 sysfs、mmap、转置写 32/16bpp），但**还没在 CV1826 实机验证**。
5. **输入**：FBDEV 机型走 tslib（`TSLIB_TSDEVICE`），要读 `/dev/input/event*` 还是直接 tslib 需要确认。


---

## 进展（2026-12-24 续，CVI/armv7 四项到底缺什么）

### 1. armv7 交叉 sysroot —— 已解决

`_work/noof/x5sys`：Ubuntu 16.04 的 glibc 2.23 armhf 包 + 现成 armhf 工具链（gcc-14），可以编出只要求 `GLIBC_2.4` 的 armv7 可执行文件。
来源（都可公开下载，不需要真机）：

```
# glibc 2.23 armhf（X5 / CV1826 同版本）
curl -O http://ports.ubuntu.com/ubuntu-ports/pool/main/g/glibc/libc6_2.23-0ubuntu11.3_armhf.deb
curl -O http://ports.ubuntu.com/ubuntu-ports/pool/main/g/glibc/libc6-dev_2.23-0ubuntu11.3_armhf.deb
# linux 头用 armhf 的 linux-libc-dev（或把本机 /usr/include 的 linux/asm 拷过去）
apt-get download linux-libc-dev:armhf
# 工具链：gcc-14-arm-linux-gnueabihf（deb 解包即可，不需要装）
```

编法（`-nostdinc` + 显式 isystem，绕开 gcc 自带的 glibc 2.41 头）：

```
arm-linux-gnueabihf-gcc-14 --sysroot=$X5SYS \
  -nostdinc -isystem <gcc-include> \
  -isystem $X5SYS/usr/include/arm-linux-gnueabihf -isystem $X5SYS/usr/include \
  -L$X5SYS/lib/arm-linux-gnueabihf -L$X5SYS/usr/lib/arm-linux-gnueabihf \
  -O2 -o penhost penhost.c
```

验证：`readelf -V ph_x5` 只有 `GLIBC_2.4`；在 X7 上用 2.23 的 ld-linux 跑起来（打印 usage）正常。

### 2. armv7 的 libjvm.so —— 试了三个 Zulu，结论如下

下载来源 `https://cdn.azul.com/zulu-embedded/bin/zulu*-ca-jre*-linux_aarch32hf.tar.gz`（免费，无需登录）：

| JRE | glibc 需求 | X7(arm32) 实跑 | 备注 |
|---|---|---|---|
| Zulu 8.0.402 aarch32hf | GLIBC_2.4 | ✅ 能跑 `java -version`、能跑 `Hello` 类（`hello from arm32 jre: 1.8.0_402 arch=arm`） | 但要 Java 8 的 class（我们的 Kotlin 是 25） |
| Zulu 11.0.20.1 aarch32hf | GLIBC_2.15 | ❌ 启动就 SIGBUS | 崩在 `libjvm.so ClassFileParser::parse_constant_pool_entries` 的 `ldm r3,{r1,r2}`，r3 是奇数地址 —— **X7 内核不允许 arm32 未对齐 LDM**（用汇编 `ldm` 实测：bus error；`/proc/cpu/alignment` 不存在，`prctl(PR_SET_UNALIGN)` 返回 EINVAL） |
| Zulu 17.0.17 aarch32hf | 多要 `log2f@GLIBC_2.27` | ❌ 加载失败 | 只有这一个 2.27 符号；自写 `log2f`（version script 标 `GLIBC_2.27`）打包后仍报 `libm.so.6: version GLIBC_2.27 not found`（版本表校验看的是 libm.so.6 本身，LD_PRELOAD 无效） |

另：JRE17 老版（17.0.2）也要求同一个 log2f@2.27。**JRE11 那个 SIGBUS 值得在 CV1826 真机上复测** —— 若那边内核开了 unaligned 修复就没问题，X7 上是没开。
JRE11 的 `-Xint` 也照崩（是 C++ 解析类文件时崩的，不是 JIT）。

### 3. game_arm64 → game_arm32 —— 已能编出来

- `jvmhost_launcher.c` + `launcher_*.h` 用上面的 sysroot 直接编，得到 `launcher_arm32`（ELF32 ARM，NEEDED libm/libpthread/libdl/libc，GLIBC ≤ 2.17）。
- `penhost.c` 里把 `atoi` 换成自写解析、`fscanf` 换手写读文件（避免 glibc 2.38 的 `__isoc23_*`），`memfd_create` 换 `syscall(__NR_memfd_create)`（glibc 2.23 没有这个函数）。
- 还没做：把 `jni.h` 换成 32 位 JNI 调用约定检查、arm32 的 `libgles_jni.so`；现在能编出来但没在真机上跑过（原因见第 2 条）。

### 4. skiko linux-arm32 —— 没有官方产物，是最大的坎

- Maven 上 `skiko-awt-runtime-linux-*` 只有 `x64`、`arm64` 两个；`skiko` 的 `Arch` 枚举也只有 `X64 / Arm64 / Unknown`（看源码 `skiko/src/commonMain/kotlin/org/jetbrains/skiko/OsArch.kt`）。上游没有 linux-arm32 构建任务。
- 老版 skiko-awt 是 Java 8 字节码（class 52，✅ 配 JRE8 能加载），但**native .so 依旧没有 arm32**。
- 所以 arm32 只有两条路：
  1. 自己编 skiko for arm32（要 arm32 的 Skia C++ 交叉编译，工作量大）；
  2. **不走 skiko**：core 里 70 处 `org.jetbrains.skia` 引用集中在 `io/github/rwx/render/Skia*.kt`（rendering 层），可以把它们换成纯软件渲染（pen-libs 的 `pen2d` 是现成的软件 2D，且已验证能交叉编译成 armv7）。这是"最小可行"的方向，但要写一个 `GraphicsEngine` 实现（接口 153 行），并去掉 Compose 界面（Compose 依赖 skiko）。


### 补充（同日下午，两个阻塞已破）

**A. arm32 libjvm 的 GLIBC_2.27 依赖可以打掉（已验证）**

Zulu 17 aarch32hf 的 `libjvm.so` 只多要一个 `log2f@GLIBC_2.27`；glibc 2.23 的 libm 里 `log2f` 就是 GLIBC_2.4 版（同功能）。改 ELF 的两个地方就能在 2.23 上加载：

1. `.gnu.version` 里 log2f 的 dynsym 版本索引 `12 (GLIBC_2.27)` → `5 (GLIBC_2.4)`（2 字节）
2. `.gnu.version_r` 里那条 GLIBC_2.27 的 vernaux `vna_hash` / `vna_name` 改成 GLIBC_2.4 那条的值（8 字节）

实测（X7, arm32 + glibc 2.23 的 ld-linux）：

```
openjdk version "17.0.17" 2025-10-21 LTS
OpenJDK Runtime Environment Zulu17.62+17-CA (build 17.0.17+10-LTS)
OpenJDK Server VM Zulu17.62+17-CA (build 17.0.17+10-LTS, mixed mode)
hello from arm32 jre: 17.0.17 arch=arm     ← 跑 -cp Hello，Java 17 的 class 也行
```

**B. 换掉 skiko 的可行性：pen2d 能编成 armv7**

`_work/pentools/libs/pen2d`（pen-libs 0.1.0）用同一套 glibc 2.23 sysroot 编出来：
`libpen2d_armv7.so` 70 KB，`GLIBC_2.4` 上限（NEON 分支有 `#if defined(__aarch64__)` 保护，armv7 走纯 C 路径）。
所以 arm32 路线的渲染侧可以走：**GraphicsEngine 换成 pen2d 软件 2D**（不依赖 skiko），UI 去掉 Compose。

**C. 剩余真正的坑**

- **JRE17 的 `java` 是 arm32、但 class 是 JVM_25 的**：core/ui/desktop 现在 `jvmTarget JVM_25`，要降到 JVM_17（`javac --release 17` 能过，core/ui 里没用到 Java 18+ API，唯一一处 `reversed()` 是 Kotlin 的）。
- **X7 的 arm32 未对齐 LDM 崩（JRE11）**：CV1826 是自己的内核，是否允许未对齐访问未知，要在真机上试；JRE17 走的是同一条路（Server VM），在 X7 是能跑的（说明 JRE17 的 libjvm 没有那种未对齐 ldm 代码路径）。

---

## 进展（2026-12-27，skiko arm32 已编出，arm32 全家桶只差 skia 模块）

### 1. armv7 交叉编译环境补齐（本机 aarch64 PC 上）

- **g++ for armv7**：从 `deb.debian.org/debian/pool/main/g/gcc-14-cross/g++-14-arm-linux-gnueabihf_14.2.0-19cross1_arm64.deb` 解出 `cc1plus` + `arm-linux-gnueabihf-g++-14`，放进 `_work/noof/armv7tk/root`。之前的 `cc1plus` 是坏的（一编 C++ 就段错误），换掉后正常。
  - 运行时需要 `LD_LIBRARY_PATH=_work/noof/armv7tk/root/usr/lib/aarch64-linux-gnu`（binutils 要找 libbfd-2.44-armhf.so）。
  - wrapper：`_work/noof/armcc.sh`（C）/ `_work/noof/armcxx.sh`（C++）。
- **必须 `-D_TIME_BITS=32 -D_FILE_OFFSET_BITS=32`**：glibc 2.41 的 C++ 头默认 `_TIME_BITS=64`，会把 `fcntl/stat` 编成 `__fcntl_time64` 等 glibc 2.23 没有的符号。加了这两个宏后 arm32 产物只要 `GLIBC_2.4~2.17`。
- **libstdc++ 用 Xenial 的 GCC 5 那份**（`libstdc++-5-dev_5.3.1-14ubuntu2_armhf.deb`，`x5dev/stdcxx5_x/.../libstdc++.a`）：gcc-14 的 libstdc++.a 会引 `__isoc23_strtoul` / `__clock_gettime64`（glibc 2.38/2.34），2.23 上没有。
- **X11/GL/图形头**：从树莓派 `/usr/include` 拷的 `harfbuzz/unicode/freetype2/fontconfig/GL/X11/KHR/EGL/GLES*` 放到 `_work/noof/sysinc`，另从 Xenial 补了 `X11/extensions/Xrandr.h`（libxrandr-dev）、`Xrender.h`（libxrender-dev）。

### 2. skiko JNI 的 cpp 已经 66/66 编成 armv7 `.o`

`_work/noof/build_skiko_arm32.sh`：`skiko-0.150.1` 的 `commonMain/cpp/common` + `jvmMain/cpp/common` + `awtMain/cpp/linux`（67 个 `.cc`）。

需要改的几处（都在 arm32 上才暴露）：
1. `awtMain/cpp/include/jni_helpers.h`：`fromJavaPointer/toJavaPointer` 用的是 `reinterpret_cast<T>(uintptr_t)`，32 位下指针和被 cast 类型宽度不一致 → 报 invalid cast。改成 C 风格 `(T)(uintptr_t)(ptr)`。
2. 必须定义 `-DSK_BUILD_FOR_LINUX`（不然 `xrandr_utils.h` 整段被 `#if` 掉，display.cc 找不到 `XRRScreenResources`）和 `-D_GLIBCXX_USE_CXX11_ABI=0`（skiko 官方 Linux 也是这个 ABI）。
3. 两个同名 `stubs.cc`：`jvmMain/cpp/common/stubs.cc` 和 `awtMain/cpp/linux/stubs.cc` 覆盖成同一个 `stubs.o`。要分别编：`stubs_jvm.o`（JNI 桩）+ `stubs_linux.o`（`__warn_memset_zero_len` 弱符号）。
4. 链接时用 Xenial 的 libstdc++，`-Wl,--unresolved-symbols=ignore-all`（剩下的都是 `hb_/FT_/png_/Fc*/u_/X11` 这些运行期由设备自带 so 提供的符号）。

实测：`skiko_test_arm32c.so` 7.5MB，导出 1458 个 `Java_org_jetbrains_*` JNI 符号，GLIBC 版本最高只到 2.17（`libc.so.6` 还只有 2.4/2.7/2.17 三个版本需求）。

### 3. skia 的 arm32 静态库

- 树莓派（A+，1 核）上 `libskia.a` + `libskcms.a` 已编好（13.9MB），已拷回 `_work/noof/libskia_arm32.a`。
- **还没编完的是 skia 的模块库**：`skparagraph`、`skshaper`、`skunicode_core/icu`、`skottie`、`sksg`、`skresources`、`svg`、`jsonreader`（214 个目标，Pi 上 `ninja -j1` 在跑，日志 `~/skbuild/skia_build2.log`）。skiko 的连接 `skia` 静态库里有引用这些的地方（`SkParagraph`、`SkShaper`），所以 `libskiko-linux-arm32.so` 的最终链接要等它们出来。
- 注意 skia 在 Pi 上配的是 `skia_use_system_* = true`（用系统 harfbuzz/icu/freetype/png），和 PC 上那份 `args.gn`（`skia_use_system_* = false`）不是同一套配置，两边产物不能混用。

### 4. arm32 penhost 已能编（FBDEV 路线）

- `_work/noof/penhost_arm32`（71KB，动态，GLIBC_2.4）/ `penhost_arm32_static`（483KB，静态）。
- 编法：`bash _work/noof/armcc.sh -D_TIME_BITS=32 -O2 -o penhost_arm32 <repo>/tools/penhost/penhost.c`。
- qemu 实测 `--help` 正常（说明里参数解析 / memfd_create syscall / 无 libdrm 分支都在）。qemu-user 在这台 PC 上不能跑动态链接的 arm32 程序（主机的 16K page size，qemu 把段映射报 "failed to map segment"），要看逻辑只能编静态版：`-static` 已能做，`qemu-arm penhost_arm32_static --help` OK。
- 显示走 `--fb /dev/fb0`（读 sysfs virtual_size / bpp / stride、mmap、转置写）；**CV1826 真机还没验证**（没有机器）。

---

## 进展（2026-12-28 凌晨）：libskiko-linux-arm32.so 已链出来

绕过树莓派单核的等待：把树莓派那份 `out/arm32` 的 ninja 命令导出成文本（`ninja -t commands`），在本机 4 核上照着重放，170 个 skia 模块对象 40 分钟都编完了（skparagraph/skshaper/skunicode/skottie/sksg/skresources/svg/jsonreader/skcms）。

补的东西（详见 `tools/skiko_arm32/`）：
1. `build_skia_mod_arm32.sh`：重放 skia 模块编译（`-I sysinc` 补图形头）。
2. `build_skia_pathops_arm32.sh` + `libpathops.a`：`libskia.a` 里**没有** pathops 的对象（skia 的 libskia.a 默认不含 pathops），要单独编 32 个 `.o` 再打 `libpathops.a`。
3. `SkJpegEncoder_none.o` / `SkWebpEncoder_none.o`：arm32 没有 libjpeg-turbo/libwebp 编码器，用 skia 自带的 none 桩补 `SkJpegEncoder::Encode(GrDirectContext*, SkImage*, …)`。
4. skiko 的 `jvmMain/cpp/common` 还有子目录没被第一版脚本扫到（`shaper/ svg/ skottie/ paragraph/ impl/ sksg/ icu/ node/` 共 34 个 .cc/.cpp）→ 补编；`node/RenderNode*.jvm.cpp` 是 `.cpp` 后缀，得单独加进去。
5. 两个 shim：
   - `skiko_arm32_shim.c`：ICU 符号按 skiko 的重命名规则要 `_skiko` 后缀（`ubrk_open_skiko` 等 15 个），设备上的 ICU 是 `_72`，写转发函数补上；再补 `__libc_single_threaded`（glibc 2.32+）。
   - `time64_shim.c`：gcc-14 libstdc++ 引的 `__clock_gettime64` / `__fstat64_time64` / `__ioctl_time64` / `__isoc23_strtoul`。
6. 链接：`-Wl,--unresolved-symbols=ignore-all`；剩下的 553 个未定义符号全是运行期由设备/系统库提供的（FT_/png_/Fc/hb_/u_/X11 等），和官方 arm64 so 一样（官方 440 个）。

**结果**：`tools/skiko_arm32/libskiko-linux-arm32.so`（9.1MB）
- 导出 **1003 个 `Java_org_jetbrains_*` JNI 符号**（官方 arm64 是 1011；差的 8 个是 jvmTest 的 TestHelpers，正式不用）。
- 引用的 GLIBC 版本最高 **2.17**（CVI 的 2.23 满足）。
- NEEDED 只有 libm/libgcc_s/libc/ld-linux-armhf（和官方一样）。
- 打包成 `skiko-awt-runtime-linux-arm32-0.150.1.jar`（4.2MB）备用。

### 还差什么（CVI 上线前的最后两步）

1. **arm32 的 class 降到 JVM 17**：core/ui/desktop 现在 jvmTarget=JVM_25，arm32 的 JRE17 跑不了。
2. **arm32 包组装**：jvmhost（arm32 已有 `launcher_arm32` 410KB）+ JRE17 arm32（`_work/noof/jre17arm`，libjvm 需打 GLIBC_2.27→2.4 的 log2f 补丁）+ `libskiko-linux-arm32.so`（本次产物）+ 原版 Mindustry/RWX 的 jar 全修成 arm32（`libgles_jni.so` 等原生库也要 arm32）。
3. **CV1826 真机验证**：fbdev 显示 / `/dev/input` 触摸 / JRE17 在 glibc 2.23 上的运行，都还没验收（手里没有 CVI 机器）。

---

## 进展（2026-12-28 上午）：arm32 的 class 已降到 JVM17

- 复制 `rwx-port/cache/rwx_full` → `rwx_full_17`，把 `JVM_25` → `JVM_17`、`options.release = 25` → `17`（core/ui/desktop/mod-api/mod-tools/android）；`builtin-mods/area-control` 原来没写 jvmTarget，补了 `compilerOptions { jvmTarget.set(JVM_17) }`（不补会报 compileJava 17 与 compileKotlin 25 不一致）。
- 离线 gradle（`gradle-9.8.0`）按模块编：`:core:compileKotlin` → `:ui:compileKotlinJvm`（注意 ui 是多平台工程，任务名是 compileKotlinJvm）→ `:desktop:compileKotlin`，再 `:core:jar :mod-api:jar :ui:jvmJar :builtin-mods:area-control:jar`。
- 产物（class major 全部 61 = Java 17）：
  - core 1198 个 class、ui 173、desktop 244、mod-api 304、area-control 15
  - `core-1.2.0.jar` / `ui-jvm-1.2.0.jar` / `mod-api-1.2.0.jar` / `area-control.jar` 已按 17 重打
- 编译脚本：`tools/penhost/arm32/make_jvm17.sh`（含改目标 + 编译）。**内存必须限死**：`--no-daemon --max-workers=1 -Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=256m" -Dkotlin.compiler.execution.strategy=in-process`。不限的话 8G 的机器会被 JVM 吃掉，两次整机重启（07:17、07:29 左右），别再放开。
- arm32 launcher 也重新编了一份（用合并后 main 的 launcher 源，0.0.13 的界面）：`tools/penhost/launcher_arm32`，130KB，GLIBC_2.4/2.17。

### 还差（arm32 包组装 + 依赖库版本）

skia/skiko 的 arm32 是在树莓派上用 **系统库** 编的（`skia_use_system_freetype2/icu/harfbuzz/libpng` 都 = true），它们引用的符号版本比 Xenial（glibc 2.23）那批老库新：

| 库 | skia 期望 | Xenial 有 | 差 |
|---|---|---|---|
| ICU | 72 后缀（`ubrk_open_72` 等 36 个） | 55 | 要 shim 或自编 ICU |
| HarfBuzz | 6.0.0（44 个符号） | 1.0.1 | 缺 `hb_face_count`、`hb_font_funcs_set_nominal_glyph(s)_func`、`hb_font_funcs_set_glyph_h_advances_func`、`hb_font_set_variations` 5 个 |
| FreeType | 2.12（49 个） | 2.6.1 | 缺 12 个 COLR/变量字体 API（`FT_Get_Color_Glyph_*`、`FT_Palette_*`、`FT_Get_Transform` 等，可返回失败让 skia 走 fallback） |
| libpng | 1.6（`png_set_longjmp_fn`/`png_set_option`） | 1.2 | 缺 2 个（longjmp 那个不好 shim） |

所以下一步是：要么给这批老库写转发 shim，要么用 armv7 + glibc2.23 工具链自编这套库（freetype/harfbuzz/ICU/png）。Xenial 的 armhf 包（ICU55/HB1.0.1/FT2.6.1/png1.2/zlib）已经下到 `_work/noof/x5dev/arm32rt/`。

---

## 进展（2026-12-28 深夜）：arm32 依赖库全部自编完，真机 X7 跑通 skiko；打出了第一个 arm32 包

### 1. skia 依赖的「新符号」改成自编老库（不是打 shim）

| 库 | 做法 |
|---|---|
| HarfBuzz 6.0.0 | 用 `harfbuzz.cc` 合并源单编译成 `harfbuzz.o`（421 个导出符号），armv7 |
| FreeType 2.12.1 | meson 交叉（`armv7_cross.ini`，`-Ddefault_library=static`）→ `libfreetype.a`，264 个 FT_ 符号 |
| libpng 1.6.39 | 直接编 15 个 .c → `libpng16.a`（带 `pnglibconf.h.prebuilt`） |
| zlib 1.2.13 | Xenial 的 libz.a 不是 -fPIC（链接 shared 失败），改自编 15 个 .c → `libz.a`（`-fPIC`，gz*.c 要 `-DZ_HAVE_UNISTD_H`） |
| ICU | 不编 ICU。Xenial 的 ICU 55 只差 1 个符号，用 objcopy 把 `skia_mod_arm32/libskunicode_icu.a` 里的 `*_72` 引用全部改名为 `*_55`（36 条），再链上 `libicuuc/libicui18n/libicudata.so.55` |
| ubrk_clone | ICU55 没有（69 才有），shim 里转发到 `ubrk_safeClone_55` |
| skiko 要的 `_skiko` 后缀 ICU 符号 | shim 补 8 个（`ubrk_setUText`/`u_charDirection`/`u_hasBinaryProperty`/`u_iscntrl`/`u_ispunct`/`u_isWhitespace`/`utext_close`/`utext_openUTF8`） |
| skia 的 `XML_*`（11 个） | 链 Xenial 的 libexpat.so.1 |
| Fontconfig | 链 Xenial 的 libfontconfig.so.1.9.0 |
| GCC 运行库 | 静态 libstdc++ 会引 `arc4random`/`getentropy`（glibc 2.25+ 才有）→ shim 里用 /dev/urandom 兜底；`thread.o` 引 `__nanosleep64` → time64_shim 里转发到 nanosleep |

### 2. 补上漏编的 skiko 子目录源码（关键 bug）

`build_skiko_arm32.sh` 只扫了三个目录根下的 .cc，**漏了 `commonMain/cpp/common/node/RenderNode.cpp` 和 `RenderNodeContext.cpp`**。
结果 so 里有 27 个 `skiko::node::RenderNode::*` C++ 符号是 UNDEFINED —— 一调 Compose 的 Shadow/RenderNode 就 `NoSuchMethodError`。
补编这 2 个文件（`tools/skiko_arm32/build_skiko_sub_arm32.sh`），并把链接改成 `-Wl,--start-group ... --end-group`，UNDEFINED 的 C++ 符号从 34 → 2（只剩 2 个 `_ZGTt*` 是 C++20 sized-delete 事务克隆，weak undef，没事）。

### 3. 链接参数

```
-Wl,--version-script=skiko_arm32_exports.txt   # 只导出 Java_* / JNI_OnLoad，避免和 app 的符号打架（导出 1005 个）
-Wl,--disable-new-dtags -Wl,-rpath,'$ORIGIN'   # 用 DT_RPATH 而不是 RUNPATH：libfontconfig→freetype→png 这种传递依赖也要能在 $ORIGIN 找到
```
产物 11.6MB，1003 个 JNI 符号，GLIBC 最高 2.17。

### 4. 真机验证（X7，arm32 JRE17 + 2.23 的 ld-linux）

在 X7 上用 `/userdisk/armhf223/armlibs/lib/ld-linux-armhf.so.3 --library-path ...` 跑 JRE17 arm32 的 java，
`-Dskiko.library.path=<dir>` 指向放 skiko 的目录，能画：
`Surface.makeRasterN32Premul(960,266)` → 画矩形 + 中文文字（DroidSansFallback.ttf）→ PNG 正常出来（图见 `_work/noof/skarmtest/out3.png`），
`measureTextWidth("…你好")=217`、`families=2`，说明 HarfBuzz 排版 + FreeType 光栅 + ICU 断词都活了。
（**必须**设 `FONTCONFIG_FILE=./fonts.conf`，否则 fontconfig 报 "Cannot load default config file" 且文字不出现。）

### 5. skiko 的 Kotlin 侧要改 OsArch

skiko 原版 `hostArch` 只认 `aarch64`/`x86_64`，`os.arch=arm` 直接 `throw Error("Unknown arch arm")`。
用 kotlinc 单编一份 `OsArch_jvmKt.class`（`skiko_kpatch/`，hostArch 放宽到 arm/armv7l/armv6l/armv8l，hostId 定 `linux-arm32`），
把原 jar 里那个 class 替换掉 → `arm32jar/skiko-awt-arm32-0.150.1.jar`。`java -Dos.arch=arm` 实测 hostId=linux-arm32。

### 6. 第一个 arm32 AMR 打出来了

`tools/build_arm32_amr.py` → `dist/rwx_arm32_v0.0.14.amr`（160MB）。
内容：`of_game/bin/game_arm32`（arm32 launcher）+ 内嵌 arm32 JRE17（libjvm 打过去掉 GLIBC_2.27 的补丁）+ JVM17 的 desktop/core/mod-api/ui/area-control class + 99 个依赖 jar + `libskiko-linux-arm32.so` + X11/GL 桩 + Xenial 的 fontconfig/freetype/icu55/png12/zlib/expat/libstdc++6 + assets/fonts。
**manifest 去掉了 `gpu.gles2`**（CV1826 没 GPU，带这个会被宿主拦在能力提示页）。
launcher 里加了 `-Dskiko.library.path=<share>/lib` 和 `-Dskiko.data.path=/tmp/rwxtmp/skiko`。

**还没验的**：这个 AMR 在真机（CV1826）上的完整启动——手里没有 armv7 真机，只在 X7 上验证了 skiko+JRE17 这条路。

### 7. 清理了 15GB 磁盘

删了重复的旧 AMR（`_work/rwx-youdao-x7-v0.0.*`、`_work/mindustry-youdao-x7-v0.0.*` 各 3 个，与 `安装包/`、`rwx-port/dist/` 里同 md5）、
中间链接的 `sk_v7..v19.so`、下载的源包、已解压的 tar（gradle98.zip / JDK25 tar.gz / pen-tools-ALL.zip / rwx_full.tgz / jre17arm.tgz 等）、
`noof_branch/build/skia_arm32`（打包中转，可随时重打）、`_work/noof/skarmtest`、skiko_ext。  `df`: 5.7G → 15G 可用。

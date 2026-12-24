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

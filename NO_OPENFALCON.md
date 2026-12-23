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

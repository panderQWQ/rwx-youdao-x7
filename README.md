# 铁锈战争 · 有道词典笔 X7 移植版

> 预编译安装包（词典笔 X7）：[v0.0.0 release](https://github.com/panderQWQ/rwx-youdao-x7/releases/tag/v0.0.0)

把开源 RTS **Rusted Warfare（铁锈战争，yomi2539/RWX）** 移植到 **有道词典笔 X7**（960×266 条形屏、aarch64、Mali-G52）上的实验性工程。

## 这是什么

这不是模拟器，也不是重新实现：它跑的是**原版的 Kotlin/Java 游戏逻辑**（地图、单位、AI、寻路、网络、原版 Compose 菜单/关卡/设置界面），只是把渲染后端和宿主换成能在词典笔上跑的形式。

原始的 RWX 是纯 Java/Kotlin 应用（ dex 里没有 `.so`），渲染走 `android.graphics.Canvas` / Skia。本工程把游戏逻辑原封不动地跑在一个内嵌 JVM 里，并**新写了一个纯 GLES 渲染后端**，让画面直接由 Mali-G52 硬件绘制。

## 关键特性

- **纯 GLES2 渲染后端**（本工程的重点，`gles_backend/`）：
  - 纹理常驻 GPU 显存，只在像素 revision 变化时上传一次；
  - 顶点批处理（sprite / 线段 / 圆 / 平铺 / 文字）一次 draw call 提交；
  - 文本用 Skia 光栅化成图集后上传 GPU；
  - 画进 FBO 后 `glReadPixels` 到 OpenFalcon 的 SHM 帧缓冲，由宿主合成上屏。
- **完整原版 UI**：主菜单、关卡选择、遭遇战、多人、设置、模组等，原版 Compose 界面离屏渲染后叠加。
- **完整玩法**：原版单位、地图、AI、战役、遭遇战逻辑全部保留。
- **内嵌 JVM 宿主**（`tools/jvmhost/src/jvmhost.c`）：在 OpenFalcon `native-game-v1` 里用 JNI 创建 JVM，转发触摸/按键/帧循环。
- **完整多点触控**：整组触点快照（`tools/penprobe/PenTouch.kt`，等价 Android `processTouchSnapshot`），index 0 永远是第一个按下的手指；双指选择框以第一指为锚点，不会被第二指顶掉。
- **内置文件管理器**（`tools/penprobe/PenFilePicker.kt`）：原版桌面用 JFileChooser、安卓用 SAF，笔上两者都没有，`PlatformBridge.filePickerHost` 是 null，导致「模组 → 导入」点了没反应。这里用 Skia 自绘了一个文件浏览器（目录列表 / 上下滑 / 按扩展名过滤 / 可选当前目录），接在 `PlatformFilePickerHost` 上，也用于设置里的「外部存储目录」选择。
- **外部存储目录可用**：安卓上靠 SAF（`SafPlatformAccess` / `AndroidSafAccess`），笔上没有；`PenSafAccess` 用普通 `java.io` 实现同一套接口，设置里选完目录能真正读写（`[saflink]` 路径映射回登记的目录）。
- **系统输入法**：笔上没有软键盘，Arc/RWX 的 TextField 点上去原本打不出字；现在对话框文本框出现时写 `/tmp/pen_ime_req`，宿主用 `of_game_request_ime()` 调起 OpenFalcon 统一输入法，结果写回 `/tmp/pen_ime_res` 后回填。
- **原版声音**：桌面版走 OpenAL，笔上没有；这里自写了 Java Sound `SourceDataLine` 混音器 + jorbis 解 OGG（`PenAudio.kt` / `PenMusic.kt`），音效与音乐都走它。
- **Android GLES shim**（`gles_backend/shim/java/android/`）：`android.opengl.GLES20/GLES11Ext/Matrix/GLUtils` 与 `android.graphics.Bitmap` 的最小实现，JNI 打到真 Mali 驱动，`GLES20.nativeInit()` 自建 ES3 surfaceless 上下文。

## 实测性能

在词典笔 X7（Mali-G52，960×266）上，菜单场景实测帧率：

| 后端 | 帧率 |
|---|---|
| 原 Skia 软件渲染 | ~22 fps |
| **纯 GLES 后端** | **~55 fps** |

（用 `jvmhost` 每 120 帧打印的实测值；场景不同会有波动。）

## 目录结构

```
rwx_full/       原版 RWX 源码（core/desktop/ui/android 等模块，来自 yomi2539/RWX，未做大改）
gles_backend/   新增的纯 GLES 渲染后端
  src/io/github/rwx/gles/   GlesGraphicsEngine / GlesTexture / GlesResources / GlesShader / GlesTextRenderer
  shim/java/android/        android.opengl / android.graphics 的 JVM shim
  native/gles_jni.c         GLES20 JNI 绑定（dlsym 到真 Mali）
  gen_gles_binding.py       生成 Java shim + JNI C 的脚本
tools/
  jvmhost/src/jvmhost.c     内嵌 JVM 宿主
  penprobe/                 入口 shim（ofd.Main）与 Compose 覆盖层（PenApp / GlesProbe / SkiaProbe）
  build_skia_amr.py         AMR 打包脚本
vendor/OpenFalcon-SDK/      OpenFalcon SDK（native-game-v1 头文件）
```

## 构建

需要：aarch64 交叉编译器、JDK 25+、Gradle 9.8、OpenFalcon CLI。

```bash
# 1. 生成 GLES JNI 绑定
python3 gles_backend/gen_gles_binding.py

# 2. 编译 GLES JNI 库
aarch64-linux-gnu-gcc -shared -fPIC -O2 \
  -I$JDK/include -I$JDK/include/linux \
  -o gles_backend/build/libgles_jni.so gles_backend/native/gles_jni.c

# 3. 编译 core / desktop（Gradle）
# 4. 编译 gles Kotlin 源码 + shim + penprobe
# 5. 打包 AMR
python3 tools/build_skia_amr.py
```

具体步骤见 `cache/doc/JVM_PEN_PLAN.md`（若在打包中保留）。

## 启动器版（JRE 直接打进包）

`tools/build_launcher_amr.py` 打包的是**启动器版**：从 v0.0.0 起 **JRE 直接打进包内** `of_game/share/jre`（约 61MB），
装机即能用，不依赖联网下载、也不依赖 `/userdisk/shared/jre-pen` 是否存在。

- 启动时优先用包内 `<appdir>/of_game/share/jre`；包内没有（旧包/精简包）才回落到 `/userdisk/shared/jre-pen`。
- 包内 jre 直接用，不做 sha256 清单校验（不再需要 `jvm.sha256` / `JVM_URL`）。
- `/userdisk/shared/launcher.conf` 仍用于日志上传配置（`LOG_URL` `TOKEN` `CERT` `FEEDBACK`），首次启动从包内 `launcher.conf.default` 部署，含：
  ```
  JVM_URL=https://49.234.39.198:8443/jre-pen.tar.gz
  LOG_URL=https://49.234.39.198:8443/log
  TOKEN=<访问令牌>
  CERT=<服务器证书 PEM>
  FEEDBACK=0        # 1=用户同意上传日志；默认 0 不上传
  ```
- 本地日志 `/userdisk/shared/logs/<appid>_<日期>.log` 记录设备型号、appid、时间、事件。
- 传输用自签 HTTPS + 证书校验 + 令牌 + IP 白名单，防中间人。
- 声音：笔上没有 OpenAL，音频用自写的 Java Sound 后端（`tools/penprobe/PenAudio.kt` / `PenMusic.kt`：`SourceDataLine` 输出 + jorbis 解 OGG，44.1k 立体声混音；音乐流式解码不整首进内存）。

## 0.0.5 条形屏适配（X7P / X7P长续航 936×280、X7 960×266、P5 936×234/可见 200）

用户反馈「开始游戏在上面点不到」「看了 15 分钟动画」后针对矮屏（280px）做的修正：

- **启动器/探针不再在启动时自动查 GitHub 新版本**：原来每次进主菜单都会去 `api.github.com` 拉 releases（10s 超时），并把「发现新版本」对话框弹在被裁切的屏上。现在由 `AppOptions.autoUpdateCheck=false` 关闭自动检查（手动「检查更新」仍可用）。
- **对话框矮屏紧凑排版**：`AppDialog` 在 `maxHeight < 340dp` 时改用 12px 内边距 / 8px 间距 / 22sp 标题，按钮行始终留在屏内（原先 20px 内边距 + 28sp 标题会把正文和按钮挤出 280px 的可视区）。
- **主菜单短屏排版**：标题 88→52dp、标题字号 64→38sp、磁贴 124→104dp、底栏 64→40dp，使「关于/退出」也落在屏内（原先在屏外，点不到）。
- **战斗室「开始游戏」**：原版是个只有三角图标、没有文字的 FAB，条形屏上极难发现。改成带文字的 ExtendedFAB（文本用原版 `I18n.battleroom.start` = 开始游戏），位置右下角不变。
- **P5（936×234 画布、可见 200）再压一档**：主菜单在 `maxHeight < 250dp` 时用 dense 版（标题 24sp、磁贴 84dp、底栏 32dp）并留 36dp 底部安全区——SDK 没暴露 `display.visible_height`，只能按高度兜底。

## 运行

在笔上：

```bash
# 启用纯 GLES 后端
touch /tmp/rwx_gles
miniapp_cli install rwx_skia_v0.1.0.amr
chmod +x <installPath>/of_game/bin/game_arm64
miniapp_cli start 8001891010070006
```

不创建 `/tmp/rwx_gles` 则走原来的 Skia 软件渲染路径。

## 0.0.13 上传日志带环境信息 / 退出修复 / 分辨率自适配

- **上传日志先填问题描述**：主页点「上传日志」会先调起系统输入法让用户写一句问题（可留空，取消即跳过），再上传。
- **自动附带环境信息**：上传的日志开头自动补一段「环境信息」——应用版本、设备型号、屏幕尺寸、内核、`/userdisk` 剩余空间、
  运行环境（共享 jre-pen / 包内 JRE 及版本号）、开机时长、日志路径、用户描述。服务端的 `reason` 字段是这段描述的单行化。
- **主菜单「退出」真的退出**：以前点退出只是 `onQuit = {}`（桌面版本来关窗口），笔上进程不结束、父启动器一直等。
  现在 `onQuit` 会 `Runtime.getRuntime().halt(0)`，子进程 rc=0 → 启动器正常收尾回到桌面。
- **分辨率自适配**：Compose 覆盖层的 `Density` 改成 `画布高 / 266`（高的机型，如 X7P 936x280 → 1.053），
  dp 高度仍归一到 266 → 和 X7 完全同一套布局只是等比例放大；比 266 矮的屏（P5 936x234）保持 1.0 走矮屏紧凑排版。

## 已知问题

- 进入遭遇战/沙盒时偶发 `NullPointerException`（部分单位纹理加载时序），仍在修复中。
- GLES 后端每帧仍有一次 `glReadPixels` 读回（OpenFalcon 的 SHM 合成机制所限），未能做到完全零拷贝。
- 内存紧张时（设备仅 1GB RAM）可能出现 OOM，需注意。

## 致谢与许可

- 原版 Rusted Warfare：© Corroding Games / yomi2539/RWX，遵循其原仓库许可。
- OpenFalcon SDK：POSC-PMC/OpenFalcon-SDK。
- 本工程的 GLES 后端与移植胶水代码为实验性质，按原仓库许可使用。

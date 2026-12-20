# 音频播放、`<video>` 视频与媒体控制中心

OpenFalcon 运行时针对词典笔有限内存与「原厂固件无完整 `ffmpeg`」的真实硬件生态，提供了**全机型静态兜底的音频引擎**、**集成 `HostAudioMixer` 的 `<video>` 标签**，以及**与 SysUI 下拉控制中心双向同步的 `MediaSession` 会话体系**。

---

## 一、全机型零依赖音频播放

### 1.1 解码优先级与兜底机制

`AudioPlayerEngine`（C++ 运行时）采用四层自适应管线，所有 PCM 统一重采样为 **48 kHz 立体声 S16** 送入 `HostAudioMixer`（自动支持扬声器、有线耳机、蓝牙 A2DP 路由切换与拔出暂停）：

| 层级 | 适用音源与格式 | 外部依赖 | 特性说明 |
| :--- | :--- | :--- | :--- |
| **Tier 1：内置静态解码器（首选）** | 本地 `app://` / `data://` / `data:audio/*;base64,...` 的 **MP3 / WAV / FLAC / OGG Vorbis** | **零外部依赖**（静态链接 `miniaudio` + `stb_vorbis`） | 全机型（含原厂 R3/P5/X3S/X7P）开箱即用；内置 WSOLA 变速不变调（`0.25x ~ 4.0x`）与原位无缝 `seek` |
| **Tier 2：`media-mpv-v1` (`of-mpv-worker`)** | `.m4a` / `.aac` / `.opus` / `.mp4` 音轨及 `http(s)://` / `.m3u8` HLS 流 | `media-mpv-v1` (`libmpv 0.35.1` + `libssl3`) | 通过 `OfAudioShmRing` 零拷贝直连 `HostAudioMixer`，支持同 UUID 原位 `seek`、`setRate`、`setLoop` 与 HTTPS TLS 1.3 |
| **Tier 3：`ffmpeg` 子进程** | 未安装 `media-mpv-v1` 机型上的 `.m4a` / `.aac` / `rtsp://` | `ffmpeg` + `ffprobe` | 自动搜索 `/userdisk/openfalcon/bin/` 与 `$PATH`，支持断点重连与 `atempo` 倍速 |
| **Tier 4：`libcurl` + 内存软解** | 无 `mpv`/`ffmpeg` 的原厂固件上的 `http(s)://` MP3/WAV/OGG | 系统 `libcurl.so.4`（`dlopen`） | 自动拉取（上限 24 MB）后转交 `miniaudio` 解码，无需 `ffmpeg` CLI |

---

### 1.2 推荐使用 `@openfalcon/sdk` 的 `createAudioPlayer`

```ts
import {
  createAudioPlayer,
  updateMediaSession,
  onMediaAction,
  clearMediaSession,
} from "@openfalcon/sdk";

const player = createAudioPlayer({
  mediaSession: {
    title: "Unit 1 - Abandon",
    artist: "CET-4 高频词",
    capabilitiesMask: 63,
  },
});

player.on("loadedmetadata", ({ durationMs }) => {
  console.log("总时长(ms):", durationMs);
});
player.on("timeupdate", ({ position, durationMs }) => {
  console.log(`进度: ${position}/${durationMs}`);
});
player.on("ended", () => console.log("播放完成"));

await player.play("app://assets/pronounce.mp3");
player.setRate(1.25);
player.seek(1500);

// 响应系统下拉控制中心或耳机线控按键
onMediaAction((action, seekMs) => {
  if (action === "seek") player.seek(seekMs);
  if (action === "play") player.resume();
  if (action === "pause") player.pause();
});

// 页面销毁时务必清理
player.dispose();
onMediaAction(null);
clearMediaSession();
```

同时提供无状态快捷函数：`playAudio(srcOrOpts)`、`pauseAudio(uuid?)`、`resumeAudio(uuid?)`、`stopAudio(uuid?)`、`seekAudio(posMs, uuid?)`、`setAudioRate(rate, uuid?)`、`setAudioLoop(loop, uuid?)`、`setAudioVolume(0..1)`、`getAudioStatus()`、`onAudioTimeUpdate`、`onAudioFinished`、`onAudioError`。

---

### 1.3 Web 标准 `new Audio()` 全局兼容

QuickJS 运行时与 `falcon dev --web` 浏览器模拟器均已内置兼容标准 DOM 的全局 `Audio` 构造函数：

```ts
const audio = new Audio("app://assets/chime.wav");
audio.loop = true;
audio.playbackRate = 1.5;
audio.volume = 0.8;
audio.ontimeupdate = () => console.log(audio.currentTime, audio.duration);
await audio.play();
```

---

## 二、条形屏 `<video>` 视频组件

### 2.1 在 Vue 模板中使用 `<video>`

`<video>` 组件直接内置在渲染树中（通过 `ffmpeg` + `HostAudioMixer` 合成输出，支持纯黑圆角裁切、`poster` 静态封面与 180° 左右手握笔旋转）：

```vue
<template>
  <video
    ref="player"
    class="videoBox"
    src="app://assets/sample.mp4"
    poster="app://assets/poster.png"
    resize="contain"
    loop
    @info="onInfo"
    @position="onPosition"
    @state="onState"
    @complete="onComplete"
    @error="onError"
  />
</template>

<script lang="ts">
import type { FalconVideoElement } from "@openfalcon/sdk";

export default {
  methods: {
    start() {
      const v = this.$refs.player as FalconVideoElement;
      v.play();
    },
    pause() {
      const v = this.$refs.player as FalconVideoElement;
      v.pause(); // 原位即时暂停，无需重启解码进程
    },
    seekTo5s() {
      const v = this.$refs.player as FalconVideoElement;
      v.seekto(5); // 单位：秒
    },
  },
  beforeDestroy() {
    (this.$refs.player as FalconVideoElement | undefined)?.stop();
  },
};
</script>

<style>
.videoBox {
  width: 240spx;
  height: 120spx;
  border-radius: 10spx;
  background-color: #000000;
}
</style>
```

### 2.2 属性、Ref 方法与事件对照

- **支持属性**：`src`（支持 `app://`、`bundle://`、`data://`、`file://`、`http(s)://`）、`poster`、`autoplay`、`loop`、`muted`、`volume`（`0~1`）、`resize`（`contain` / `cover` / `stretch`）。
- **Ref 实例方法/属性**：`play(startSec?)`、`pause()`、`resume()`、`stop()`、`seekto(sec)`、`seek(sec)`、`setRate(0.5~2.0)`、`getRate()`、`currentTime`、`duration`、`paused`、`ended`、`volume`、`muted`、`loop`、`playbackRate`。
- **支持事件**（同时兼容 Falcon 与 HTML5 事件名）：
  - `@info` / `@loadedmetadata`：`{ duration, width, height }`
  - `@position` / `@timeupdate`：`{ position }`（秒）
  - `@state`：`{ state }`（`0=PENDING, 1=STOPPED, 3=PAUSE, 4=PLAYING`）
  - `@complete` / `@ended`、 `@play`、 `@pause`、 `@error`（`{ code, msg }`）

> [!TIP]
> **`<video>` 解码架构与 Flutter `media-mpv-v1` 的边界**：
> - **共享 `media-mpv-v1` 扩展包（首选）**：当 64 位设备安装了 `media-mpv-v1`（`libmpv 0.35.1` + `FFmpeg 5.1.8` `rkmpp-copy` 硬件解码），`<video>` 会自动拉起 `of-mpv-worker`，通过 `memfd` 双缓冲 BGRA 共享内存渲染帧画面，音频经 `OfAudioShmRing` 直通 `HostAudioMixer`，并支持不重启进程的原位 `seek`、倍速、`loop` 与 `libssl3` HTTPS/HLS 流。
> - **无扩展包自动兜底**：在未安装 `media-mpv-v1` 的 32 位或其他机型上自动回退至内置软解 `ffmpeg` 管线，在 `falcon dev --web` 中则直出浏览器原生 HTML5 `<video>`。
> - 若开发 B 站客户端（如 PiliPlus）或需要自定义复杂播放控件/全屏弹幕交互，仍推荐采用 **[Flutter Sidecar + `media-mpv-v1`](/advanced/flutter-and-native)**。

---

## 三、与系统媒体控制中心联动 (`MediaSession`)

只要应用调用 `createAudioPlayer`、`new Audio()` 或 `<video>`，运行时就会自动向系统上报活跃会话；下拉系统控制中心（SysUI）和耳机线控即可实时看到标题、状态与进度，并触发反向控制：

1. **上报富媒体元数据**：使用 `updateMediaSession({ title, artist, coverUri, durationMs, positionMs, playing, paused, capabilitiesMask })` 覆盖默认文件名显示。
2. **自定义线控/切歌逻辑**：注册 `onMediaAction((action, seekMs) => ...)` 处理 `"next"` / `"previous"` 等切歌指令；如果应用未自行改写播放状态，C++ 宿主与 Web 模拟器都会**自动**对正在播放的音频或 `<video>` 执行 `play` / `pause` / `stop` / `seek`。
3. **焦点与拔耳机自动暂停**：后起播的媒体会自动抢占旧焦点并暂停前者；蓝牙/有线耳机断开时触发 `handleBecomingNoisy()` 自动暂停播放。

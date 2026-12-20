# 工程结构与双入口 `.amr`

理解 OpenFalcon 应用包的物理结构，有助于你在多固件环境下定位加载、字节码与权限问题。

## `manifest.json` 规范

```json
{
  "appName": "我的应用",
  "appid": "org.openpen.myapp",
  "version": "1.0.0",
  "icon": "assets/icon.png",
  "openfalcon": {
    "runtime": "quickjs",
    "entry": "of_app/app.js",
    "minApiLevel": 2,
    "designHeight": 240,
    "openSource": true,
    "permissions": ["dev.inspector"]
  }
}
```

| 字段 | 说明 |
|---|---|
| `appid` | 唯一应用标识，切勿与原厂系统 AppID（如 `8080...`）冲突 |
| `openfalcon.minApiLevel` | `1` 为基础版；用到流式 `fetchSSE`、`SQLite`、`zip.pack`、`openIme`、`dev.inspector` 等新能力时建议设为 `2` |
| `openfalcon.designHeight` | 固定推荐 `240`（所有 `spx` 按该高度等比缩放到当前物理屏高） |
| `openfalcon.openSource` | 控制包内代码形态：`true` 保留可读 `of_app/app.js`；`false` 经 `esbuild` 混淆后通过 WASM 编译为 `BC_VERSION=5` 字节码并剥离源码 |
| `openfalcon.permissions` | 权限声明，如 `shell.launcher`、`shell.sysui`、`shell.settings`、`dev.inspector`、`pm.install` |

## 双入口 `.amr` 归档结构

`vite build` 产出的 `dist/<appid>.amr` 本质是一个无反斜杠、使用 UTF-8 路径的 ZIP 包：

```text
org.openpen.myapp.amr
├── manifest.json
├── app.js                  # 原厂固件安全兜底提示 (ES5)
├── app.js.bin              # QuickJS 2020-07-05 (BC_VERSION=1) 兜底字节码
├── index.js
├── index.js.bin
├── assets/
│   └── md-icons/*.png      # 自动抽取的 Material Symbols 图标（含 light/muted/dark 三色调）
└── of_app/
    ├── app.js              # openSource=true 时存在
    └── app.js.bin          # openSource=false 时存在 (QuickJS 2025-09-13 BC_VERSION=5, stripDebug)
```

### 为什么需要双入口？
- 当用户误在**未安装 OpenFalcon 的原厂固件**上点击该应用图标时，旧版系统内核会加载根目录的 `app.js.bin` (`BC_VERSION=1`)，安全展示「请先安装 OpenFalcon」与 `[返回桌面]` 按钮，避免白屏或闪退。
- 当运行在 **OpenFalcon Runtime (`v0.3.0`)** 时，运行时读取 `manifest.openfalcon.entry` 优先查找并加载 `of_app/app.js.bin` 或 `of_app/app.js`。

## `defineApp` 与 `definePage` 生命周期

```ts
// src/app.ts
export default defineApp({
  name: "MyApp",
  version: "1.0.0",
  pages: {
    index: async () => IndexPage,
    detail: async () => import("./pages/detail.vue"),
  },
  onLaunch({ page }) {},
  onShow({ page }) {},
  onHide() {},
  onDestroy() {},
});
```

> [!WARNING]
> **输入法触发 `onHide` 的坑**：在真机或部分固件中，拉起系统输入法（IME）会导致页面收到一次 `onHide`。因此**切勿在 `onHide` 中销毁页面核心网络会话或重置用户正在编辑的状态**；仅在 `onHide` 保存快照（如 `pageState.save()`），清理资源应放在 `beforeDestroy` / `onDestroy` 中。

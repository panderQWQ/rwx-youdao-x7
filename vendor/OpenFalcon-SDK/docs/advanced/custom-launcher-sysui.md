# 自定义桌面 Launcher 与控制中心 SysUI

OpenFalcon 通过声明式角色与粒度接管机制，允许第三方开发者编写替代桌面与下拉控制中心，且与内置兜底系统无缝协作。

## 1. 第三方桌面 (`openfalcon.role: "launcher"`)

```bash
npx falcon create my-launcher --template launcher
```

在 `manifest.json` 声明角色与权限后，构建插件会自动注入 `shell.launcher` 权限与 `props.addDesktop: false`（避免桌面图标套娃）：

```ts
import { listLauncherApps, getRunningApps, switchDesktop, openControlShade, launchMiniApp } from "@openfalcon/sdk";

const apps = listLauncherApps();        // 获取可展示的应用列表
const running = getRunningApps();       // 当前运行中应用
launchMiniApp("org.openpen.starter");   // 启动指定应用
openControlShade();                     // 拉起系统控制中心
switchDesktop("stock");                 // 一键切回原厂桌面
```

## 2. 第三方控制中心 SysUI (`openfalcon.role: "sysui"`)

```bash
npx falcon create my-sysui --template sysui
```

支持按页面粒度接管控制中心与多任务栏；**任意未声明的子页面会自动回退到内置 `openfalcon-sysui`**：

```json
{
  "openfalcon": {
    "role": "sysui",
    "permissions": ["shell.sysui"],
    "sysui": {
      "shade": "index",
      "tasks": "tasks"
    }
  }
}
```

常用控制接口：`getSystemSnapshot()`、`setWifiEnabled()`、`setBluetoothEnabled()`、`setVolume()`、`setBrightness()`、`setGripHand()`、`listNotifications()`、`dismissNotification()`、`onMediaSessionChange()`、`dispatchMediaControl()`。

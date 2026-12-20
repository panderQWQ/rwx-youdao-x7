# 开发期自检 (`dev.inspector`、`validateStripCss` & `shell.exec`)

OpenFalcon Runtime v0.4.0 内置开发者自检与受控 Shell 诊断桥接 API（适合 IDE 类 / 笔上调试器 / 自动化测试应用在设备本机运行自检）。

## 权限配置

除 `validateStripCss`（纯 JS 本地校验）外，自检类原生接口受权限守卫保护，使用前需在 `manifest.json` 声明：

```json
{
  "openfalcon": {
    "minApiLevel": 2,
    "permissions": ["dev.inspector", "pm.install"]
  }
}
```

## 核心自检接口

```ts
import {
  setVerboseLogs,
  getAppLogs,
  getAppErrors,
  inspectAppDom,
  captureViewport,
  validateStripCss,
  installAmr,
} from "@openfalcon/sdk";

// 1. 打开完整控制台日志并拉取最新 100 条
setVerboseLogs(true);
const snap = getAppLogs({ tail: 100 });
const errs = getAppErrors({ tail: 32 });

// 2. 获取实时 Flexbox DOM 树与越界节点列表（真机实测 UI 是否被裁切）
const dom = inspectAppDom();
if (dom && dom.overflowNodes && dom.overflowNodes.length > 0) {
  console.warn("存在越界元素:", dom.overflowNodes);
}

// 3. 截屏至内部可读取路径（用于预览或回传 AI 审查）
const shot = captureViewport("data://preview.png");

// 4. 离线验证 Strip CSS 合法性
const cssCheck = validateStripCss(".box { display: grid; box-shadow: 0 2px 4px #000; }");
// cssCheck.valid === false, cssCheck.issues 列出具体不支持项与行号

// 5. 静默安装本地打包好的 .amr（需要 pm.install 或 dev.inspector）
const inst = installAmr("tmp://my-built-app.amr");

// 6. Shell 命令风险分级与受控执行（需在 manifest 声明 shell.exec 权限）
import { classifyShellRisk, execShell } from "@openfalcon/sdk";
const risk = classifyShellRisk("ls -la /tmp");
if (!risk.hazardous) {
  const res = await execShell("ls -la /tmp");
  console.log(res.stdout);
}
```

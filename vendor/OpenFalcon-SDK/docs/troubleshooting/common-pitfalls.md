# 高频踩坑与真机验收清单

参考社区 `haasui-falcon-app` 经验总结，按「**症状 → 原因 → 解法与验证**」快速定位问题。

## 一、高频故障排查

### 1. 启动黑屏 / 白屏 / 部分文字不显示
- **原因**：文字直接写在 `<div>` 里而非 `<text>`；或静态 `import` 了设备不支持的 native 模块导致入口解析期直接失败；或 `openSource: false` 时手改了包内容造成路径破坏。
- **解法**：所有文本放入 `<text>`；非核心跨版本接口用 `hasCapability()` 保护；先运行 `npx falcon verify` 检查 `.amr` 双入口字节码与 POSIX `/` 路径，再用 `npx falcon logs --on && npx falcon logs --tail 50` 抓取真实报错栈。

### 2. R3 (640×172) 屏幕下半截被裁切
- **原因**：把页面单位写成了 `px`（按 P5 266px 算好后到 R3 172px 直接溢屏）；或弹窗高度高于 `210spx`；或导航栏超过 3 个 item。
- **解法**：布局与高度全量改用 **`240spx` 基准**；使用 `MdDialog`；并在 Web 模拟器切换到 `R3` 确保右上角 `越界: 0`，在真机调用 `inspectAppDom()` 验证 `overflowNodes.length === 0`。

### 3. 拉起系统输入法时把当前编辑状态清掉了
- **原因**：真机打开输入法（IME）时会触发当前页的 `onHide`。如果业务在 `onHide` 中销毁页面状态或中断请求，输入完返回画面便丢失了。
- **解法**：`onHide` 仅做 `pageState.save(...)` 状态落盘；销毁定时器/事件监听统一放到 `beforeDestroy`。优先使用 Promise 化的 `openIme()` 或 `@openfalcon/ui` 的 `MdTextField` / `MdPromptBar`。

### 4. 长异步（SSE / 请求 / 定时器）退出重进后错乱或重复回调
- **原因**：前一次进入页面的异步请求未取消，页面销毁重进后旧回调覆盖了新状态。
- **解法**：使用 `AbortController` 传入 `fetch` / `fetchSSE` / `request`，在 `beforeDestroy` 统一 `ac.abort()` 并递增页级 `generation`：

```ts
let activeGen = 0;
async function loadData() {
  const myGen = ++activeGen;
  const res = await fetchJson("/api/data", { signal: ac.signal });
  if (myGen !== activeGen) return; // 过期结果丢弃
  apply(res);
}
```

### 5. 图片显示为空白 (`0×0`)
- **原因**：`<image>` 标签未设置明确 `width` 与 `height`，或引用了 `app://assets/...` 但构建期未放入 `assets/` 目录。
- **解法**：每个 `<image>` 都明确写上 `width` / `height`（推荐 `spx`），Material Icons 请使用 `MdIcon` 或 `md:<name>` 自动打包。

---

## 二、真机发布前 6 项验收清单

1. **离线包检查**：`npx falcon verify dist/<appid>.amr` 输出 `PASSED`（确认无 Windows `\` 路径、版本号对齐）。
2. **双机型预览**：在 Web 模拟器同时切换 **`P5 (960×266 PRO)`** 与 **`R3 (640×172 LITE)`**，确认 `越界: 0` 且在 `R3` 下点击「模拟 128MB 驱逐」能恢复核心状态。
3. **两次进出测试**：真机启动应用 → 操作核心功能 → 返回桌面 → 第二次进入并操作 → 再次退出，用 `getMemoryInfo()` 与 `falcon logs --tail 50` 确认无监听泄漏与 JS 错误。
4. **IME 确认与取消**：验证 `openIme` 确认更新文本、取消保留原值，且两次连续打开不串值。
5. **左手翻转**：若目标设备支持 `hand.left`，验证 180° 翻转后布局、滚动与触控均正常。
6. **源码可见性确认**：明确 `manifest.json` 中 `openfalcon.openSource` 已设为预期值（开源 `true` 或字节码保护 `false`）。

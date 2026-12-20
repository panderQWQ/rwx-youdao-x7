# 纯黑视觉、HCT 动态配色与图标

`@openfalcon/ui` 是专为词典笔窄边框设计的 Material Design 3 组件库：根底色严格锚定 `#000000`（消除 LCD/OLED 边框割裂并降低功耗），同时用 Google 官方 `@material/material-color-utilities` HCT 色彩空间推导高对比度 Tonal 容器层级。

## HCT 动态配色 API

```ts
import { setMdPalette, setMdSeedColor, useMdColors } from "@openfalcon/ui";

// 方式 A：使用内置 4 套主题预设（"googleBlue" | "baselinePurple" | "emeraldTeal" | "warmAmber"）
setMdPalette("emeraldTeal");

// 方式 B：用任意十六进制 Seed 色实时生成完整 M3 深色/纯黑方案
setMdSeedColor("#FF5252", { name: "coral", pureBlack: true });

// 在自定义 render / 计算属性中获取当前全部色值
const colors = useMdColors();
// colors.primary, colors.onPrimary, colors.surfaceContainer, colors.surfaceContainerHigh, colors.error...
```

> `@openfalcon/vite-plugin` 已自动将 Google `material-color-utilities` 核心模块做 Tree-Shaking（仅保留 `CorePalette`/`Hct`/`TonalPalette`/`argbFromHex`），最终仅占约十余 KB。

## Material Symbols 按需自动打包

你**不需要手工下载 PNG 图标**，也无需引入几 MB 的矢量字体：

1. 直接使用 `<MdIcon name="translate" size="18spx" tone="light" />`（`tone` 可选 `"light"` / `"muted"` / `"dark"`），或在 `MdButton` / `MdNavRail` / `MdChip` 中传入 `icon="md:save"`。
2. 构建阶段，`@openfalcon/vite-plugin` 扫描项目代码里出现的所有 `md:<name>`、`<MdIcon name="..." />` 以及高级组件（`MdTopAppBar`/`MdNavRail`/`MdChip`/`MdTextField`/`MdPromptBar`/`MdCodeView`/`MdEmptyState`）内置图标，通过 `@resvg/resvg-js` 自动渲染 48×48 三色调 PNG 到 `assets/md-icons/` 并打入 `.amr`。
3. 图标命名全部使用**小写短横线**（例如 `arrow-back`、`document-scanner`、`content-copy`、`delete-outline`）。

若某图标由动态拼接字符串生成导致静态扫描不到，可在 `vite.config.ts` 手动补充预打包列表：

```ts
export default defineConfig({
  plugins: [openfalcon({ icons: ["folder-open", "wifi", "bluetooth"] })],
});
```

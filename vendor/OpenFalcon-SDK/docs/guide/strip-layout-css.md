# 【必读】240spx 与 Strip-CSS 铁律

**OpenFalcon 不是浏览器 WebView**，其渲染管线由 QuickJS DOM 桥接 + **自研轻量级 C++ Flexbox + Cairo 2D 引擎**构成。直接照搬网页 CSS（`grid`、`box-shadow`、多级复合选择器、伪类等）在构建期会收到警告并在真机静默失效。

---

## 一、`240spx` 等高坐标体系

词典笔屏幕虽宽，但**物理高度极窄**（R3 `172px`、X3S `254px`、P5/X6 Pro `266px`、X7 Pro `280px`）：

$$
\text{实际像素} = \text{数值} \times \frac{\text{当前屏幕物理高度}}{240}
$$

- 在 `designHeight = 240` 下：**整屏垂直总高度永远是 `240spx`**，不会因机型从 P5 换到 R3 就上下溢屏！
- 左右宽度在不同机型下不同：R3 约 `893spx`，X3S 约 `756spx`，P5 约 `866spx`。因此**水平方向应多用 `flex: 1` 与横向 `<scroller>`，不要写死整屏宽度如 `960spx`**。
- 运行时换算辅助函数：`spxToPx(spx)`、`pxToSpx(px)`。

---

## 二、三大内置标签铁律

| 标签 | 规则与原因 | 常见错误 |
|---|---|---|
| **`<text>`** | **所有文字必须放在 `<text>` 内**；默认随文本自然换行，可用 `lines` / `maxLines` 限制行数并配合 `text-overflow: ellipsis` | 直接把文字写在 `<div>Hello</div>` 中会导致真机文本不渲染或不可控换行 |
| **`<scroller>`** | 必须显式指定 `scrollDirection="horizontal"` 或 `"vertical"`，且外层必须有确定的宽高/主轴 `flex: 1` 约束 | 缺少方向或高度无约束，导致内容直接撑出屏幕而非滚动 |
| **`<image>`** | 必须同时给出明确的 `width` 和 `height`；支持 `resize="contain" \| "cover" \| "stretch"`，路径使用 `app://`、`data://`、`tmp://`、`https://` | 仅写 `<image src="..." />` 不设宽高将无法显示（尺寸为 `0×0`） |

---

## 三、Strip-CSS 支持白名单与边界

OpenFalcon 容器默认 **`display: flex; flex-direction: column`**（与标准浏览器默认块级排列相反！如需横向排版请显式声明 `flex-direction: row`）。

### 支持的属性全集

- **弹性布局**：`display` (`flex` / `none`)、`position` (`relative` / `absolute`)、`flex-direction` (`row` / `column`)、`flex-wrap`、`flex`、`flex-grow`、`flex-shrink`、`flex-basis`、`justify-content`、`align-items`、`align-self`、`gap`、`row-gap`、`column-gap`
- **尺寸与位置**：`width`、`height`、`min-width`、`min-height`、`max-width`、`max-height`、`left`、`top`、`right`、`bottom`、`z-index`
- **内外边距**：`padding` / `padding-top/right/bottom/left/horizontal/vertical`、`margin` / `margin-top/right/bottom/left/horizontal/vertical`
- **边框与圆角**：`border`、`border-width`、`border-top/right/bottom/left-width`、`border-color`、`border-top/bottom-color`、`border-radius`、`border-top-left-radius`、`border-top-right-radius`
- **外观与背景**：`background`、`background-color`、`background-image` (`linear-gradient(...)`)、`color`、`opacity`、`overflow` / `overflow-x` / `overflow-y`、`pointer-events`、`transform`
- **文字排版**：`font-size`、`font-weight`、`font-style`、`text-decoration`、`text-overflow`、`text-align`、`lines`、`max-lines`、`-webkit-line-clamp`、`line-height`、`letter-spacing`

### 明确不支持的特性（勿踩坑）

- ❌ **禁止**：`display: grid`、`position: fixed` / `sticky`、`box-shadow`、`backdrop-filter`、`filter`、`--css-var` 变量、`calc()`、`float`、`@media` / `@keyframes`。
- ❌ **禁止复杂选择器**：`.parent > .child`、`.btn:hover`、`.a + .b` 会被编译器忽略；**请一律使用单类名 `.my-card`（静态缓存 $O(1)$ 查找）或 `:class` / `:style` 绑定**。
- ⚠️ **单位注意**：推荐使用 `spx`（字体、组件尺寸、纵向间距）或 `px` / `%`；避免 `rem`、`em`、`vw`、`vh`。

### 验证方法：构建期 Lint + 运行期检测

1. 构建阶段 `vite-plugin` 会自动对 `<style>` 输出 `[openfalcon:css]` 警告。
2. 也可用 `@openfalcon/sdk` 的 `validateStripCss(cssText)` 对动态样式表做离线静态检查，配合真机或 Web 模拟器的 `inspectAppDom()` 检查 `overflowNodes.length === 0`。

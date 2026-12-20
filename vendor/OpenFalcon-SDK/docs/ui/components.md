# 全部 19 个条形屏组件手册

所有组件均以 `240spx` 基准排版，完全遵循 Strip-CSS 子集，可直接在 Web 模拟器与真机运行。

## 1. 骨架与导航

| 组件 | 核心 Props | 事件 / 插槽 | 使用要点 |
|---|---|---|---|
| `MdScaffold` | `padded?: boolean` *(默认 `true`)* | `#rail` 左侧栏、默认主区域 | 全屏根容器，自动横排左侧 `MdNavRail` + 右侧主体栈 |
| `MdNavRail` | `items: MdNavItem[]`、`activeKey`、`showBack` | `@change(key)` | 条形屏专用紧凑竖栏（`70spx` 宽），推荐 `<= 3` 项（超出自动开启纵向滑动） |
| `MdTopAppBar` | `title`、`subtitle` | 默认插槽放右侧 `MdChip` / `MdBadge` | 顶部栏（`40spx` 高） |
| `MdScroller` | `direction?: "horizontal" \| "vertical"` | 默认插槽 | **横向卡片流用 `"horizontal"`，列表用 `"vertical"`** |
| `MdDivider` | `vertical?: boolean` | — | `1px` `outlineVariant` 分隔线 |

## 2. 卡片、按钮与状态提示

| 组件 | 核心 Props / 变体 | 事件 | 使用要点 |
|---|---|---|---|
| `MdCard` | `variant?: "tonal" \| "elevated" \| "outlined"`、`active`、`width` | `@click` | 横向 `MdScroller` 内建议显式给 `width="236spx"` ~ `"290spx"` |
| `MdButton` | `label`、`icon`、`variant?: "filled" \| "tonal" \| "outlined" \| "text"`、`disabled` | `@click` | 标准 `36spx` 高胶囊按钮 |
| `MdIconButton` | `icon`、`variant?: "standard" \| "filled" \| "tonal" \| "outlined"`、`size` | `@click` | 圆形图标按钮 |
| `MdChip` | `label`、`icon`、`selected`、`tone?: "default" \| "primary" \| "amber" \| "danger"` | `@click` | 标签与状态筛选胶囊 |
| `MdSwitch` | `checked: boolean`、`disabled` | `@change(next)` | Material 3 开关 |
| `MdListItem` | `headline`、`supportingText`、`trailingText`、`divider` | `#leading`、`#trailing`、`@click` | 设置项与信息条目 |
| `MdLinearProgress` | `value: number` *(0..100)* | — | `6spx` 胶囊进度条 |
| `MdIcon` | `name`、`size`、`tone?: "light" \| "muted" \| "dark"` | — | 自动打包的 Material Symbol PNG 图标 |

## 3. 新增交互、代码与反馈组件 (SDK v0.3.0)

| 组件 | 核心 Props | 事件 | 说明 |
|---|---|---|---|
| `MdTextField` | `value`、`placeholder`、`label`、`inputType`、`keyboardMode`、`maxLength`、`clearable`、`readonly`、`multiline`、`disabled`、`leadingIcon` | `@input(v)`、`@change(v)`、`@submit(v)`、`@clear`、`@cancel` | 点击自动拉起 Promise `openIme`；带右侧清除按钮 (`md:close`) |
| `MdPromptBar` | `value`、`placeholder`、`streaming`、`showMic`、`showScan`、`disabled`、`keyboardMode`、`autoSubmit` | `@input(v)`、`@submit(v)`、`@stop`、`@mic`、`@scan` | 适配 AI 对话与命令行底座的 `48spx` 横向提示词栏 |
| `MdCodeView` | `code`、`language`、`filename`、`showLineNumbers`、`copyable`、`maxHeight` *(默认 `152spx`)* | `@copy(code)` | 暗黑代码阅读卡片，内置行号与「复制」剪贴板按钮 |
| `MdDialog` | `visible`、`title`、`message`、`confirmText`、`cancelText`、`showCancel`、`destructive`、`dismissOnBackdrop` | `@confirm`、`@cancel`、`@close` | 限高 `<= 210spx` 全屏居中模态框，保证 `R3 640×172` 不被裁切 |
| `MdBadge` | `label`、`count`、`max` *(默认 `99`)*、`dot`、`tone?: "primary" \| "secondary" \| "error" \| "tonal"` | — | `99+` 计数胶囊或 `8spx` 小红点 |
| `MdEmptyState` | `icon` *(默认 `"md:inbox"`)*、`title`、`subtitle`、`actionText`、`compact` | `@action` | 居中空状态/异常恢复占位，自带重连 CTA 按钮 |

### 组合示例：`MdPromptBar` + `MdCodeView` + `MdDialog`

```vue
<template>
  <MdScaffold>
    <MdCodeView filename="app.ts" :code="snippet" maxHeight="110spx" />
    <MdPromptBar :value="q" :streaming="busy" @submit="ask" @stop="stopAsk" />
    <MdDialog :visible="confirmDel" title="删除文件？" destructive @confirm="doDelete" @close="confirmDel = false" />
  </MdScaffold>
</template>
```

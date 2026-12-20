---
layout: home

hero:
  name: "OpenFalcon SDK"
  text: "词典笔条形屏应用现代开发套件"
  tagline: "TypeScript + Vue 2 SFC + Material 3 Pure-Black Strip UI · 无需 Linux 或 C++ 工具链，Windows/macOS 浏览器实时热重载预览"
  actions:
    - theme: brand
      text: 5 分钟上手 (含 Windows)
      link: /guide/getting-started
    - theme: alt
      text: 240spx 与 CSS 铁律
      link: /guide/strip-layout-css
    - theme: alt
      text: Strip UI 组件库
      link: /ui/components

features:
  - title: Windows / macOS 零门槛浏览器模拟器
    details: 内置 falcon dev --web 条形屏模拟器，1:1 还原 R3/X3S/P5/X6P/X7P 屏幕比例、180° 握笔翻转、虚拟输入法、SQLite 事务与 DOM 越界高亮。
  - title: Pure-Black Material 3 + 240spx 等高适配
    details: 19 个针对词典笔窄边框定制的纯黑组件，基于 Google HCT 动态取色与 240spx 等高标尺，一套代码无痛覆盖 172px ~ 280px 全系列设备。
  - title: 完整 Runtime v0.3.0 & Web 标准底座
    details: 原生支持流式 fetch / fetchSSE、AbortController、SQLite3 事务、ZIP 打包、跨应用 Intent、storage://、2D 游戏与原生 C/C++ native-game-v1 子引擎。
  - title: 双入口 .amr 打包 + AI Skill 同源
    details: WASM 版 QuickJS 编译 BC_VERSION=5 字节码（防反编译可选）并注入原厂 BC1 兜底提示，同时提供官方 AI Skill 与 /llms-full.txt。
---

## 五行命令启动你的第一个词典笔应用

```bash
# 1. 创建新项目（支持 app / 2d-game / native-game / launcher / sysui）
npx falcon create my-pen-app

# 2. 启动浏览器条形屏模拟器（Windows / macOS / Linux 均可直接预览与热重载）
cd my-pen-app && npx falcon dev --web --profile p5

# 3. 打包并离线校验 .amr 双入口归档
npx falcon build && npx falcon verify

# 4. 连接词典笔一键推包、拉起并查看日志
npx falcon run && npx falcon logs --tail 30
```

## 交互预览示例（等比 240spx 条形屏容器）

<StripPreview label="Youdao P5 / X6 Pro" :width="960" :height="266">
  <div style="display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:12px;">
    <div style="display:flex;flex-direction:column;gap:4px;">
      <div style="font-size:18px;font-weight:700;color:#ffffff;">OpenFalcon Strip UI v0.4</div>
      <div style="font-size:12px;color:#9aa0a6;">Pure-Black #000000 · Flex 默认纵向 · 所有高度按 240spx 等比映射</div>
    </div>
    <div style="padding:6px 14px;border-radius:999px;background:#1a73e8;color:#fff;font-size:12px;font-weight:600;">API Level 3</div>
  </div>
</StripPreview>

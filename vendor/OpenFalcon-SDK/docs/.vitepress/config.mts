// SPDX-License-Identifier: MIT
import { defineConfig } from "vitepress";

export default defineConfig({
  lang: "zh-CN",
  title: "OpenFalcon 开发文档",
  description: "面向词典笔 240p 条形屏的 OpenFalcon TypeScript SDK、Strip UI 与运行时开发指南",
  base: process.env.VITEPRESS_BASE || "/OpenFalcon-SDK/",
  appearance: "force-dark",
  lastUpdated: true,

  head: [
    ["meta", { name: "theme-color", content: "#000000" }],
  ],

  themeConfig: {
    siteTitle: "OpenFalcon SDK",
    search: {
      provider: "local",
      options: {
        translations: {
          button: { buttonText: "搜索文档", buttonAriaLabel: "搜索文档" },
          modal: {
            noResultsText: "未找到相关结果",
            resetButtonTitle: "清除查询",
            footer: { selectText: "选择", navigateText: "切换", closeText: "关闭" },
          },
        },
      },
    },

    nav: [
      { text: "开发指南", link: "/guide/getting-started" },
      { text: "Strip UI", link: "/ui/components" },
      { text: "API 手册", link: "/api/web-globals" },
      { text: "进阶与底层", link: "/advanced/custom-launcher-sysui" },
      { text: "排障与 AI Skill", link: "/troubleshooting/common-pitfalls" },
    ],

    sidebar: [
      {
        text: "入门与核心机制",
        items: [
          { text: "环境搭建 (Windows / macOS / Linux)", link: "/guide/getting-started" },
          { text: "开发第一个条形屏应用", link: "/guide/first-app" },
          { text: "工程结构与双入口 .amr", link: "/guide/architecture" },
          { text: "【必读】240spx 与 Strip-CSS 铁律", link: "/guide/strip-layout-css" },
          { text: "虚拟存储与 128MB 状态恢复", link: "/guide/storage-and-state" },
          { text: "多机型适配 (R3 / X5 / X3S / P5 / X6P / X7P)", link: "/guide/multi-device" },
        ],
      },
      {
        text: "Strip UI (Material 3 Pure-Black)",
        items: [
          { text: "纯黑视觉、HCT 动态配色与图标", link: "/ui/theming-icons" },
          { text: "全部 19 个条形屏组件手册", link: "/ui/components" },
        ],
      },
      {
        text: "SDK 与运行时 API (v0.4.0 / API 3)",
        items: [
          { text: "Web 标准全局能力 (fetch / Abort / Crypto)", link: "/api/web-globals" },
          { text: "网络流式 SSE、文件下载与 AI 扫描", link: "/api/net-and-ai" },
          { text: "音频播放、<video> 与媒体控制中心", link: "/api/media-audio-video" },
          { text: "跨应用 Intent 与 storage:// 公共存储", link: "/api/intents-and-storage" },
          { text: "文件系统、KV 偏好设置、SQLite 与 ZIP", link: "/api/data-sqlite-zip" },
          { text: "常亮锁、IME、内存、剪贴板、广播与通知", link: "/api/device-system" },
          { text: "开发期自检 (DOM 越界 / 截屏 / 日志)", link: "/api/dev-inspector" },
        ],
      },
      {
        text: "进阶开发",
        items: [
          { text: "自定义桌面 Launcher 与控制中心 SysUI", link: "/advanced/custom-launcher-sysui" },
          { text: "条形屏 2D 与原生 C/C++ 游戏", link: "/advanced/game-development" },
          { text: "Flutter Sidecar 与原生 C/C++ JSAPI", link: "/advanced/flutter-and-native" },
        ],
      },
      {
        text: "排障、验收与 AI 协同",
        items: [
          { text: "高频踩坑与真机验收清单", link: "/troubleshooting/common-pitfalls" },
          { text: "使用官方 AI Skill 与 llms.txt", link: "/troubleshooting/ai-skill" },
        ],
      },
    ],

    socialLinks: [
      { icon: "github", link: "https://github.com/POSC-PMC/OpenFalcon-SDK" },
    ],

    docFooter: {
      prev: "上一篇",
      next: "下一篇",
    },
    outline: {
      level: [2, 3],
      label: "本页目录",
    },
  },
});

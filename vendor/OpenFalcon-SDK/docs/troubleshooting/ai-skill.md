# 使用官方 AI Skill 与 `llms.txt`

OpenFalcon SDK 官方维护了一套直接面向 AI 编程助手（Antigravity、Claude Code、Codex、Cursor 等）的 Skill 规范与标准 `llms.txt` 上下文文件，让 AI 从第一行代码就遵守 `240spx`、Strip-CSS 白名单和 128MB 状态快照规范。

## 安装官方 Skill (`openfalcon-app`)

Skill 源码位于本仓库的 `skills/openfalcon-app/SKILL.md`。可使用 Skills CLI 直接安装到你的 AI 工具：

```bash
npx skills add POSC-PMC/OpenFalcon-SDK
```

安装后即可在对话中直接下达需求，例如：

> 使用 `$openfalcon-app` 创建一个极简词典笔错题记录应用：用 `MdScaffold` + `MdTextField` + `openDatabase` 持久化到本地 `data://mistakes.db`，适配 `R3 (640×172)` 与 `P5 (960×266)`。

## 在线文档投喂（`/llms.txt` 与 `/llms-full.txt`）

本站每次构建都会自动生成两个面向大模型的纯文本文件：
- **目录索引**：`/llms.txt`（所有文档章节与主题概览）
- **完整全量上下文**：`/llms-full.txt`（包含全部 API 手册、组件 Props、Strip-CSS 规则与排障经验，可直接粘贴或挂载到任意 AI 工具作为知识库）

如需在本地更新文档并重新生成这两个文件：

```bash
pnpm docs:gen-llms
pnpm docs:build
```

# 开发第一个条形屏应用

本节带你用最小步骤走通：**创建项目 → 浏览器实时预览 → 离线校验 `.amr` → 推送真机运行**。

## 1. 创建项目

使用内置脚手架创建标准 Strip 应用（也可在内部工作区创建）：

```bash
npx falcon create my-first-app --name "我的首个应用" --appid org.openpen.firstapp --open-source
cd my-first-app
npm install
```

脚手架还内置另外两种系统扩展角色模板：
- `--template launcher`：第三方自定义桌面（`openfalcon.role: "launcher"`）
- `--template sysui`：第三方控制中心与通知面板（`openfalcon.role: "sysui"`）

生成的标准目录如下：

```text
my-first-app/
├── manifest.json          # AppID、版本号、最小 API 等级与权限声明
├── package.json
├── tsconfig.json
├── vite.config.ts         # 已启用 openfalcon() Vite 插件
└── src/
    ├── app.ts             # defineApp() 入口与页面注册表
    ├── env.d.ts
    └── pages/
        └── index.vue      # Vue 2 单文件组件（TS + Strip-CSS）
```

## 2. 启动 Web 条形屏模拟器（推荐日常开发使用）

```bash
npx falcon dev --web --profile p5
```

浏览器将自动打开 **OpenFalcon Web 模拟器**，提供与真机对齐的实时反馈：
- **多机型切换**：在顶部一键切换 `R3 (640×172 Lite)`、`X3S (800×254)`、`P5 / X6 Pro (960×266)`、`X7 Pro (936×280)`，实时重算 `240spx` 与 `getRuntimeInfo()`；
- **180° 握笔翻转**：模拟左手/右手模式整屏旋转；
- **DOM 越界检测**：自动标出超出逻辑视口（且不在可滚动 `<scroller>` 内部）的节点；
- **虚拟交互**：内置 `Promise openIme` 输入法弹窗、笔尖 OCR 扫描输入与 **128MB Lite 后台驱逐模拟**；
- **保存即刷新**：修改 `src/pages/index.vue` 后，Vite 毫秒级重编并触发浏览器 SSE 热重载。

## 3. 编写页面示例

```vue
<template>
  <MdScaffold>
    <MdTopAppBar title="Hello OpenFalcon" :subtitle="modelBadge">
      <MdChip :label="tierLabel" tone="primary" />
    </MdTopAppBar>

    <MdScroller direction="horizontal">
      <MdCard variant="tonal" width="260spx">
        <MdTextField :value="word" placeholder="点此输入单词" @input="onWord" />
        <MdButton label="写入本地 KV" icon="md:save" @click="saveWord" />
      </MdCard>
    </MdScroller>
  </MdScaffold>
</template>

<script lang="ts">
import { definePage, getRuntimeInfo, kvGet, kvSet, toast } from "@openfalcon/sdk";
import { MdButton, MdCard, MdChip, MdScaffold, MdScroller, MdTextField, MdTopAppBar } from "@openfalcon/ui";

export default definePage({
  components: { MdScaffold, MdTopAppBar, MdChip, MdScroller, MdCard, MdTextField, MdButton },
  data() {
    const rt = getRuntimeInfo();
    return {
      word: kvGet("last_word") || "",
      modelBadge: rt.shortModel,
      tierLabel: `${rt.tier.toUpperCase()} · API ${rt.apiLevel}`,
    };
  },
  methods: {
    onWord(val: string) { this.word = val; },
    saveWord() {
      kvSet("last_word", this.word);
      toast(`已保存: ${this.word}`);
    },
  },
});
</script>
```

## 4. 构建与离线检查 `.amr`

```bash
# 编译 TS / .vue 并打包 dist/<appid>.amr
npx falcon build

# 离线检查清单、双入口字节码与路径规范（无需连接真机）
npx falcon verify
```

> [!IMPORTANT]
> **常见失误**：不要在未经过 `falcon verify` 的情况下直接分发手动 `zip` 压缩出来的 `.amr`。Windows 下手动脚本容易把 `\` 反斜杠写入 ZIP 路径条目，导致 Linux 固件解析失败；使用内置的 `falcon build` / `falcon pack` 才能保证 POSIX `/` 路径和双入口字节码完整。

## 5. 一键推包到词典笔运行与热重载

连接 P5 / X3S 后：

```bash
# 构建 -> 校验 -> adb push 安装 -> 显式启动首页
npx falcon run

# 或者进入 ADB 监听模式：每次修改代码保存后自动打包、推送并重启笔端应用
npx falcon dev --adb

# 开启/查看设备端 JS 控制台日志
npx falcon logs --on
npx falcon logs --tail 50
```

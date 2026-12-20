# 虚拟存储与 128MB 状态恢复

OpenFalcon 将每个 MiniApp 的文件系统严格隔离在沙箱内，禁止使用宿主绝对路径（如 `/etc/...`、`/userdisk/...`），统一通过虚拟协议访问。

## 四大虚拟 URI 协议

| 协议 | 生命周期与读写性 | 典型用途 |
|---|---|---|
| `app://` | **只读**，打包进 `.amr` 随包分发 | 静态图标、内置 SQLite 词库、预设 JSON |
| `data://` | **持久化私有目录**（卸载时清理） | 用户设置、本地 SQLite 数据库、下载缓存 |
| `tmp://` | **临时缓存目录** | 截屏临时文件、`definePageState` 页面快照、流式解压暂存 |
| `shared://` | 跨应用共享区域 | 导出共享文件（如日志/作品文件） |

可使用 `joinPath`、`dirname`、`basename`、`extname` 纯函数安全拼接，路径会保留 `data://` 等协议头：

```ts
import { joinPath, writeTextSync } from "@openfalcon/sdk";

const logUri = joinPath("data://logs", "run.txt"); // "data://logs/run.txt"
writeTextSync(logUri, "ok\n");
```

## 128 MB Lite 设备后台驱逐与 `definePageState`

### 现象与边界
- **Pro 设备（1 GB RAM，如 P5 / X3S / X6 Pro / X7 Pro）**：`maxIdleBackgroundApps > 0`，切到控制中心或其他应用后，你的页面会保留在后台内存中。
- **Lite 设备（128 MB RAM，如 R3）**：`maxIdleBackgroundApps === 0`，为防止 OOM，用户一旦返回桌面或切换其他应用，你的 JS 进程会立即被回收；下次点开时进程重新冷启动。

### 实现方法：用 `definePageState` 做跨等级透明恢复

```ts
import { definePage, definePageState } from "@openfalcon/sdk";

const pageState = definePageState("reader-index", {
  activeTab: "word",
  scrollOffset: 0,
  keyword: "",
});

export default definePage({
  data() {
    return {
      ...pageState.load(), // 若刚被 Lite 驱逐过，自动从 tmp:// 还原
    };
  },
  onHide() {
    pageState.save({
      activeTab: this.activeTab,
      scrollOffset: this.scrollOffset,
      keyword: this.keyword,
    });
  },
  methods: {
    setTab(tab: string) {
      this.activeTab = tab;
      pageState.save({ activeTab: this.activeTab, scrollOffset: this.scrollOffset, keyword: this.keyword });
    },
  },
});
```

### 验证方法
在 **Web 模拟器** 中将机型切到 **Youdao R3 (640×172 · LITE)**，操作页面改变状态后，点击顶部工具栏的 **「模拟 128MB 驱逐」**，验证页面销毁后重新挂载能否瞬间恢复 `activeTab` 与输入内容。

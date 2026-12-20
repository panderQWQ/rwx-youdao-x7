# 跨应用调用 (Intent) 与 `storage://` 公共存储

OpenFalcon v0.4.0（API Level 3）引入了轻量级 **跨应用 Intent 路由、`storage://` 公共用户盘、以及 `grant://` 可持久化文件能力令牌**，使「文件管理器 → 阅读器/编辑器/播放器」「IDE → 文件选择器」等生态协作无需硬编码包名或全量拷贝大文件即可无缝互通。

---

## 一、`storage://` 公共用户盘（MTP 直通与书架持久化）

### 1.1 协议对比

| 虚拟协议 | 对应路径（真机） | 跨应用可见 | 重启持久化 | 系统保护与隔离 |
| :--- | :--- | :---: | :---: | :--- |
| **`storage://`** | `/userdisk/`（原厂 MTP 根目录） | 是 | 永久有效 | 自动屏蔽 `openfalcon`、`miniapp`、`.*` 等系统/沙箱目录，防止越权读他应用私有数据 |
| **`shared://`** | `/userdisk/shared/` | 是 | 永久有效 | 所有应用共享交换目录（仍推荐用 `storage://Documents/`、`storage://Books/` 等方便用户电脑 MTP 直接拷入） |
| **`data://`** | 应用私有沙箱数据区 | 否 | 永久有效 | 仅本应用或通过 `grant://` 授权访问 |
| **`tmp://`** | `/tmp/of_tmp/<appid>/` | 否 | 重启清理 | 临时缓存区 |
| **`grant://`** | `<token>/<filename>` 能力句柄 | 仅授权目标 | 需 `persistUriPermission` | 由宿主校验调用方 `appid` 并代理只读/读写访问 |

> [!TIP]
> 用户通过电脑 MTP 拷贝小说到词典笔的 `Documents/三体.txt` 后，在文件管理器和阅读器中的标准规范 URI 永远是 **`storage://Documents/三体.txt`**。即使从文件路径 `/userdisk/Documents/...` 传给 `openWith()`，运行时也会自动归一化为 `storage://Documents/...`，保证书架记录与直接扫码/扫描导书**唯一去重、重启直接续读**。

---

## 二、声明接收能力（`manifest.json` `openfalcon.intents`）

若你的阅读器、编辑器或播放器希望被文件管理器等应用发现并打开对应文件，请在工程根目录的 `manifest.json` 中声明 `openfalcon.intents`：

```json
{
  "appName": "笔上阅读",
  "appid": "org.openpen.reader",
  "version": "1.0.0",
  "openfalcon": {
    "minApiLevel": 3,
    "intents": [
      {
        "actions": ["view", "edit"],
        "extensions": [".txt", ".md", ".epub", ".log"],
        "mimeTypes": ["text/*"],
        "page": "reader",
        "label": "条形屏阅读",
        "priority": 10
      }
    ]
  }
}
```

- `actions`：常见约定为 `"view"`（查看/阅读/播放）、`"edit"`（编辑）、`"pick"`（作为文件选择器返回所选文件）、`"share"`（接收分享内容）。
- `extensions` / `mimeTypes` / `schemes`：按扩展名、MIME（支持 `text/*` 通配）或自定义协议（如 `"book"`）匹配。
- `page`：冷启动或后台热唤醒时自动跳转的目标页面名（默认 `"index"`）。

---

## 三、发起端与接收端 API（`@openfalcon/sdk`）

### 3.1 文件管理器：打开文件 (`openWith`)

```ts
import { openWith, canOpenWith, toast } from "@openfalcon/sdk";

const uri = "storage://Documents/三体.txt";

if (!canOpenWith(uri)) {
  toast("未安装可打开 .txt 的应用");
} else {
  const res = await openWith(uri, {
    title: "三体.txt",
    preferChooser: false, // 长按“打开方式...”时设为 true 强制弹出条形屏选择器
  });
  if (!res.ok && !res.canceled) {
    toast(`打开失败: ${res.code}`);
  }
}
```

- **0 个匹配应用**：返回 `{ ok: false, code: "NO_HANDLER" }` 并可选提示。
- **1 个匹配应用**（或用户曾勾选 `[✓ 始终]` 默认应用）：零弹窗直接拉起。
- **多个匹配应用**：宿主 `WlCairoWindow` 原生弹出纯黑 M3 **条形屏“打开方式”选择器浮层**（无需销毁调用方 DOM，取消 0 开销返回）。

### 3.2 阅读器 / 编辑器：接收 Intent (`onIntent`) 与大文件分片续读

```ts
import {
  onIntent,
  persistUriPermission,
  readRangeSync,
  sha256,
  statSync,
} from "@openfalcon/sdk";

// 注册后若当前应用是携 Intent 冷启动的，会立即同步触发一次；后台热唤醒时再次触发
const offIntent = onIntent((intent) => {
  if (intent.action !== "view" || !intent.uri) return;

  // 若来自其他应用的私有 data://，调用一次即可跨重启保留访问权
  if (intent.uriScope === "grant") {
    persistUriPermission(intent.uri);
  }

  // 1. 计算头部 4KB 指纹 + 文件大小，即使 MTP 改名/挪目录也能找回阅读进度
  const st = statSync(intent.uri);
  const headBytes = readRangeSync(intent.uri, { offset: 0, length: 4096 });
  const bookKey = `${st?.size ?? 0}_${sha256(headBytes)}`;

  // 2. 分片按 byteOffset 懒加载正文（16 KB），避免十几 MB TXT 撑爆 QuickJS 内存
  const savedOffset = loadSavedOffsetFromSqlite(bookKey);
  const chunk = readRangeSync(intent.uri, { offset: savedOffset, length: 16384 });
  renderPage(new TextDecoder("utf-8").decode(chunk));
});
```

也可以在入口 `defineApp({ onIntent(intent) { ... } })` 中统一监听，或使用 `getLaunchIntent()` 主动查询。

### 3.3 双向回传：调用文件选择器 (`pickFile` & `finishIntent`)

1. **发起方（如笔上 IDE / 笔记应用）**：
   ```ts
   import { pickFile, readText } from "@openfalcon/sdk";

   const picked = await pickFile({ extensions: [".md", ".txt", ".js"] });
   if (picked.ok && picked.uri) {
     const text = await readText(picked.uri);
   }
   ```
   若用户在文件管理器内未选文件直接按物理返回键退出，Promise 会自动解析为 `{ ok: false, canceled: true, code: "CANCELED" }`。

2. **文件选择器实现方**（`manifest.json` 声明 `actions: ["pick"]`）：
   ```ts
   import { finishIntent } from "@openfalcon/sdk";

   function onUserSelectFile(fileUri: string) {
     // 宿主会自动将选中文件（包括 data:// 私有文件）对调用方签发 grant:// 并切回源应用
     finishIntent({ ok: true, uri: fileUri });
   }
   ```

---

## 四、Web 条形屏模拟器联调

执行 `npx falcon dev --web --profile p5` 后，顶部工具栏内置 **「模拟打开文档(Intent)」** 按钮：

- 可直接向当前调试应用注入公共盘文档 `storage://Documents/sample-novel.txt` 的 `view` Intent；
- 当应用发起 `pickFile()` 时，模拟器会自动拉起浏览器的文件选择对话框，选中的本地文件会写入模拟器的 `storage://Documents/` 并回传给应用，无需多应用真机即可测通全部逻辑。

# 文件系统、KV 偏好设置、SQLite 与 ZIP

## 1. 虚拟文件系统 (`fs`)

支持同步/异步读写文本与二进制 `Uint8Array`、区间定位读写、复制重命名及剩余空间查询：

```ts
import {
  mkdirSync,
  writeBytesSync,
  readBytesSync,
  writeTextSync,
  appendTextSync,
  writeRangeSync,
  readRangeSync,
  copyFileSync,
  renameSync,
  listDirSync,
  statSync,
  getStorageSpace,
  removeSync,
} from "@openfalcon/sdk";

mkdirSync("data://cache", true);
writeBytesSync("data://cache/bin.dat", new Uint8Array([1, 2, 3, 4]));
writeRangeSync("data://cache/bin.dat", new Uint8Array([99]), 2);
const slice = readRangeSync("data://cache/bin.dat", { offset: 1, length: 3 });

const space = getStorageSpace("data://"); // { totalBytes, freeBytes, availableBytes, usedBytes }
```

## 2. KV 存储与 `createPreferences`

除原有的 `kvGet` / `kvSet` / `kvGetJson` / `kvSetJson` / `kvRemove` 外，新增枚举与批量清理（`kvKeys`、`kvHas`、`kvClear`）及 Android `SharedPreferences` 风格的命名空间封装：

```ts
import { createPreferences } from "@openfalcon/sdk";

const settings = createPreferences("editor");
settings.set("fontSize", "15");
settings.setJson("recentFiles", ["app.ts", "index.vue"]);
const files = settings.getJson<string[]>("recentFiles", []);
```

## 3. SQLite 关系数据库 (`openDatabase`)

基于设备原生 `libsqlite3.so`（动态 `dlopen`，无额外包体积开销），支持位置参数 `?`、命名参数 `:name`/`@name`/`$name` 以及**带嵌套 `SAVEPOINT` 的自动回滚事务**：

```ts
import { openDatabase } from "@openfalcon/sdk";

const db = openDatabase("data://notes.db");
db.exec("CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT, score REAL);");

const res = db.run("INSERT INTO notes (title, score) VALUES (?, ?)", ["单词卡", 9.5]);

// 事务块内抛异常会自动 ROLLBACK
db.transaction((tx) => {
  tx.run("INSERT INTO notes (title, score) VALUES (:t, :s)", { t: "语法", s: 8.0 });
});

const list = db.all<{ id: number; title: string }>("SELECT id, title FROM notes ORDER BY id DESC");
db.close();
```

## 4. ZIP 打包与清单 (`zip`)

```ts
import { packDir, listZip, extractZip } from "@openfalcon/sdk";

const packed = await packDir("data://workspace", "tmp://workspace.zip");
// { ok: true, path, entries, bytesWritten }

const items = await listZip("tmp://workspace.zip");
await extractZip("tmp://workspace.zip", "data://restored");
```

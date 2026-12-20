# 常亮锁、IME、内存、剪贴板、广播与通知

## 1. 屏幕常亮锁 (`setKeepScreenOn` / `isKeepScreenOn`)

适用于长时间阅读、代码终端、音乐歌词或连续语音对话场景：

```ts
import { setKeepScreenOn, isKeepScreenOn } from "@openfalcon/sdk";

setKeepScreenOn(true);
// 当应用切回后台或销毁时，OpenFalcon 运行时会自动释放该应用的常亮锁，防止误耗电。
```

## 2. Promise 化系统输入法 (`openIme`)

无需再手写 `UUID` 与 `textEditFinished` 全局事件匹配状态机：

```ts
import { openIme } from "@openfalcon/sdk";

const res = await openIme({
  text: currentKeyword,
  placeholder: "输入关键词...",
  inputType: "text",       // text | number | password | email | url
  keyboardMode: "pinyin26", // default | pinyin9 | pinyin26
  maxLength: 120,
});
if (res.confirmed) {
  applyKeyword(res.text);
}
```

## 3. 内存诊断 (`getMemoryInfo`) 与安全哈希 (`crypto`)

```ts
import { getMemoryInfo, md5, sha1, sha256, hmacSha256, createHash, randomBytes, randomUUID } from "@openfalcon/sdk";

const mem = getMemoryInfo();
// mem.jsHeapUsedBytes, mem.jsHeapLimitBytes, mem.processRssBytes, mem.systemAvailableBytes, mem.deviceRamMb

const hex = sha256("abc");
const sig = hmacSha256("secret", "payload");
const uid = randomUUID();
```

## 4. 剪贴板 (`clipboard`) 与事件总线 / 跨应用广播 (`events`)

```ts
import {
  getClipboardText,
  setClipboardText,
  createEventBus,
  emitBroadcast,
  onBroadcast,
} from "@openfalcon/sdk";

await setClipboardText("copied text");
const txt = await getClipboardText();

// 应用内类型安全 EventBus
const bus = createEventBus<{ saved: { file: string } }>();
const offBus = bus.on("saved", (p) => console.log(p.file));
bus.emit("saved", { file: "app.ts" });

// 跨运行中应用的广播通道
const offBc = onBroadcast("org.openpen.THEME_CHANGED", (msg) => {
  console.log("From:", msg.senderAppId, msg.payload);
});
emitBroadcast("org.openpen.THEME_CHANGED", { palette: "emeraldTeal" });
```

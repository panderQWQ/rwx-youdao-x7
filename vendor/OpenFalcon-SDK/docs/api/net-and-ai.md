# 网络流式 SSE、文件下载与 AI 扫描

## 1. HTTP 请求与二进制 (`@openfalcon/sdk`)

```ts
import { request, httpGet, httpPost, fetchJson } from "@openfalcon/sdk";

// JSON 自动解析
const data = await fetchJson<{ version: string }>("https://api.example.com/info");

// 二进制收发（支持 AbortSignal）
const ac = new AbortController();
const binRes = await request<ArrayBuffer>({
  url: "https://api.example.com/blob",
  method: "POST",
  data: new Uint8Array([1, 2, 3]),
  responseType: "arraybuffer",
  signal: ac.signal,
});
```

## 2. 流式 SSE (`fetchSSE` / `httpStream`)

内置完整 SSE 解析器：底层强制 `binary: true` 传输原始 `ArrayBuffer` 再经 `TextDecoder({ stream: true })` 拼接多字节汉字与 Emoji，支持 `event:`、`id:`、`retry:`、多行 `data:` 与 `[DONE]` 终止符，以及随时通过 `AbortController` 立即打断流式响应：

```ts
import { fetchSSE } from "@openfalcon/sdk";

const ac = new AbortController();

await fetchSSE({
  url: "https://api.openai.com/v1/chat/completions",
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: "Bearer xxx",
  },
  body: { model: "gpt-4o-mini", stream: true, messages: [{ role: "user", content: "hi" }] },
  signal: ac.signal,
  onOpen: (status) => console.log("Connected:", status),
  onEvent: (ev) => {
    // ev.event ("message" | "delta" ...), ev.data, ev.id
    console.log(ev.data);
  },
  onDone: () => console.log("Stream finished"),
  onError: (err) => console.error("Stream failed:", err.message),
});
```

## 3. 大文件流式下载 (`downloadToFile`)

直接由原生层写入临时 `.part` 并校验 `Content-Length` 后原子替换目标路径（不会把大文件整个塞进 JS 堆内存）：

```ts
import { downloadToFile, hashFile } from "@openfalcon/sdk";

const dl = await downloadToFile({
  url: "https://example.com/model.bin",
  destUri: "data://models/model.bin",
  onProgress: ({ downloadedBytes, totalBytes }) => {
    console.log(downloadedBytes, totalBytes);
  },
});

if (dl.ok) {
  const sha = await hashFile("data://models/model.bin", "sha256");
}
```

## 4. 词典笔扫描头 OCR 与语音 ASR (`onScanResult` / `asr`)

```ts
import { onScanResult } from "@openfalcon/sdk";

const stopListen = onScanResult((ev) => {
  console.log("扫描文本:", ev.text);
});

// 务必在 beforeDestroy 中解绑，防止页面销毁后继续派发！
```

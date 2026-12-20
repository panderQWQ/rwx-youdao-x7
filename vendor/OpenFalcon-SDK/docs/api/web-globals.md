# Web 标准全局能力 (`v0.3.0`)

为了让浏览器生态脚本与第三方 SDK 无需大量魔改即可运行在 OpenFalcon QuickJS 运行时上，`jsfm_bootstrap.h` 预置了以下 Web 标准全局 API（无需额外 `import`）。

> [!NOTE]
> 在 `@openfalcon/sdk` 默认 tsconfig（`lib: ["ES2022"]`）下，若项目未引入 `"DOM"` 类型库，可在 TS 中使用 `(globalThis as any).fetch` 或自行添加 `lib: ["ES2022", "DOM"]`。

## 1. 流式 `fetch` + `AbortController` + `Headers`

支持完整流式读取 `response.body.getReader()`、`response.arrayBuffer()`、`response.bytes()`、`response.text()`、`response.json()` 以及 `AbortSignal` 取消正在进行中的原生 `libcurl` 请求：

```ts
const ac = new AbortController();
setTimeout(() => ac.abort("timeout"), 5000);

const res = await fetch("https://example.com/stream", {
  method: "POST",
  headers: new Headers({ "Content-Type": "application/json" }),
  body: JSON.stringify({ prompt: "hello" }),
  signal: ac.signal,
});

const reader = res.body.getReader();
const decoder = new TextDecoder("utf-8");
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  const text = decoder.decode(value, { stream: true });
  // 处理分片文本
}
const tail = decoder.decode(); // 刷新流尾缓冲
```

## 2. `TextDecoder({ stream: true })` 多字节 UTF-8 保护

跨网络分包传来的 3 字节中文或 4 字节 Emoji 往往会在包边界被拆半。传入 `{ stream: true }` 时，`TextDecoder` 会内部缓存未完结字节并等待下一包拼接，彻底杜绝乱码 ``。

## 3. `URL` 与 `URLSearchParams`

完整支持相对路径解析（含 `falcon://` / `internal://` 等自定义 scheme）与查询参数实时同步：

```ts
const u = new URL("/v1/search?q=pen", "https://api.example.com:8443");
u.searchParams.set("lang", "zh-CN");
console.log(u.href); // https://api.example.com:8443/v1/search?q=pen&lang=zh-CN
```

## 4. `crypto`、`navigator.clipboard`、`structuredClone`、`EventTarget` 与 `performance`

- **`globalThis.crypto`**：`getRandomValues(typedArray)`、`randomUUID()`、`subtle.digest("SHA-256" | "SHA-1", data)`（底层委托 C++ 原生快速实现）。
- **`navigator.clipboard`**：`readText()`、`writeText(text)`，与 SDK `clipboard` 模块及 `MdCodeView` 互通。
- **`structuredClone(value)`**：深度克隆 `Object`、`Array`、`Date`、`RegExp`、`Map`、`Set`、`ArrayBuffer`/`TypedArray`（支持循环引用）。
- **`Event` / `CustomEvent` / `EventTarget`**：支持 `{ once: true }`、`stopImmediatePropagation()`、`AbortSignal.abort()`、`AbortSignal.timeout(ms)`、`AbortSignal.any(signals)`。
- **`performance.now()` / `queueMicrotask(fn)`**：`performance.now()` 直接读取 C++ 单调递增时钟 `CLOCK_MONOTONIC`。

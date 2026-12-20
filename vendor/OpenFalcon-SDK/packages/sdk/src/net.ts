// SPDX-License-Identifier: MIT
import type {
  AbortSignalLike,
  DownloadOptions,
  DownloadResult,
  FetchSseOptions,
  HttpRequestOptions,
  HttpResponse,
  HttpStreamCallbacks,
  HttpStreamHandle,
  HttpStreamOptions,
  SseEvent,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function makeAbortError(signal?: AbortSignalLike): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const err = new Error(
    typeof signal?.reason === "string" && signal.reason
      ? signal.reason
      : "The operation was aborted."
  );
  err.name = "AbortError";
  return err;
}

function attachAbortListener(
  signal: AbortSignalLike | undefined,
  onAbort: () => void
): () => void {
  if (!signal || typeof signal.addEventListener !== "function") {
    return () => {};
  }
  const fn = () => onAbort();
  signal.addEventListener("abort", fn, { once: true });
  return () => {
    try {
      signal.removeEventListener?.("abort", fn);
    } catch {
      // ignore
    }
  };
}

export async function request<T = string>(opts: HttpRequestOptions): Promise<HttpResponse<T>> {
  const http = getNativeModule("http");
  if (!http?.request) {
    throw new Error("[OpenFalcon SDK] Native 'http' module unavailable");
  }
  if (opts.signal?.aborted) {
    throw makeAbortError(opts.signal);
  }

  let cleanupAbort = () => {};
  const nativePromise: Promise<any> = http.request({
    url: opts.url,
    method: opts.method ?? "GET",
    headers: opts.headers ?? {},
    data: opts.data,
    timeout: opts.timeout ?? 15000,
    responseType: opts.responseType ?? "text",
  });

  const raw = await new Promise<any>((resolve, reject) => {
    let settled = false;
    cleanupAbort = attachAbortListener(opts.signal, () => {
      if (settled) return;
      settled = true;
      reject(makeAbortError(opts.signal));
    });
    nativePromise.then(
      (res) => {
        if (settled) return;
        settled = true;
        cleanupAbort();
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanupAbort();
        reject(err);
      }
    );
  });

  const status = Number(raw?.status ?? raw?.statusCode ?? 200);
  const rawData = raw?.data ?? raw?.body ?? "";
  let parsed: any = rawData;
  if (opts.responseType === "json" && typeof rawData === "string") {
    parsed = JSON.parse(rawData);
  }
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: (raw?.headers as Record<string, string>) ?? {},
    data: parsed as T,
    rawText: typeof rawData === "string" ? rawData : undefined,
  };
}

export async function httpGet<T = string>(
  url: string,
  init?: Omit<HttpRequestOptions, "url" | "method">
): Promise<HttpResponse<T>> {
  return request<T>({ ...init, url, method: "GET" });
}

export async function httpPost<T = string>(
  url: string,
  data?: HttpRequestOptions["data"],
  init?: Omit<HttpRequestOptions, "url" | "method" | "data">
): Promise<HttpResponse<T>> {
  return request<T>({ ...init, url, method: "POST", data });
}

export async function fetchJson<T = unknown>(
  url: string,
  init?: Omit<HttpRequestOptions, "url" | "responseType">
): Promise<T> {
  const res = await request<T>({ ...init, url, responseType: "json" });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.data;
}

export function httpStream(
  opts: HttpStreamOptions,
  callbacks: HttpStreamCallbacks = {}
): HttpStreamHandle {
  const http = getNativeModule("http");
  if (!http?.requestStream) {
    throw new Error("[OpenFalcon SDK] Native 'http.requestStream' unavailable");
  }
  if (opts.signal?.aborted) {
    throw makeAbortError(opts.signal);
  }

  let finished = false;
  let cleanupAbort = () => {};
  let nativeHandle: any = null;
  const wrappedCallbacks: Record<string, any> = {
    onHeaders(info: any) {
      const st = Number(info?.status ?? info?.statusCode ?? 0);
      callbacks.onHeaders?.(st, (info?.headers as Record<string, string>) ?? {});
    },
    onChunk(chunk: ArrayBuffer | string) {
      callbacks.onChunk?.(chunk);
    },
    onComplete(res: any) {
      finished = true;
      cleanupAbort();
      callbacks.onComplete?.({
        ok: Boolean(res?.ok),
        status: Number(res?.status ?? res?.statusCode ?? 0),
        headers: (res?.headers as Record<string, string>) ?? {},
        error: res?.error,
      });
    },
    onError(errObj: any) {
      finished = true;
      cleanupAbort();
      callbacks.onError?.({
        status: Number(errObj?.status ?? errObj?.statusCode ?? 0),
        error: errObj?.error ?? errObj?.message,
        aborted: Boolean(errObj?.aborted),
      });
    },
  };

  nativeHandle = http.requestStream(
    {
      url: opts.url,
      method: opts.method ?? "GET",
      headers: opts.headers ?? {},
      body: opts.body,
      timeout: opts.timeout ?? 60000,
      binary: opts.binary ?? true,
    },
    wrappedCallbacks
  );
  if (nativeHandle?.promise && typeof nativeHandle.promise.catch === "function") {
    nativeHandle.promise.catch(() => {});
  }
  const reqId: string | number = nativeHandle?.id ?? nativeHandle ?? "";

  const abort = (): boolean => {
    if (finished) return false;
    finished = true;
    cleanupAbort();
    if (typeof nativeHandle?.abort === "function") {
      return Boolean(nativeHandle.abort());
    }
    return Boolean(http.abort?.(reqId));
  };

  cleanupAbort = attachAbortListener(opts.signal, () => {
    abort();
  });

  return { reqId, abort };
}

export async function fetchSSE(opts: FetchSseOptions): Promise<void> {
  const TD = (globalThis as any).TextDecoder as
    | (new (label?: string) => { decode(input?: unknown, options?: { stream?: boolean }): string })
    | undefined;
  const decoder = TD ? new TD("utf-8") : null;

  let buffer = "";
  let eventName = "message";
  let eventId: string | undefined;
  let retryMs: number | undefined;
  let dataLines: string[] = [];
  let opened = false;
  let doneFired = false;

  const flushEvent = () => {
    if (dataLines.length === 0) {
      eventName = "message";
      return;
    }
    const payload = dataLines.join("\n");
    const ev: SseEvent = {
      event: eventName || "message",
      data: payload,
      ...(eventId !== undefined ? { id: eventId } : {}),
      ...(retryMs !== undefined ? { retry: retryMs } : {}),
    };
    eventName = "message";
    dataLines = [];
    if (payload.trim() === "[DONE]") {
      if (!doneFired) {
        doneFired = true;
        opts.onDone?.();
      }
      return;
    }
    opts.onEvent(ev);
  };

  const processText = (text: string, flush = false) => {
    buffer += text;
    let idx = 0;
    while (idx <= buffer.length) {
      const nl = buffer.indexOf("\n", idx);
      if (nl < 0) break;
      let line = buffer.slice(idx, nl);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      idx = nl + 1;

      if (line === "") {
        flushEvent();
        continue;
      }
      if (line.startsWith(":")) {
        continue;
      }
      const colon = line.indexOf(":");
      const field = colon >= 0 ? line.slice(0, colon) : line;
      let value = colon >= 0 ? line.slice(colon + 1) : "";
      if (value.startsWith(" ")) value = value.slice(1);

      if (field === "event") eventName = value || "message";
      else if (field === "data") dataLines.push(value);
      else if (field === "id" && !value.includes("\0")) eventId = value;
      else if (field === "retry" && /^\d+$/.test(value)) retryMs = Number(value);
    }
    buffer = buffer.slice(idx);

    if (flush) {
      if (buffer.length > 0) {
        let last = buffer;
        if (last.endsWith("\r")) last = last.slice(0, -1);
        buffer = "";
        if (!last.startsWith(":")) {
          const colon = last.indexOf(":");
          const field = colon >= 0 ? last.slice(0, colon) : last;
          let value = colon >= 0 ? last.slice(colon + 1) : "";
          if (value.startsWith(" ")) value = value.slice(1);
          if (field === "data") dataLines.push(value);
          else if (field === "event") eventName = value || "message";
        }
      }
      flushEvent();
    }
  };

  return new Promise<void>((resolve, reject) => {
    if (opts.signal?.aborted) {
      const err = makeAbortError(opts.signal);
      opts.onError?.(err);
      reject(err);
      return;
    }

    let settled = false;
    let cleanupAbort = () => {};
    let handle: HttpStreamHandle | null = null;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanupAbort();
      opts.onError?.(err);
      reject(err);
    };

    cleanupAbort = attachAbortListener(opts.signal, () => {
      handle?.abort();
      fail(makeAbortError(opts.signal));
    });

    try {
      handle = httpStream(
        {
          url: opts.url,
          method: opts.method ?? "GET",
          headers: {
            Accept: "text/event-stream",
            ...(opts.headers ?? {}),
          },
          body: opts.body,
          timeout: opts.timeout ?? 120000,
          binary: true,
        },
        {
          onHeaders(status, headers) {
            if (settled) return;
            opened = true;
            opts.onOpen?.(status, headers);
          },
          onChunk(chunk) {
            if (settled) return;
            const text =
              typeof chunk === "string"
                ? chunk
                : decoder
                ? decoder.decode(chunk, { stream: true })
                : String(chunk ?? "");
            if (text) processText(text, false);
          },
          onComplete(res) {
            if (settled) return;
            settled = true;
            cleanupAbort();
            if (decoder) {
              const tail = decoder.decode(undefined, { stream: false });
              if (tail) processText(tail, false);
            }
            processText("", true);

            if (!res.ok && res.status === 0) {
              const err = new Error(res.error || "SSE connection failed");
              opts.onError?.(err);
              reject(err);
              return;
            }
            if (!opened) {
              opts.onOpen?.(res.status, res.headers);
            }
            if (!doneFired) {
              doneFired = true;
              opts.onDone?.();
            }
            resolve();
          },
          onError(errObj) {
            if (settled) return;
            fail(new Error(errObj?.error || "SSE connection failed"));
          },
        }
      );
    } catch (e) {
      fail(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

export async function downloadToFile(opts: DownloadOptions): Promise<DownloadResult> {
  const http = getNativeModule("http");
  if (!http?.downloadToFile) {
    throw new Error("[OpenFalcon SDK] Native 'http.downloadToFile' unavailable");
  }
  if (opts.signal?.aborted) {
    throw makeAbortError(opts.signal);
  }

  let cleanupAbort = () => {};
  const nativeHandle: any = http.downloadToFile({
    url: opts.url,
    dest: opts.destUri,
    method: opts.method ?? "GET",
    headers: opts.headers ?? {},
    timeout: opts.timeout ?? 120000,
    onProgress: opts.onProgress
      ? (ev: any) => {
          opts.onProgress?.({
            downloadedBytes: Number(ev?.received ?? ev?.downloadedBytes ?? 0),
            totalBytes: Number(ev?.total ?? ev?.totalBytes ?? 0),
          });
        }
      : undefined,
  });
  const nativePromise: Promise<any> =
    nativeHandle && typeof nativeHandle.then === "function"
      ? nativeHandle
      : nativeHandle?.promise;
  if (!nativePromise || typeof nativePromise.then !== "function") {
    throw new Error("[OpenFalcon SDK] Native 'http.downloadToFile' did not return a promise");
  }

  const res = await new Promise<any>((resolve, reject) => {
    let settled = false;
    cleanupAbort = attachAbortListener(opts.signal, () => {
      if (settled) return;
      settled = true;
      nativeHandle?.abort?.();
      reject(makeAbortError(opts.signal));
    });
    nativePromise.then(
      (r) => {
        if (settled) return;
        settled = true;
        cleanupAbort();
        resolve(r);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanupAbort();
        reject(err);
      }
    );
  });

  return {
    ok: Boolean(res?.ok),
    status: Number(res?.status ?? 0),
    path: String(res?.path ?? ""),
    bytesWritten: Number(res?.bytesWritten ?? 0),
    error: typeof res?.error === "string" && res.error ? res.error : undefined,
  };
}

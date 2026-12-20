// SPDX-License-Identifier: MIT
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as https from "node:https";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as zlib from "node:zlib";
import { build as viteBuild } from "vite";
import { DEVICE_PRESETS, type SimulatorDevicePreset } from "./presets.js";
import { parseZipEntries, readZipEntryBuffer } from "./verify-amr.js";

const SIM_NATIVE_MODULES = [
  "openfalcon",
  "@openfalcon/runtime",
  "pm",
  "$am",
  "am",
  "ams",
  "fs",
  "storage",
  "system_kv",
  "kv",
  "crypto",
  "zip",
  "sqlite3",
  "http",
  "$http",
  "fetch",
  "updater",
  "$service_proxy",
  "$service",
  "service",
  "im",
  "dlink",
  "global",
  "Global",
  "systemInfo",
  "SystemInfo",
  "batteryInfo",
  "volume",
  "soundPlayer",
  "sound_player",
  "audioPlayer",
  "mediaPlayer",
  "wifi",
  "brightness",
  "screen",
  "ocr",
  "scan",
  "asr",
  "voice",
  "speech",
  "recorder",
  "ai",
  "aiModel",
  "events",
  "util",
];

function locateCliAsset(filename: string): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, "../assets", filename),
    path.resolve(here, "../../assets", filename),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(`[falcon web-sim] Missing CLI asset '${filename}'`);
}

function mimeForExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".js" || ext === ".mjs") return "application/javascript; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".mp4" || ext === ".m4v") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".flac") return "audio/flac";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".css") return "text/css; charset=utf-8";
  return "application/octet-stream";
}

function readJsonBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.from(c)));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function packEntriesToZipBuffer(entries: Array<{ name: string; b64: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const ent of entries) {
    const cleanName = String(ent.name || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!cleanName) continue;
    const nameBuf = Buffer.from(cleanName, "utf8");
    const rawData = Buffer.from(ent.b64 || "", "base64");
    const fileCrc = crc32(rawData);
    const deflated = zlib.deflateRawSync(rawData, { level: 6 });
    const useDeflate = deflated.length < rawData.length;
    const body = useDeflate ? deflated : rawData;
    const method = useDeflate ? 8 : 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(fileCrc, 14);
    lfh.writeUInt32LE(body.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    localParts.push(lfh, nameBuf, body);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(0x031e, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(fileCrc, 16);
    cdh.writeUInt32LE(body.length, 20);
    cdh.writeUInt32LE(rawData.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    cdh.writeUInt32LE(offset, 42);
    centralParts.push(cdh, nameBuf);

    offset += lfh.length + nameBuf.length + body.length;
  }
  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function handleHttpProxy(payload: any, clientRes: http.ServerResponse) {
  let targetUrl: URL;
  try {
    targetUrl = new URL(String(payload.url || ""));
  } catch {
    clientRes.writeHead(400, { "Content-Type": "application/json" });
    clientRes.end(JSON.stringify({ error: "Invalid proxy URL" }));
    return;
  }
  const mod = targetUrl.protocol === "https:" ? https : http;
  const headers: Record<string, string> = {};
  if (payload.headers && typeof payload.headers === "object") {
    for (const [k, v] of Object.entries(payload.headers)) {
      if (v !== undefined && k.toLowerCase() !== "host") headers[k] = String(v);
    }
  }
  const bodyBuf =
    payload.body == null
      ? undefined
      : typeof payload.body === "string"
      ? Buffer.from(payload.body, "utf8")
      : Buffer.from(JSON.stringify(payload.body), "utf8");

  const upReq = mod.request(
    targetUrl,
    {
      method: String(payload.method || "GET").toUpperCase(),
      headers,
    },
    (upRes) => {
      if (payload.stream) {
        const outHdrs: Record<string, string> = {
          "Content-Type": String(upRes.headers["content-type"] || "application/octet-stream"),
          "Cache-Control": "no-cache",
          "X-Of-Status": String(upRes.statusCode || 200),
        };
        for (const [hk, hv] of Object.entries(upRes.headers)) {
          if (hv !== undefined) {
            outHdrs[`X-Of-Upstream-${hk}`] = Array.isArray(hv) ? hv.join(", ") : String(hv);
          }
        }
        clientRes.writeHead(200, outHdrs);
        upRes.on("data", (chunk) => clientRes.write(chunk));
        upRes.on("end", () => clientRes.end());
      } else {
        const chunks: Buffer[] = [];
        upRes.on("data", (c) => chunks.push(Buffer.from(c)));
        upRes.on("end", () => {
          const buf = Buffer.concat(chunks);
          const out: Record<string, unknown> = {
            status: upRes.statusCode || 0,
            headers: upRes.headers,
          };
          if (payload.binary) out.bodyBase64 = buf.toString("base64");
          else out.body = buf.toString("utf8");
          clientRes.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          clientRes.end(JSON.stringify(out));
        });
      }
    }
  );
  upReq.on("error", (err) => {
    if (!clientRes.headersSent) {
      clientRes.writeHead(502, { "Content-Type": "application/json" });
    }
    clientRes.end(JSON.stringify({ status: 0, error: err.message }));
  });
  clientRes.on("close", () => {
    if (!upReq.destroyed) upReq.destroy();
  });
  if (bodyBuf) upReq.write(bodyBuf);
  upReq.end();
}

function openBrowserUrl(url: string) {
  try {
    if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // non-fatal if browser open unavailable
  }
}

export interface WebSimOptions {
  cwd: string;
  preset: SimulatorDevicePreset;
  port?: number;
  openBrowser?: boolean;
}

export async function startWebSimulator(opts: WebSimOptions): Promise<void> {
  const { cwd, preset } = opts;
  const distDir = path.join(cwd, "dist");
  const mfPath = path.join(cwd, "manifest.json");
  if (!fs.existsSync(mfPath)) {
    throw new Error(`[falcon dev --web] Missing manifest.json in ${cwd}`);
  }

  process.env.OPENFALCON_DEV = "1";
  await viteBuild({ root: cwd });

  const vueAssetPath = locateCliAsset("vue.runtime.common.prod.js");
  const vueWrappedJs = `(function(){var module={exports:{}};var exports=module.exports;\n${fs.readFileSync(
    vueAssetPath,
    "utf8"
  )}\nwindow.Vue=module.exports.default||module.exports;})();`;
  const simRuntimeJs = fs.readFileSync(locateCliAsset("sim-runtime.js"), "utf8");
  const simStudioHtmlRaw = fs.readFileSync(locateCliAsset("sim-studio.html"), "utf8");

  const importMapObj: Record<string, string> = {};
  for (const modName of SIM_NATIVE_MODULES) {
    importMapObj[modName] = `/__of_sim__/mod/${encodeURIComponent(modName)}.js`;
  }
  const importMapJson = JSON.stringify({ imports: importMapObj });

  const sseClients = new Set<http.ServerResponse>();

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = reqUrl.pathname;

    if (pathname === "/" || pathname === "/index.html") {
      const mf = JSON.parse(fs.readFileSync(mfPath, "utf8"));
      const bootData = JSON.stringify({
        preset,
        presets: DEVICE_PRESETS,
        manifest: mf,
        entryUrl: `/__of_app__/of_app/app.js?v=${Date.now()}`,
        page: "index",
      });
      const html = simStudioHtmlRaw
        .replace("__OF_IMPORT_MAP__", importMapJson)
        .replace("__OF_BOOT_DATA__", bootData);
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(html);
      return;
    }

    if (pathname === "/__of_sim__/vue.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(vueWrappedJs);
      return;
    }

    if (pathname === "/__of_sim__/runtime.js") {
      res.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(simRuntimeJs);
      return;
    }

    if (pathname.startsWith("/__of_sim__/mod/") && pathname.endsWith(".js")) {
      const modName = decodeURIComponent(
        pathname.slice("/__of_sim__/mod/".length, -".js".length)
      );
      const js = `const m = (globalThis.__OF_NATIVE_MODULES__ && globalThis.__OF_NATIVE_MODULES__[${JSON.stringify(
        modName
      )}]) || {};\nexport default m;\n`;
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(js);
      return;
    }

    if (pathname === "/__of_sim__/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    if (pathname === "/__of_api__/http" && req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        handleHttpProxy(body, res);
      } catch (err: any) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err?.message || "Bad request" }));
      }
      return;
    }

    if (pathname === "/__of_api__/zip" && req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        if (body.op === "pack") {
          const entries = Array.isArray(body.entries) ? body.entries : [];
          const zipBuf = packEntriesToZipBuffer(entries);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              fileCount: entries.length,
              zipBase64: zipBuf.toString("base64"),
            })
          );
          return;
        }
        const zipBuf = Buffer.from(String(body.zipBase64 || ""), "base64");
        const parsed = parseZipEntries(zipBuf);
        if (body.op === "list") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              entries: parsed.map((e) => ({
                name: e.name,
                size: e.uncompressedSize,
                compressedSize: e.compressedSize,
                isDirectory: e.isDirectory,
              })),
            })
          );
          return;
        }
        if (body.op === "extract") {
          const files = parsed
            .filter((e) => !e.isDirectory)
            .map((e) => ({
              name: e.name,
              b64: readZipEntryBuffer(zipBuf, e).toString("base64"),
            }));
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, files }));
          return;
        }
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Unsupported zip op" }));
      } catch (err: any) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
      }
      return;
    }

    if (pathname.startsWith("/__of_app__/")) {
      const rel = decodeURIComponent(pathname.slice("/__of_app__/".length)).replace(/^\/+/, "");
      const resolved = path.resolve(distDir, rel);
      const baseWithSep = distDir.endsWith(path.sep) ? distDir : distDir + path.sep;
      if (!resolved.startsWith(baseWithSep) || !fs.existsSync(resolved)) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
      const stat = fs.statSync(resolved);
      if (stat.isDirectory()) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
      const total = stat.size;
      const mime = mimeForExt(resolved);
      const rangeHdr = req.headers.range;
      if (typeof rangeHdr === "string" && rangeHdr.startsWith("bytes=")) {
        const parts = rangeHdr.slice(6).split("-");
        const start = parts[0] ? Number(parts[0]) : 0;
        const end = parts[1] ? Math.min(total - 1, Number(parts[1])) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${total}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          "Content-Type": mime,
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(end - start + 1),
          "Cache-Control": "no-store",
        });
        fs.createReadStream(resolved, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        "Content-Type": mime,
        "Accept-Ranges": "bytes",
        "Content-Length": String(total),
        "Cache-Control": "no-store",
      });
      fs.createReadStream(resolved).pipe(res);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  });

  const watcher = await viteBuild({
    root: cwd,
    build: {
      emptyOutDir: false,
      watch: {},
    },
  });

  if (watcher && "on" in watcher) {
    let firstBundle = true;
    await new Promise<void>((resolveFirst, rejectFirst) => {
      let settled = false;
      (watcher as any).on("event", (ev: any) => {
        if (ev.code === "END") {
          if (!settled) {
            settled = true;
            resolveFirst();
          }
          if (firstBundle) {
            firstBundle = false;
            return;
          }
          console.log(`\x1b[32m[falcon dev --web]\x1b[0m Rebuilt bundle -> reloading simulator`);
          for (const c of sseClients) {
            try {
              c.write("event: reload\ndata: {}\n\n");
            } catch {}
          }
        } else if (ev.code === "ERROR" && !settled) {
          settled = true;
          rejectFirst(ev.error || new Error("Initial viteBuild failed"));
        }
      });
    });
  }

  const basePort = opts.port ?? 5173;
  const boundPort = await new Promise<number>((resolve, reject) => {
    let attempt = 0;
    const tryListen = (p: number) => {
      server.once("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EADDRINUSE" && attempt < 20) {
          attempt++;
          tryListen(basePort + attempt);
        } else {
          reject(err);
        }
      });
      server.listen(p, "127.0.0.1", () => resolve(p));
    };
    tryListen(basePort);
  });

  const url = `http://127.0.0.1:${boundPort}`;
  console.log(`\x1b[36m[falcon dev --web]\x1b[0m Strip Simulator running at ${url}`);
  console.log(
    `\x1b[36m[falcon dev --web]\x1b[0m Device preset: ${preset.shortModel} (${preset.width}x${preset.height}, tier=${preset.tier})`
  );
  if (opts.openBrowser !== false) {
    openBrowserUrl(url);
  }

  const cleanup = () => {
    try {
      if (watcher && "close" in watcher) (watcher as any).close();
    } catch {}
    for (const c of sseClients) {
      try {
        c.end();
      } catch {}
    }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 300).unref();
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
}

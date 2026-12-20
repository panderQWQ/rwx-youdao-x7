// SPDX-License-Identifier: MIT
import * as fs from "node:fs";
import { fileURLToPath } from "node:url";

interface QjsWasmExports {
  memory: { buffer: ArrayBuffer };
  of_qjs_alloc(size: number): number;
  of_qjs_compile_module(
    moduleNamePtr: number,
    moduleNameLen: number,
    srcPtr: number,
    srcLen: number,
    stripDebug: number
  ): number;
  of_qjs_get_out_ptr(): number;
  of_qjs_get_out_len(): number;
  of_qjs_get_err_ptr(): number;
  of_qjs_get_err_len(): number;
  of_qjs_reset(): void;
}

let cachedInstancePromise: Promise<QjsWasmExports> | null = null;
let compileChain: Promise<unknown> = Promise.resolve();

function resolveWasmPath(): string {
  const candidates = [
    new URL("./qjs-bc5.wasm", import.meta.url),
    new URL("../wasm/qjs-bc5.wasm", import.meta.url),
  ];
  for (const url of candidates) {
    const p = fileURLToPath(url);
    if (fs.existsSync(p)) return p;
  }
  throw new Error("[openfalcon:bytecode] Missing QuickJS BC_VERSION=5 compiler binary (qjs-bc5.wasm)");
}

async function getQjsWasm(): Promise<QjsWasmExports> {
  if (!cachedInstancePromise) {
    cachedInstancePromise = (async () => {
      const wasmBytes = fs.readFileSync(resolveWasmPath());
      const wasmRuntime = (globalThis as unknown as {
        WebAssembly: {
          instantiate(
            bytes: Uint8Array,
            imports: Record<string, Record<string, unknown>>
          ): Promise<{ instance: { exports: unknown } }>;
        };
      }).WebAssembly;
      const { instance } = await wasmRuntime.instantiate(wasmBytes, {
        env: {
          pow: Math.pow,
          fmod: (x: number, y: number) => x % y,
          hypot: Math.hypot,
          acos: Math.acos,
          asin: Math.asin,
          atan: Math.atan,
          atan2: Math.atan2,
          cos: Math.cos,
          exp: Math.exp,
          log: Math.log,
          sin: Math.sin,
          tan: Math.tan,
          cosh: Math.cosh,
          sinh: Math.sinh,
          tanh: Math.tanh,
          acosh: Math.acosh,
          asinh: Math.asinh,
          atanh: Math.atanh,
          expm1: Math.expm1,
          log1p: Math.log1p,
          log2: Math.log2,
          log10: Math.log10,
          cbrt: Math.cbrt,
        },
      });
      return instance.exports as unknown as QjsWasmExports;
    })();
  }
  return cachedInstancePromise;
}

export interface CompileBc5Options {
  /** Strip debug metadata and embedded source code (`JS_STRIP_DEBUG`, default: `true`). */
  stripDebug?: boolean;
}

/**
 * Compiles an ES Module JS string into QuickJS 2025-09-13 (`BC_VERSION = 5`) binary bytecode
 * matching OpenFalcon Runtime's QuickJS deserialization format byte-for-byte.
 */
export function compileQuickJsBc5Module(
  moduleName: string,
  scriptSource: string,
  options: CompileBc5Options = {}
): Promise<Buffer> {
  const task = compileChain.then(async () => {
    const wasm = await getQjsWasm();
    const stripDebug = options.stripDebug !== false ? 1 : 0;
    const modBuf = Buffer.from(moduleName, "utf8");
    const srcBuf = Buffer.from(scriptSource, "utf8");

    try {
      const modPtr = wasm.of_qjs_alloc(modBuf.length);
      const srcPtr = wasm.of_qjs_alloc(srcBuf.length);
      if (!modPtr || !srcPtr) {
        throw new Error("[openfalcon:bytecode] Failed allocating WASM input buffer");
      }

      new Uint8Array(wasm.memory.buffer, modPtr, modBuf.length).set(modBuf);
      new Uint8Array(wasm.memory.buffer, srcPtr, srcBuf.length).set(srcBuf);

      const rc = wasm.of_qjs_compile_module(
        modPtr,
        modBuf.length,
        srcPtr,
        srcBuf.length,
        stripDebug
      );
      if (rc !== 0) {
        const errPtr = wasm.of_qjs_get_err_ptr();
        const errLen = wasm.of_qjs_get_err_len();
        const errMsg =
          errPtr && errLen > 0
            ? Buffer.from(wasm.memory.buffer, errPtr, errLen).toString("utf8")
            : "QuickJS compilation failed";
        throw new Error(`[openfalcon:bytecode] Failed compiling '${moduleName}': ${errMsg}`);
      }

      const outPtr = wasm.of_qjs_get_out_ptr();
      const outLen = wasm.of_qjs_get_out_len();
      if (!outPtr || outLen <= 0) {
        throw new Error(`[openfalcon:bytecode] Empty bytecode output for '${moduleName}'`);
      }

      const out = Buffer.from(new Uint8Array(wasm.memory.buffer, outPtr, outLen));
      if (out[0] !== 0x05) {
        throw new Error(
          `[openfalcon:bytecode] Unexpected QuickJS bytecode version 0x${out[0].toString(16)} (expected 0x05)`
        );
      }
      return out;
    } finally {
      wasm.of_qjs_reset();
    }
  });

  compileChain = task.catch(() => {});
  return task;
}

// SPDX-License-Identifier: MIT
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import type { AppManifest } from "@openfalcon/types";
import type { Plugin, ResolvedConfig } from "vite";
import { compileQuickJsBc5Module } from "./compile-bc-v5.js";
import { extractAndEmitMaterialIcons } from "./md-icons.js";
import { packDirectoryToAmr } from "./pack-amr.js";
import { compileOpenFalconSfc } from "./sfc.js";
import { resolveBuildOpenSourcePolicy } from "./source-policy.js";
import {
  buildStockFallbackAppScript,
  buildStockFallbackIndexScript,
  encodeQuickJsV1EvalModule,
} from "./stub-bc-v1.js";

export { compileQuickJsBc5Module } from "./compile-bc-v5.js";
export { extractAndEmitMaterialIcons, normalizeMdIconName } from "./md-icons.js";
export { packDirectoryToAmr } from "./pack-amr.js";
export { compileOpenFalconSfc, parseStripCssToStyleMap } from "./sfc.js";
export {
  parseEnvOpenSource,
  persistOpenSourceToManifest,
  promptOpenSourcePreference,
  resolveBuildOpenSourcePolicy,
} from "./source-policy.js";
export {
  buildStockFallbackAppScript,
  buildStockFallbackIndexScript,
  encodeQuickJsV1EvalModule,
} from "./stub-bc-v1.js";

const NATIVE_EXTERNAL_MODULES = new Set([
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
]);

export interface OpenFalconPluginOptions {
  /** Entry script relative to project root (default: `"src/app.ts"` or `"src/app.js"`). */
  entry?: string;
  /** Path to `manifest.json` relative to project root (default: `"manifest.json"`). */
  manifestPath?: string;
  /** Whether to emit `.amr` archive into `dist/<appid>.amr` on `vite build` (default: `true`). */
  emitAmr?: boolean;
  /** Minimum OpenFalcon API level written to `manifest.json` (default: `1`). */
  minApiLevel?: number;
  /** Additional Material Symbol names to pre-bundle into `assets/md-icons/`. */
  icons?: string[];
  /**
   * Override whether to keep readable JS source (`true`) or precompile to
   * debug-stripped QuickJS BC_VERSION=5 bytecode and strip `.js` source (`false`).
   */
  openSource?: boolean;
}

function collectFilesInDir(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      results.push(...collectFilesInDir(full));
    } else if (ent.isFile()) {
      results.push(full);
    }
  }
  return results.sort();
}

function copyDirRecursive(src: string, dest: string) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDirRecursive(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

export function openfalcon(options: OpenFalconPluginOptions = {}): Plugin {
  let resolvedConfig: ResolvedConfig;
  let rootDir = process.cwd();
  let mcuDir: string | null = null;
  let effectiveOpenSource = true;
  let isDevOrWatch = false;
  let buildFailed = false;
  const seenSourceChunks: string[] = [];

  return {
    name: "vite-plugin-openfalcon",
    enforce: "pre",

    buildStart() {
      buildFailed = false;
      seenSourceChunks.length = 0;
    },

    buildEnd(err) {
      if (err) {
        buildFailed = true;
      }
    },

    resolveId(source, importer) {
      if (source === "@material/material-color-utilities" && importer && !importer.startsWith("\0")) {
        try {
          const req = createRequire(importer.split("?")[0]);
          mcuDir = path.dirname(req.resolve("@material/material-color-utilities"));
          return "\0virtual:openfalcon-mcu-lite";
        } catch {
          return null;
        }
      }
      return null;
    },

    load(id) {
      if (id === "\0virtual:openfalcon-mcu-lite" && mcuDir) {
        const pCore = path.join(mcuDir, "palettes/core_palette.js").replace(/\\/g, "/");
        const pHct = path.join(mcuDir, "hct/hct.js").replace(/\\/g, "/");
        const pTonal = path.join(mcuDir, "palettes/tonal_palette.js").replace(/\\/g, "/");
        const pStr = path.join(mcuDir, "utils/string_utils.js").replace(/\\/g, "/");
        return [
          `export { CorePalette } from "${pCore}";`,
          `export { Hct } from "${pHct}";`,
          `export { TonalPalette } from "${pTonal}";`,
          `export { argbFromHex, hexFromArgb } from "${pStr}";`,
        ].join("\n");
      }
      return null;
    },

    async config(userConfig, env) {
      rootDir = userConfig.root ? path.resolve(userConfig.root) : process.cwd();
      const defaultTs = path.join(rootDir, "src/app.ts");
      const entryFile = options.entry
        ? path.resolve(rootDir, options.entry)
        : fs.existsSync(defaultTs)
          ? defaultTs
          : path.join(rootDir, "src/app.js");

      const manifestSrc = path.resolve(rootDir, options.manifestPath ?? "manifest.json");
      isDevOrWatch =
        env.command === "serve" ||
        Boolean(userConfig.build?.watch) ||
        process.env.OPENFALCON_DEV === "1";

      const policy = await resolveBuildOpenSourcePolicy({
        manifestPath: manifestSrc,
        explicitOption: options.openSource,
        isDevOrWatch,
      });
      effectiveOpenSource = policy.openSource;

      return {
        build: {
          outDir: userConfig.build?.outDir ?? "dist",
          emptyOutDir: true,
          target: "es2022",
          minify: effectiveOpenSource ? (userConfig.build?.minify ?? false) : (userConfig.build?.minify ?? "esbuild"),
          sourcemap: effectiveOpenSource ? userConfig.build?.sourcemap : false,
          cssCodeSplit: false,
          lib: {
            entry: entryFile,
            formats: ["es"],
            fileName: () => "of_app/app.js",
          },
          rollupOptions: {
            external: (id) => NATIVE_EXTERNAL_MODULES.has(id),
            treeshake: {
              moduleSideEffects: (id) => !id.includes("material-color-utilities"),
            },
            output: {
              inlineDynamicImports: true,
            },
          },
        },
      };
    },

    configResolved(cfg) {
      resolvedConfig = cfg;
    },

    transform(code, id) {
      const cleanId = id.split("?")[0];
      if (!cleanId.includes("node_modules")) {
        seenSourceChunks.push(code);
      }
      if (!cleanId.endsWith(".vue")) return null;
      const { code: compiledCode, warnings } = compileOpenFalconSfc(
        code,
        path.relative(rootDir, cleanId).replace(/\\/g, "/")
      );
      seenSourceChunks.push(compiledCode);
      for (const w of warnings) {
        this.warn(w);
      }
      return {
        code: compiledCode,
        map: null,
      };
    },

    async closeBundle() {
      if (buildFailed) return;
      const outDir = path.resolve(rootDir, resolvedConfig.build.outDir);
      const manifestSrc = path.resolve(rootDir, options.manifestPath ?? "manifest.json");
      if (!fs.existsSync(manifestSrc)) {
        throw new Error(`[openfalcon] Missing manifest.json at ${manifestSrc}`);
      }

      const rawManifest = JSON.parse(fs.readFileSync(manifestSrc, "utf8")) as AppManifest;
      const openfalconCfg: NonNullable<AppManifest["openfalcon"]> = {
        designHeight: 240,
        ...rawManifest.openfalcon,
        entry: "of_app/app.js",
        minApiLevel: Math.max(options.minApiLevel ?? 1, rawManifest.openfalcon?.minApiLevel ?? 1),
      };
      if (!isDevOrWatch) {
        openfalconCfg.openSource = effectiveOpenSource;
      }
      const isShellRole =
        openfalconCfg.role === "launcher" || openfalconCfg.role === "sysui";
      if (isShellRole) {
        const perms = new Set(openfalconCfg.permissions ?? []);
        perms.add(openfalconCfg.role === "launcher" ? "shell.launcher" : "shell.sysui");
        openfalconCfg.permissions = Array.from(perms);
        if (openfalconCfg.role === "sysui") {
          openfalconCfg.sysui = {
            shade: "index",
            ...(openfalconCfg.sysui ?? {}),
          };
        }
      }
      const mergedManifest: AppManifest = {
        ...rawManifest,
        ...(isShellRole
          ? { props: { addDesktop: false, ...(rawManifest.props ?? {}) } }
          : {}),
        openfalcon: openfalconCfg,
      };

      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(mergedManifest, null, 2) + "\n");

      // Copy optional static assets directory (`assets/`) and extract referenced Material Symbols
      copyDirRecursive(path.join(rootDir, "assets"), path.join(outDir, "assets"));
      const builtEntryPath = path.join(outDir, "of_app", "app.js");
      if (fs.existsSync(builtEntryPath)) {
        seenSourceChunks.push(fs.readFileSync(builtEntryPath, "utf8"));
      }
      const iconCount = extractAndEmitMaterialIcons(seenSourceChunks, outDir, options.icons ?? []);
      if (iconCount > 0) {
        resolvedConfig.logger.info(
          `\x1b[36m[openfalcon:icons]\x1b[0m Emitted ${iconCount} Material Symbol icon set(s) into assets/md-icons/`
        );
      }
      if (mergedManifest.icon) {
        const iconSrc = path.join(rootDir, mergedManifest.icon);
        const iconDst = path.join(outDir, mergedManifest.icon);
        if (fs.existsSync(iconSrc) && path.resolve(iconSrc) !== path.resolve(iconDst)) {
          fs.mkdirSync(path.dirname(iconDst), { recursive: true });
          fs.copyFileSync(iconSrc, iconDst);
        }
      }

      // Either precompile `of_app/*.js` -> `of_app/*.js.bin` (BC_VERSION=5, JS_STRIP_DEBUG) and strip `.js`,
      // or clean up stale `.js.bin` files when keeping source (e.g. `openSource: true` or `falcon dev`).
      const ofAppDir = path.join(outDir, "of_app");
      const ofAppFiles = collectFilesInDir(ofAppDir);
      if (!effectiveOpenSource && !isDevOrWatch) {
        let compiledCount = 0;
        for (const fullFile of ofAppFiles) {
          if (fullFile.endsWith(".map")) {
            fs.unlinkSync(fullFile);
            continue;
          }
          if (!fullFile.endsWith(".js")) continue;
          const relJs = path.relative(outDir, fullFile).replace(/\\/g, "/");
          const jsCode = fs.readFileSync(fullFile, "utf8");
          const bc = await compileQuickJsBc5Module(relJs, jsCode, { stripDebug: true });
          fs.writeFileSync(`${fullFile}.bin`, bc);
          fs.unlinkSync(fullFile);
          compiledCount++;
        }
        resolvedConfig.logger.info(
          `\x1b[36m[openfalcon:bytecode]\x1b[0m Precompiled ${compiledCount} module(s) to QuickJS BC_VERSION=5 (.js.bin) and stripped JS source`
        );
      } else {
        for (const fullFile of ofAppFiles) {
          if (fullFile.endsWith(".js.bin") || (isDevOrWatch && fullFile.endsWith(".map"))) {
            fs.unlinkSync(fullFile);
          }
        }
      }

      // Inject genuine QuickJS 2020-07-05 (BC_VERSION=1) Stock Fallback Stub (`app.js.bin` + `index.js.bin`)
      // plus plain ES5 `app.js` / `index.js` so ANY unmodified stock firmware safely displays:
      //   "请先安装 OpenFalcon" + [返回桌面]
      const appStubJs = buildStockFallbackAppScript(mergedManifest.appName || mergedManifest.appid);
      const idxStubJs = buildStockFallbackIndexScript();
      fs.writeFileSync(path.join(outDir, "app.js.bin"), encodeQuickJsV1EvalModule("app.js", appStubJs));
      fs.writeFileSync(path.join(outDir, "index.js.bin"), encodeQuickJsV1EvalModule("index.js", idxStubJs));
      fs.writeFileSync(path.join(outDir, "app.js"), appStubJs + "\n");
      fs.writeFileSync(path.join(outDir, "index.js"), idxStubJs + "\n");

      if (options.emitAmr !== false) {
        const amrOut = path.join(outDir, `${mergedManifest.appid}.amr`);
        const { fileCount, byteSize } = packDirectoryToAmr(outDir, amrOut);
        resolvedConfig.logger.info(
          `\x1b[32m[openfalcon]\x1b[0m Packaged ${path.relative(rootDir, amrOut)} (${fileCount} files, ${(byteSize / 1024).toFixed(1)} KB)`
        );
      }
    },
  };
}

export default openfalcon;

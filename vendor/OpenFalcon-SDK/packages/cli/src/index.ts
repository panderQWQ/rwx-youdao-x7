// SPDX-License-Identifier: MIT
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compileQuickJsBc5Module,
  packDirectoryToAmr,
  parseEnvOpenSource,
  persistOpenSourceToManifest,
  promptOpenSourcePreference,
} from "@openfalcon/vite-plugin";
import { build as viteBuild } from "vite";
import { deployAndRunAmr, probeOpenFalconDevice, readDeviceLogs, resolveAdbBinary } from "./adb.js";
import { DEVICE_PRESETS, type SimulatorDevicePreset } from "./presets.js";
import { verifyAmr } from "./verify-amr.js";
import { startWebSimulator } from "./web-sim.js";

export { DEVICE_PRESETS, type SimulatorDevicePreset };

function sendControlSocket(socketPath: string, uri: string, payload: Record<string, unknown> = {}): Promise<string> {
  const body = JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath,
        path: uri,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(Buffer.from(c)));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      }
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

function locateHostMiniAppBinary(cwd: string): string | null {
  if (process.env.OPENFALCON_HOST_BIN && fs.existsSync(process.env.OPENFALCON_HOST_BIN)) {
    return path.resolve(process.env.OPENFALCON_HOST_BIN);
  }
  const cliDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(cwd, "../openfalcon/build/host/miniapp"),
    path.resolve(cwd, "../../openfalcon/build/host/miniapp"),
    path.resolve(cliDir, "../../../../openfalcon/build/host/miniapp"),
    path.resolve(cliDir, "../../../../../OpenFalcon/build/host/miniapp"),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return cand;
  }
  return null;
}

function parseFlag(args: string[], flag: string, fallback?: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return fallback;
}

function parseOpenSourceFlag(args: string[]): boolean | undefined {
  const hasOpen = args.includes("--open-source");
  const hasClosed = args.includes("--closed-source");
  if (hasOpen && hasClosed) {
    console.error("[falcon] Cannot pass both --open-source and --closed-source");
    process.exit(1);
  }
  if (hasOpen) return true;
  if (hasClosed) return false;
  return undefined;
}

type TemplateKind = "app" | "launcher" | "sysui" | "2d-game" | "native-game";

function locateTemplateDir(kind: TemplateKind = "app"): string | null {
  const dirName =
    kind === "launcher"
      ? "starter-launcher"
      : kind === "sysui"
        ? "starter-sysui"
        : kind === "2d-game"
          ? "starter-2d-game"
          : kind === "native-game"
            ? "starter-native-game"
            : "starter-strip-app";
  const cliDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(cliDir, "../../../templates", dirName),
    path.resolve(cliDir, "../../templates", dirName),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(path.join(cand, "manifest.json"))) return cand;
  }
  return null;
}

function locateNativeSdkDir(): string | null {
  const cliDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(cliDir, "../../../native"),
    path.resolve(cliDir, "../../native"),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(path.join(cand, "include/openfalcon_game.h"))) return cand;
  }
  return null;
}

function copyTemplateRecursive(src: string, dest: string) {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === "dist" || ent.name === "build" || ent.name.endsWith(".amr")) {
      continue;
    }
    const s = path.join(src, ent.name);
    const d = path.join(dest, ent.name);
    if (ent.isDirectory()) copyTemplateRecursive(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

function printHelp() {
  console.log(`OpenFalcon SDK CLI (v0.1.0)

Usage:
  falcon <command> [options]

Commands:
  create <dir> [options]              Create a new OpenFalcon MiniApp / Game / Launcher / SysUI project
                                        [--template app|2d-game|native-game|launcher|sysui]
                                        [--name <appName>] [--appid <appid>] [--open-source | --closed-source]
  init [--cwd <dir>] [options]        Configure openfalcon.openSource in manifest.json
                                        [--open-source | --closed-source]
  profiles                            List built-in dictionary pen hardware presets
  build [--cwd <dir>] [options]       Compile .vue/TS project and package dual-entry .amr
                                        [--open-source | --closed-source]
  verify [path.amr] [--cwd <dir>]     Offline verify .amr structure, dual bytecode, & ELF arch
  pack <dir> [out.amr]                Package an unpacked MiniApp directory into .amr
  dev [--cwd <dir>] [--profile <id>]  Launch live-reload simulator (defaults to Web on Windows/macOS):
                                        [--web | --native | --adb] [--port <port>] [--serial <id>] [--no-open]
  run [--cwd <dir>] [--serial <id>]   Build, verify, push, and launch on ADB-connected pen
                                        [--page <page>] [--open-source | --closed-source]
  logs [--serial <id>] [options]      Fetch JS console & error logs from ADB-connected pen
                                        [--tail <N>] [--on | --off | --clear]
  doctor [--serial <id>]              Diagnose Node, WASM BC5 compiler, Resvg, ADB, and pen status
  inspect <subcmd> [args...]          Control running Host simulator via Unix socket:
                                        ps | memoryUsage | capture [out.png] | tap <x> <y> |
                                        swipe <x1> <y1> <x2> <y2> | grip [left|right]
`);
}

async function runCli() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
    printHelp();
    return;
  }

  if (cmd === "profiles") {
    console.log("Available OpenFalcon Device Presets:\n");
    for (const p of Object.values(DEVICE_PRESETS)) {
      console.log(
        `  ${p.id.padEnd(7)} ${`${p.width}x${p.height}`.padEnd(9)} tier=${p.tier.padEnd(5)} heap=${String(p.jsHeapLimitMB + "MB").padEnd(6)} leftHand=${String(p.supportsLeftHandMode).padEnd(6)} (${p.deviceModel})`
      );
    }
    return;
  }

  if (cmd === "create") {
    const rawTarget = args[1] && !args[1].startsWith("-") ? args[1] : undefined;
    if (!rawTarget) {
      console.error("[falcon] Usage: falcon create <dir> [--name <appName>] [--appid <appid>] [--open-source | --closed-source]");
      process.exit(1);
    }
    const targetDir = path.resolve(rawTarget);
    if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
      console.error(`[falcon] Target directory is not empty: ${targetDir}`);
      process.exit(1);
    }
    const rawTpl = (parseFlag(args, "--template") ?? "app").toLowerCase();
    const tplKind: TemplateKind =
      rawTpl === "launcher" || rawTpl === "desktop"
        ? "launcher"
        : rawTpl === "sysui"
          ? "sysui"
          : rawTpl === "2d-game" || rawTpl === "game"
            ? "2d-game"
            : rawTpl === "native-game" || rawTpl === "native"
              ? "native-game"
              : "app";
    const tplDir = locateTemplateDir(tplKind);
    if (!tplDir) {
      console.error(`[falcon] Could not locate template '${tplKind}'.`);
      process.exit(1);
    }

    const appName = parseFlag(args, "--name") ?? path.basename(targetDir);
    const defaultAppId = `org.openpen.${path
      .basename(targetDir)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "app"}`;
    const appid = parseFlag(args, "--appid") ?? defaultAppId;
    const cliFlag = parseOpenSourceFlag(args);
    const envFlag = parseEnvOpenSource(process.env.OPENFALCON_OPEN_SOURCE);

    let openSource: boolean;
    if (cliFlag !== undefined) {
      openSource = cliFlag;
    } else if (envFlag !== undefined) {
      openSource = envFlag;
    } else if (Boolean(process.stdin.isTTY && process.stdout.isTTY) && !process.env.CI) {
      openSource = await promptOpenSourcePreference(appName);
    } else {
      openSource = false;
    }

    copyTemplateRecursive(tplDir, targetDir);

    const mfPath = path.join(targetDir, "manifest.json");
    const mf = JSON.parse(fs.readFileSync(mfPath, "utf8"));
    mf.appName = appName;
    mf.appid = appid;
    mf.openfalcon = { ...(mf.openfalcon ?? {}), openSource };
    fs.writeFileSync(mfPath, JSON.stringify(mf, null, 2) + "\n");

    const pkgPath = path.join(targetDir, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      pkg.name = path.basename(targetDir).toLowerCase().replace(/[^a-z0-9._-]+/g, "-") || "openfalcon-app";
      const sdkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
      const relFromSdk = path.relative(sdkRoot, targetDir);
      const insideWorkspace = relFromSdk !== "" && !relFromSdk.startsWith("..") && !path.isAbsolute(relFromSdk);
      if (!insideWorkspace) {
        for (const sec of ["dependencies", "devDependencies"] as const) {
          if (pkg[sec]) {
            for (const [k, v] of Object.entries(pkg[sec])) {
              if (v === "workspace:*") pkg[sec][k] = "^0.1.0";
            }
          }
        }
      }
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
    }

    if (tplKind === "native-game") {
      const nativeDir = locateNativeSdkDir();
      if (nativeDir) {
        const dstInc = path.join(targetDir, "third_party/openfalcon/include");
        const dstCompat = path.join(targetDir, "third_party/openfalcon/compat");
        fs.mkdirSync(dstInc, { recursive: true });
        fs.mkdirSync(dstCompat, { recursive: true });
        fs.copyFileSync(
          path.join(nativeDir, "include/openfalcon_game.h"),
          path.join(dstInc, "openfalcon_game.h")
        );
        const compatSrc = path.join(nativeDir, "compat/glibc_229_compat.cpp");
        if (fs.existsSync(compatSrc)) {
          fs.copyFileSync(compatSrc, path.join(dstCompat, "glibc_229_compat.cpp"));
        }
      }
      const buildSh = path.join(targetDir, "tools/build-amr.sh");
      if (fs.existsSync(buildSh)) {
        fs.chmodSync(buildSh, 0o755);
      }
    }

    console.log(
      `\x1b[32m[falcon]\x1b[0m Created project '${appName}' (${appid}) at ${targetDir} (openSource=${openSource})`
    );
    return;
  }

  if (cmd === "init") {
    const cwd = path.resolve(parseFlag(args, "--cwd") ?? process.cwd());
    const mfPath = path.join(cwd, "manifest.json");
    if (!fs.existsSync(mfPath)) {
      console.error(`[falcon] Missing manifest.json in ${cwd}`);
      process.exit(1);
    }
    const mf = JSON.parse(fs.readFileSync(mfPath, "utf8"));
    const cliFlag = parseOpenSourceFlag(args);
    let openSource: boolean;
    if (cliFlag !== undefined) {
      openSource = cliFlag;
    } else if (Boolean(process.stdin.isTTY && process.stdout.isTTY) && !process.env.CI) {
      openSource = await promptOpenSourcePreference(mf.appName || mf.appid);
    } else {
      openSource = false;
    }
    persistOpenSourceToManifest(mfPath, openSource);
    console.log(`[falcon] Updated openfalcon.openSource = ${openSource} in ${mfPath}`);
    return;
  }

  if (cmd === "build") {
    const cwd = path.resolve(parseFlag(args, "--cwd") ?? process.cwd());
    const cliFlag = parseOpenSourceFlag(args);
    if (cliFlag !== undefined) {
      const mfPath = path.join(cwd, "manifest.json");
      if (fs.existsSync(mfPath)) {
        persistOpenSourceToManifest(mfPath, cliFlag);
      }
      process.env.OPENFALCON_OPEN_SOURCE = cliFlag ? "1" : "0";
    }
    await viteBuild({ root: cwd });
    return;
  }

  if (cmd === "pack") {
    const srcDir = args[1] ? path.resolve(args[1]) : process.cwd();
    const mfPath = path.join(srcDir, "manifest.json");
    if (!fs.existsSync(mfPath)) {
      console.error(`[falcon] Missing manifest.json in ${srcDir}`);
      process.exit(1);
    }
    const mf = JSON.parse(fs.readFileSync(mfPath, "utf8"));
    const outAmr = args[2] ? path.resolve(args[2]) : path.join(srcDir, `${mf.appid || "app"}.amr`);
    const { fileCount, byteSize } = packDirectoryToAmr(srcDir, outAmr);
    console.log(`[falcon] Packed ${outAmr} (${fileCount} files, ${(byteSize / 1024).toFixed(1)} KB)`);
    return;
  }

  if (cmd === "inspect") {
    const sub = args[1] ?? "ps";
    const sock = parseFlag(args, "--socket") ?? process.env.OPENFALCON_SOCKET ?? "/tmp/miniapp-dbg.socket";
    let payload: Record<string, unknown> = {};
    if (sub === "capture" && args[2] && !args[2].startsWith("-")) {
      payload = { path: path.resolve(args[2]) };
    } else if (sub === "tap") {
      payload = { x: Number(args[2] ?? 0), y: Number(args[3] ?? 0) };
    } else if (sub === "swipe") {
      payload = {
        x1: Number(args[2] ?? 0),
        y1: Number(args[3] ?? 0),
        x2: Number(args[4] ?? 0),
        y2: Number(args[5] ?? 0),
      };
    } else if (sub === "grip" && args[2] && !args[2].startsWith("-")) {
      payload = { hand: args[2] };
    }
    const resp = await sendControlSocket(sock, `/${sub}`, payload);
    console.log(resp);
    return;
  }

  if (cmd === "verify") {
    const cwd = path.resolve(parseFlag(args, "--cwd") ?? process.cwd());
    let targetAmr = args[1] && !args[1].startsWith("-") ? path.resolve(args[1]) : "";
    if (!targetAmr) {
      const mfPath = path.join(cwd, "manifest.json");
      if (!fs.existsSync(mfPath)) {
        console.error(`[falcon verify] Missing manifest.json in ${cwd}`);
        process.exit(1);
      }
      const mf = JSON.parse(fs.readFileSync(mfPath, "utf8"));
      targetAmr = path.join(cwd, "dist", `${mf.appid}.amr`);
    }
    const res = verifyAmr(targetAmr);
    console.log(
      `[falcon verify] ${res.path}\n` +
        `  appid=${res.appId} version=${res.version} files=${res.fileCount} size=${(res.byteSize / 1024).toFixed(1)} KB\n` +
        `  openSource=${res.openSource ?? "unspecified"} sha256=${res.sha256}`
    );
    if (res.elfBinaries.length > 0) {
      console.log(`  nativeLibs=${res.elfBinaries.map((e) => `${e.path}(${e.arch})`).join(", ")}`);
    }
    for (const w of res.warnings) console.warn(`  [WARN] ${w}`);
    for (const e of res.errors) console.error(`  [FAIL] ${e}`);
    if (!res.ok) process.exit(1);
    console.log(`\x1b[32m[falcon verify] PASSED\x1b[0m`);
    return;
  }

  if (cmd === "doctor") {
    const serial = parseFlag(args, "--serial");
    const majorNode = Number(process.versions.node.split(".")[0]);
    console.log(`OpenFalcon SDK Doctor (${process.platform}/${process.arch})\n`);
    console.log(`  [${majorNode >= 20 ? "OK" : "FAIL"}] Node.js: ${process.versions.node} (requires >= 20)`);

    try {
      const bc = await compileQuickJsBc5Module("doctor.js", "export default 1;", { stripDebug: true });
      console.log(`  [${bc[0] === 0x05 ? "OK" : "FAIL"}] QuickJS BC_VERSION=5 WASM compiler (${bc.length} B)`);
    } catch (e: any) {
      console.log(`  [FAIL] QuickJS BC_VERSION=5 WASM compiler: ${e?.message ?? e}`);
    }

    try {
      const cliReq = createRequire(import.meta.url);
      const vitePluginEntry = cliReq.resolve("@openfalcon/vite-plugin");
      const req = createRequire(vitePluginEntry);
      const { Resvg } = req("@resvg/resvg-js") as { Resvg: new (s: string) => { render(): { asPng(): Buffer } } };
      const png = new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>').render().asPng();
      console.log(`  [${png.length > 8 ? "OK" : "FAIL"}] @resvg/resvg-js SVG->PNG renderer`);
    } catch (e: any) {
      console.log(`  [FAIL] @resvg/resvg-js renderer: ${e?.message ?? e}`);
    }

    const hostBin = locateHostMiniAppBinary(process.cwd());
    console.log(`  [${hostBin ? "OK" : "INFO"}] Native Host simulator: ${hostBin || "not present (will use Web Simulator --web)"}`);

    const adbBin = resolveAdbBinary();
    console.log(`  [${adbBin ? "OK" : "WARN"}] ADB CLI: ${adbBin || "not found on PATH"}`);
    if (adbBin) {
      const dev = probeOpenFalconDevice(serial);
      if (!dev.connected) {
        console.log(`  [INFO] Connected device: none (${dev.error})`);
      } else if (dev.needsAuth) {
        console.log(`  [WARN] Connected device (${dev.serial}): requires interactive 'adb shell auth'`);
      } else {
        console.log(
          `  [OK] Connected device (${dev.serial}): slot=${dev.slotId || "unknown"} runtime=${dev.runtimeVersion || "?"} apiLevel=${dev.apiLevel ?? "?"} activeApp=${dev.activeApp || "?"}`
        );
      }
    }
    return;
  }

  if (cmd === "run") {
    const cwd = path.resolve(parseFlag(args, "--cwd") ?? process.cwd());
    const serial = parseFlag(args, "--serial");
    const page = parseFlag(args, "--page") ?? "index";
    const cliFlag = parseOpenSourceFlag(args);
    if (cliFlag !== undefined) process.env.OPENFALCON_OPEN_SOURCE = cliFlag ? "1" : "0";
    await viteBuild({ root: cwd });
    const mf = JSON.parse(fs.readFileSync(path.join(cwd, "manifest.json"), "utf8"));
    const amrPath = path.join(cwd, "dist", `${mf.appid}.amr`);
    const v = verifyAmr(amrPath);
    if (!v.ok) {
      console.error(`[falcon run] Verify failed:\n  ${v.errors.join("\n  ")}`);
      process.exit(1);
    }
    const res = deployAndRunAmr(amrPath, mf.appid, { serial, page });
    if (!res.ok) {
      console.error(`[falcon run] Deploy failed: ${res.error}`);
      process.exit(1);
    }
    console.log(`\x1b[32m[falcon run]\x1b[0m Launched ${mf.appid} (${page}) on device`);
    return;
  }

  if (cmd === "logs") {
    const serial = parseFlag(args, "--serial");
    const tailStr = parseFlag(args, "--tail");
    const tail = tailStr ? Number(tailStr) : undefined;
    const mode = args.includes("--on")
      ? "on"
      : args.includes("--off")
      ? "off"
      : args.includes("--clear")
      ? "clear"
      : undefined;
    const res = readDeviceLogs({ serial, tail, mode });
    if (res.stdout) console.log(res.stdout);
    if (!res.ok) {
      console.error(res.stderr || "Failed reading device logs");
      process.exit(1);
    }
    return;
  }

  if (cmd === "dev") {
    const cwd = path.resolve(parseFlag(args, "--cwd") ?? process.cwd());
    const profKey = (parseFlag(args, "--profile") ?? "x3s").toLowerCase();
    const preset = DEVICE_PRESETS[profKey];
    if (!preset) {
      console.error(`[falcon] Unknown profile '${profKey}'. Choose one of: ${Object.keys(DEVICE_PRESETS).join(", ")}`);
      process.exit(1);
    }

    const useAdb = args.includes("--adb");
    const forceWeb = args.includes("--web");
    const forceNative = args.includes("--native");
    const portStr = parseFlag(args, "--port");
    const port = portStr ? Number(portStr) : 5173;
    const noOpen = args.includes("--no-open");

    if (useAdb) {
      const serial = parseFlag(args, "--serial");
      const mf = JSON.parse(fs.readFileSync(path.join(cwd, "manifest.json"), "utf8"));
      const appId: string = mf.appid;
      const amrPath = path.join(cwd, "dist", `${appId}.amr`);
      const watcher = await viteBuild({ root: cwd, build: { emptyOutDir: false, watch: {} } });
      if (watcher && "on" in watcher) {
        (watcher as any).on("event", (ev: any) => {
          if (ev.code === "BUNDLE_END") {
            const dep = deployAndRunAmr(amrPath, appId, { serial, page: "index" });
            if (dep.ok) console.log(`\x1b[32m[falcon dev --adb]\x1b[0m Pushed & restarted ${appId}`);
            else console.error(`\x1b[31m[falcon dev --adb]\x1b[0m Deploy failed: ${dep.error}`);
          }
        });
      }
      return;
    }

    const hostBin = locateHostMiniAppBinary(cwd);
    if (forceWeb || (!forceNative && !hostBin)) {
      await startWebSimulator({
        cwd,
        preset,
        port,
        openBrowser: !noOpen,
      });
      return;
    }

    if (!hostBin) {
      console.error(
        "[falcon] Native host simulator binary not found. Use `falcon dev --web` or set OPENFALCON_HOST_BIN."
      );
      process.exit(1);
    }

    const mf = JSON.parse(fs.readFileSync(path.join(cwd, "manifest.json"), "utf8"));
    const appId: string = mf.appid;
    const distDir = path.join(cwd, "dist");

    process.env.OPENFALCON_DEV = "1";

    // Initial build (without needing to zip .amr on every watch rebuild)
    await viteBuild({ root: cwd });

    const devSandbox = fs.mkdtempSync(path.join(os.tmpdir(), `of-dev-${preset.id}-`));
    const pkgDir = path.join(devSandbox, "pkg");
    const dataDir = path.join(devSandbox, "data");
    const sharedDir = path.join(devSandbox, "shared");
    const tmpDir = path.join(devSandbox, "tmp");
    fs.mkdirSync(pkgDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(sharedDir, { recursive: true });
    fs.mkdirSync(tmpDir, { recursive: true });

    const linkType = process.platform === "win32" ? "junction" : "dir";
    const appLink = path.join(pkgDir, appId);
    fs.symlinkSync(distDir, appLink, linkType);

    const role = mf.openfalcon?.role as string | undefined;
    const isLauncherRole = role === "launcher";
    const isSysUiRole = role === "sysui";

    const packageEntries: Array<Record<string, unknown>> = [
      {
        appid: appId,
        appName: mf.appName || appId,
        version: mf.version || "1.0.0",
        path: appLink,
      },
    ];

    if (isLauncherRole) {
      const sampleAppDir = locateTemplateDir("app");
      const sampleDist = sampleAppDir ? path.join(sampleAppDir, "dist") : null;
      if (sampleDist && fs.existsSync(path.join(sampleDist, "manifest.json"))) {
        const sampleMf = JSON.parse(fs.readFileSync(path.join(sampleDist, "manifest.json"), "utf8"));
        const sampleId = sampleMf.appid || "org.openpen.starter";
        if (sampleId !== appId) {
          const sampleLink = path.join(pkgDir, sampleId);
          fs.symlinkSync(sampleDist, sampleLink, linkType);
          packageEntries.push({
            appid: sampleId,
            appName: sampleMf.appName || sampleId,
            version: sampleMf.version || "1.0.0",
            path: sampleLink,
          });
        }
      }
    }

    const packagesJsonPath = path.join(pkgDir, "packages.json");
    fs.writeFileSync(
      packagesJsonPath,
      JSON.stringify({ packages: packageEntries }, null, 2)
    );

    if (isLauncherRole || isSysUiRole) {
      fs.writeFileSync(
        path.join(tmpDir, "openfalcon_shell_prefs.json"),
        JSON.stringify(
          {
            shellMode: "openfalcon",
            selectedHomeAppId: isLauncherRole ? appId : "openpen-home",
            selectedSysUiAppId: isSysUiRole ? appId : "openfalcon-sysui",
          },
          null,
          2
        ) + "\n"
      );
    }

    const sockPath = parseFlag(args, "--socket") ?? path.join(devSandbox, "miniapp-dbg.socket");
    const devProfilePath = path.join(devSandbox, "device_profile.json");
    fs.writeFileSync(
      devProfilePath,
      JSON.stringify(
        {
          boardId: preset.boardId,
          platformId: preset.platformId,
          shortModel: preset.shortModel,
          deviceModel: preset.deviceModel,
          osName: "OpenPenOS-Sim",
          defaultHomeAppId: isLauncherRole ? appId : "openpen-home",
          topPanelAppId: isSysUiRole ? appId : "openfalcon-sysui",
          ...(isLauncherRole ? { stockHomeAppId: "8080222437664451" } : {}),
          ...(isSysUiRole
            ? {
                protectedResidentAppIds: [appId],
                quirks: { enableStockEdgeGestures: true },
              }
            : {}),
          screen: {
            width: preset.width,
            height: preset.height,
            stripMode: false,
            supportsLeftHandMode: preset.supportsLeftHandMode,
            gripRightRotates180: preset.supportsLeftHandMode,
          },
          memory: {
            jsHeapLimitMB: preset.jsHeapLimitMB,
            maxIdleBackgroundApps: isSysUiRole
              ? Math.max(2, preset.maxIdleBackgroundApps)
              : preset.maxIdleBackgroundApps,
            imageCacheMaxMB: preset.imageCacheMaxMB,
          },
          storage: {
            tempDir: tmpDir,
            sharedDir,
            packageRegistryFiles: [packagesJsonPath],
            packageSearchRoots: [pkgDir],
            appDataRoot: dataDir,
          },
        },
        null,
        2
      )
    );

    console.log(
      `\x1b[36m[falcon dev]\x1b[0m Launching ${appId} on ${preset.shortModel} (${preset.width}x${preset.height}, tier=${preset.tier})`
    );
    console.log(`\x1b[36m[falcon dev]\x1b[0m Control socket: ${sockPath}`);

    const sim = spawn(
      hostBin,
      ["--windowed", "--profile", devProfilePath, "--socket", sockPath, "--app", appId],
      {
        stdio: "inherit",
        env: { ...process.env, OPENFALCON_WINDOWED: "1" },
      }
    );

    const watcher = await viteBuild({
      root: cwd,
      build: {
        emptyOutDir: false,
        watch: {},
      },
    });

    if (watcher && "on" in watcher) {
      let firstBundle = true;
      (watcher as any).on("event", async (ev: any) => {
        if (ev.code === "BUNDLE_END") {
          if (firstBundle) {
            firstBundle = false;
            return;
          }
          try {
            await sendControlSocket(sockPath, "/kill", { appid: appId });
            await sendControlSocket(sockPath, "/start", { appid: appId, page: "index" });
            console.log(`\x1b[32m[falcon dev]\x1b[0m Hot-reloaded ${appId}`);
          } catch {
            // Simulator may be shutting down
          }
        }
      });
    }

    const cleanup = () => {
      try {
        if (watcher && "close" in watcher) (watcher as any).close();
      } catch {}
      try {
        sim.kill("SIGTERM");
      } catch {}
      fs.rmSync(devSandbox, { recursive: true, force: true });
      process.exit(0);
    };
    process.on("SIGINT", cleanup);
    process.on("SIGTERM", cleanup);
    sim.on("exit", cleanup);
    return;
  }

  console.error(`[falcon] Unknown command '${cmd}'. Run 'falcon --help' for usage.`);
  process.exit(1);
}

runCli().catch((err) => {
  console.error("[falcon] Error:", err);
  process.exit(1);
});

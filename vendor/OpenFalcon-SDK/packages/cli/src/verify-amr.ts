// SPDX-License-Identifier: MIT
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as zlib from "node:zlib";

export interface ZipEntryRecord {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  isDirectory: boolean;
}

export interface ElfSummary {
  path: string;
  arch: "aarch64" | "arm32" | "x86_64" | "unknown";
  valid: boolean;
}

export interface VerifyAmrResult {
  ok: boolean;
  path: string;
  appId: string;
  appName: string;
  version: string;
  openSource?: boolean;
  fileCount: number;
  byteSize: number;
  sha256: string;
  elfBinaries: ElfSummary[];
  errors: string[];
  warnings: string[];
}

export function parseZipEntries(zipBuf: Buffer): ZipEntryRecord[] {
  if (zipBuf.length < 22) {
    throw new Error("Archive is smaller than minimum ZIP header (22 bytes)");
  }
  let eocdOffset = -1;
  const searchMin = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= searchMin; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Missing ZIP End of Central Directory signature");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const entries: ZipEntryRecord[] = [];
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > zipBuf.length || zipBuf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error(`Corrupted ZIP Central Directory header at entry #${i}`);
    }
    const method = zipBuf.readUInt16LE(ptr + 10);
    const compressedSize = zipBuf.readUInt32LE(ptr + 20);
    const uncompressedSize = zipBuf.readUInt32LE(ptr + 24);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(ptr + 42);
    const name = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isDirectory: name.endsWith("/"),
    });
    ptr += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

export function readZipEntryBuffer(zipBuf: Buffer, entry: ZipEntryRecord): Buffer {
  const off = entry.localHeaderOffset;
  if (off + 30 > zipBuf.length || zipBuf.readUInt32LE(off) !== 0x04034b50) {
    throw new Error(`Invalid local file header for '${entry.name}'`);
  }
  const nameLen = zipBuf.readUInt16LE(off + 26);
  const extraLen = zipBuf.readUInt16LE(off + 28);
  const dataStart = off + 30 + nameLen + extraLen;
  const raw = zipBuf.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.method === 0) return Buffer.from(raw);
  if (entry.method === 8) return zlib.inflateRawSync(raw);
  throw new Error(`Unsupported ZIP compression method ${entry.method} for '${entry.name}'`);
}

function inspectElf(entryPath: string, data: Buffer): ElfSummary {
  if (
    data.length < 20 ||
    data[0] !== 0x7f ||
    data[1] !== 0x45 ||
    data[2] !== 0x4c ||
    data[3] !== 0x46
  ) {
    return { path: entryPath, arch: "unknown", valid: false };
  }
  const machine = data.readUInt16LE(18);
  const arch: ElfSummary["arch"] =
    machine === 0xb7
      ? "aarch64"
      : machine === 0x28
      ? "arm32"
      : machine === 0x3e
      ? "x86_64"
      : "unknown";
  return { path: entryPath, arch, valid: true };
}

export function verifyAmr(amrPath: string): VerifyAmrResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const elfBinaries: ElfSummary[] = [];

  if (!fs.existsSync(amrPath)) {
    return {
      ok: false,
      path: amrPath,
      appId: "",
      appName: "",
      version: "",
      fileCount: 0,
      byteSize: 0,
      sha256: "",
      elfBinaries,
      errors: [`File not found: ${amrPath}`],
      warnings,
    };
  }

  const zipBuf = fs.readFileSync(amrPath);
  const sha256 = crypto.createHash("sha256").update(zipBuf).digest("hex");
  let entries: ZipEntryRecord[] = [];
  try {
    entries = parseZipEntries(zipBuf);
  } catch (err) {
    return {
      ok: false,
      path: amrPath,
      appId: "",
      appName: "",
      version: "",
      fileCount: 0,
      byteSize: zipBuf.length,
      sha256,
      elfBinaries,
      errors: [err instanceof Error ? err.message : String(err)],
      warnings,
    };
  }

  const entryMap = new Map<string, ZipEntryRecord>();
  for (const ent of entries) {
    if (ent.name.includes("\\")) {
      errors.push(`ZIP entry contains Windows backslash path separator: '${ent.name}'`);
    }
    if (ent.name.startsWith("/") || ent.name.split("/").includes("..")) {
      errors.push(`Unsafe ZIP entry path: '${ent.name}'`);
    }
    entryMap.set(ent.name, ent);
  }

  let appId = "";
  let appName = "";
  let version = "";
  let openSource: boolean | undefined;

  const manifestEnt = entryMap.get("manifest.json");
  if (!manifestEnt) {
    errors.push("Missing required manifest.json at archive root");
  } else {
    try {
      const mf = JSON.parse(readZipEntryBuffer(zipBuf, manifestEnt).toString("utf8"));
      appId = String(mf.appid ?? "");
      appName = String(mf.appName ?? "");
      version = String(mf.version ?? "");
      if (!appId) errors.push("manifest.json missing non-empty 'appid'");
      if (!appName) warnings.push("manifest.json missing 'appName'");
      if (!version) warnings.push("manifest.json missing 'version'");

      const ofCfg = mf.openfalcon;
      if (!ofCfg || typeof ofCfg !== "object") {
        warnings.push("manifest.json missing 'openfalcon' block (legacy app package)");
      } else {
        openSource = typeof ofCfg.openSource === "boolean" ? ofCfg.openSource : undefined;
        const runtimeKind = String(ofCfg.runtime || "quickjs");
        if (runtimeKind === "flutter-v1") {
          const hasFlutterSo =
            entryMap.has("of_flutter/libapp.so") ||
            entryMap.has("of_flutter/libapp_x64.so");
          if (!hasFlutterSo) {
            errors.push("runtime='flutter-v1' requires of_flutter/libapp.so or of_flutter/libapp_x64.so");
          }
          if (!entryMap.has("app.js.bin") && !entryMap.has("of_app/app.js")) {
            warnings.push("flutter-v1 package missing stock fallback stub 'app.js.bin'");
          }
        } else if (runtimeKind === "native-game-v1") {
          const gameBins = Array.from(entryMap.keys()).filter((k) => k.startsWith("of_game/bin/game_"));
          if (gameBins.length === 0) {
            errors.push("runtime='native-game-v1' requires at least one binary under 'of_game/bin/game_*'");
          }
          if (!entryMap.has("app.js.bin") && !entryMap.has("of_app/app.js")) {
            warnings.push("native-game-v1 package missing stock fallback stub 'app.js.bin'");
          }
        } else {
          const entryPath = String(ofCfg.entry || "of_app/app.js");
          if (openSource === false) {
            const binPath = entryPath.endsWith(".bin") ? entryPath : `${entryPath}.bin`;
            const binEnt = entryMap.get(binPath);
            if (!binEnt) {
              errors.push(`openSource=false requires precompiled bytecode '${binPath}'`);
            } else {
              const bytes = readZipEntryBuffer(zipBuf, binEnt);
              if (bytes.length === 0 || bytes[0] !== 0x05) {
                errors.push(
                  `'${binPath}' does not start with QuickJS BC_VERSION=5 tag (0x05)`
                );
              }
            }
            for (const k of entryMap.keys()) {
              if (k.startsWith("of_app/") && k.endsWith(".js")) {
                warnings.push(`openSource=false archive still contains JS source '${k}'`);
              }
            }
          } else {
            const jsEnt = entryMap.get(entryPath);
            const binEnt = entryMap.get(`${entryPath}.bin`);
            if (!jsEnt && !binEnt) {
              errors.push(`Missing OpenFalcon entry '${entryPath}' (or '${entryPath}.bin')`);
            }
          }
        }
        if (ofCfg.intents !== undefined) {
          if (!Array.isArray(ofCfg.intents)) {
            errors.push("manifest.json openfalcon.intents must be an array");
          } else {
            ofCfg.intents.forEach((rule: any, idx: number) => {
              if (!rule || typeof rule !== "object" || Array.isArray(rule)) {
                errors.push(`manifest.json openfalcon.intents[${idx}] must be an object`);
                return;
              }
              const hasActions = Array.isArray(rule.actions) && rule.actions.length > 0 &&
                rule.actions.every((a: unknown) => typeof a === "string" && a.trim().length > 0);
              const hasSingleAction = typeof rule.action === "string" && rule.action.trim().length > 0;
              if (!hasActions && !hasSingleAction) {
                errors.push(`manifest.json openfalcon.intents[${idx}] missing non-empty 'actions' string array`);
              }
              for (const arrField of ["extensions", "mimeTypes", "schemes"]) {
                if (rule[arrField] !== undefined &&
                    (!Array.isArray(rule[arrField]) ||
                     !rule[arrField].every((x: unknown) => typeof x === "string" && x.length > 0))) {
                  errors.push(`manifest.json openfalcon.intents[${idx}].${arrField} must be a non-empty string array`);
                }
              }
              if (rule.page !== undefined && (typeof rule.page !== "string" || !rule.page.trim())) {
                errors.push(`manifest.json openfalcon.intents[${idx}].page must be a non-empty string`);
              }
              if (rule.priority !== undefined && typeof rule.priority !== "number") {
                errors.push(`manifest.json openfalcon.intents[${idx}].priority must be a number`);
              }
            });
          }
        }
      }
    } catch (err) {
      errors.push(
        `Invalid manifest.json: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  for (const stub of ["app.js.bin", "index.js.bin"]) {
    const stubEnt = entryMap.get(stub);
    if (!stubEnt) {
      warnings.push(`Missing stock fallback stub '${stub}'`);
    } else {
      const buf = readZipEntryBuffer(zipBuf, stubEnt);
      if (buf.length === 0 || buf[0] !== 0x01) {
        errors.push(`Stock fallback stub '${stub}' is not QuickJS BC_VERSION=1 (0x01)`);
      }
    }
  }

  for (const [name, ent] of entryMap.entries()) {
    if ((name.endsWith(".so") || name.startsWith("of_game/bin/game_")) && !ent.isDirectory) {
      const elf = inspectElf(name, readZipEntryBuffer(zipBuf, ent));
      elfBinaries.push(elf);
      if (!elf.valid) {
        errors.push(`Invalid ELF header in native binary '${name}'`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    path: amrPath,
    appId,
    appName,
    version,
    openSource,
    fileCount: entries.length,
    byteSize: zipBuf.length,
    sha256,
    elfBinaries,
    errors,
    warnings,
  };
}

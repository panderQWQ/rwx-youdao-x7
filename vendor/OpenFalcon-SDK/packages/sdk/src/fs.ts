// SPDX-License-Identifier: MIT
import type {
  FileStatInfo,
  FsCopyOptions,
  FsRangeOptions,
  StorageSpaceInfo,
  VirtualUri,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function fsMod(): any {
  const m = getNativeModule("fs");
  if (!m) throw new Error("[OpenFalcon SDK] Native 'fs' module unavailable");
  return m;
}

function toBytes(res: unknown): Uint8Array {
  if (res instanceof Uint8Array) return res;
  if (res instanceof ArrayBuffer) return new Uint8Array(res);
  if (ArrayBuffer.isView(res)) {
    return new Uint8Array(res.buffer, res.byteOffset, res.byteLength);
  }
  return new Uint8Array(0);
}

export function existsSync(uri: VirtualUri | string): boolean {
  return Boolean(fsMod().existsSync?.(uri));
}

export async function exists(uri: VirtualUri | string): Promise<boolean> {
  const m = fsMod();
  return m.exists ? Boolean(await m.exists(uri)) : Boolean(m.existsSync?.(uri));
}

export function mkdirSync(uri: VirtualUri | string, recursive = true): boolean {
  return Boolean(fsMod().mkdirSync?.(uri, { recursive }));
}

export async function mkdir(uri: VirtualUri | string, recursive = true): Promise<boolean> {
  const m = fsMod();
  return m.mkdir ? Boolean(await m.mkdir(uri, { recursive })) : Boolean(m.mkdirSync?.(uri, { recursive }));
}

export function readTextSync(uri: VirtualUri | string): string {
  const res = fsMod().readFileSync(uri, "utf8");
  return typeof res === "string" ? res : String(res ?? "");
}

export async function readText(uri: VirtualUri | string): Promise<string> {
  const m = fsMod();
  const res = m.readFile ? await m.readFile(uri, "utf8") : m.readFileSync(uri, "utf8");
  return typeof res === "string" ? res : String(res ?? "");
}

export function readBytesSync(uri: VirtualUri | string): Uint8Array {
  const res = fsMod().readFileSync(uri, "buffer");
  return toBytes(res);
}

export async function readBytes(uri: VirtualUri | string): Promise<Uint8Array> {
  const m = fsMod();
  const res = m.readFile ? await m.readFile(uri, "buffer") : m.readFileSync(uri, "buffer");
  return toBytes(res);
}

export function writeTextSync(uri: VirtualUri | string, content: string): boolean {
  return Boolean(fsMod().writeFileSync(uri, content));
}

export async function writeText(uri: VirtualUri | string, content: string): Promise<boolean> {
  const m = fsMod();
  return m.writeFile ? Boolean(await m.writeFile(uri, content)) : Boolean(m.writeFileSync(uri, content));
}

export function writeBytesSync(uri: VirtualUri | string, data: ArrayBuffer | Uint8Array): boolean {
  return Boolean(fsMod().writeFileSync(uri, data));
}

export async function writeBytes(
  uri: VirtualUri | string,
  data: ArrayBuffer | Uint8Array
): Promise<boolean> {
  const m = fsMod();
  return m.writeFile ? Boolean(await m.writeFile(uri, data)) : Boolean(m.writeFileSync(uri, data));
}

export function appendTextSync(uri: VirtualUri | string, content: string): boolean {
  return Boolean(fsMod().writeFileSync(uri, content, "a"));
}

export async function appendText(uri: VirtualUri | string, content: string): Promise<boolean> {
  const m = fsMod();
  return m.writeFile ? Boolean(await m.writeFile(uri, content, "a")) : Boolean(m.writeFileSync(uri, content, "a"));
}

export function readJsonSync<T = unknown>(uri: VirtualUri | string, fallback?: T): T {
  try {
    if (!existsSync(uri)) {
      if (fallback !== undefined) return fallback;
      throw new Error(`File not found: ${uri}`);
    }
    return JSON.parse(readTextSync(uri)) as T;
  } catch (err) {
    if (fallback !== undefined) return fallback;
    throw err;
  }
}

export function writeJsonSync(uri: VirtualUri | string, value: unknown): boolean {
  return writeTextSync(uri, JSON.stringify(value));
}

export function listDirSync(uri: VirtualUri | string): string[] {
  const res = fsMod().readdirSync?.(uri);
  return Array.isArray(res) ? res : [];
}

export async function listDir(uri: VirtualUri | string): Promise<string[]> {
  const m = fsMod();
  const res = m.readdir ? await m.readdir(uri) : m.readdirSync?.(uri);
  return Array.isArray(res) ? res : [];
}

function mapStat(s: any): FileStatInfo | null {
  if (!s) return null;
  return {
    size: Number(s.size) || 0,
    mtimeMs: Number(s.mtimeMs ?? s.mtime) || 0,
    isFile: typeof s.isFile === "function" ? Boolean(s.isFile()) : Boolean(s.isFile),
    isDirectory: typeof s.isDirectory === "function" ? Boolean(s.isDirectory()) : Boolean(s.isDirectory),
  };
}

export function statSync(uri: VirtualUri | string): FileStatInfo | null {
  return mapStat(fsMod().statSync?.(uri));
}

export async function stat(uri: VirtualUri | string): Promise<FileStatInfo | null> {
  const m = fsMod();
  const s = m.stat ? await m.stat(uri) : m.statSync?.(uri);
  return mapStat(s);
}

export function removeSync(uri: VirtualUri | string): boolean {
  const m = fsMod();
  if (m.rmSync) return Boolean(m.rmSync(uri, { recursive: true, force: true }));
  if (m.unlinkSync) return Boolean(m.unlinkSync(uri));
  return false;
}

export async function remove(uri: VirtualUri | string): Promise<boolean> {
  const m = fsMod();
  if (m.rm) return Boolean(await m.rm(uri, { recursive: true, force: true }));
  if (m.unlink) return Boolean(await m.unlink(uri));
  return removeSync(uri);
}

export function renameSync(srcUri: VirtualUri | string, destUri: VirtualUri | string): boolean {
  return Boolean(fsMod().renameSync?.(srcUri, destUri));
}

export async function rename(srcUri: VirtualUri | string, destUri: VirtualUri | string): Promise<boolean> {
  const m = fsMod();
  return m.rename ? Boolean(await m.rename(srcUri, destUri)) : renameSync(srcUri, destUri);
}

export function copyFileSync(
  srcUri: VirtualUri | string,
  destUri: VirtualUri | string,
  opts?: FsCopyOptions
): boolean {
  const m = fsMod();
  if (opts?.overwrite === false && existsSync(destUri)) return false;
  return Boolean(m.copyFileSync?.(srcUri, destUri));
}

export async function copyFile(
  srcUri: VirtualUri | string,
  destUri: VirtualUri | string,
  opts?: FsCopyOptions
): Promise<boolean> {
  const m = fsMod();
  if (opts?.overwrite === false && (await exists(destUri))) return false;
  return m.copyFile ? Boolean(await m.copyFile(srcUri, destUri)) : copyFileSync(srcUri, destUri, opts);
}

export function readRangeSync(uri: VirtualUri | string, opts: FsRangeOptions = {}): Uint8Array {
  const offset = Math.max(0, Number(opts.offset ?? 0));
  const length = opts.length !== undefined ? Math.max(0, Number(opts.length)) : undefined;
  const res =
    length !== undefined
      ? fsMod().readRangeSync?.(uri, offset, length)
      : fsMod().readRangeSync?.(uri, offset);
  return toBytes(res);
}

export async function readRange(uri: VirtualUri | string, opts: FsRangeOptions = {}): Promise<Uint8Array> {
  const m = fsMod();
  const offset = Math.max(0, Number(opts.offset ?? 0));
  const length = opts.length !== undefined ? Math.max(0, Number(opts.length)) : undefined;
  if (m.readRange) {
    const res =
      length !== undefined ? await m.readRange(uri, offset, length) : await m.readRange(uri, offset);
    return toBytes(res);
  }
  return readRangeSync(uri, opts);
}

export function writeRangeSync(
  uri: VirtualUri | string,
  data: ArrayBuffer | Uint8Array | string,
  offset = 0
): boolean {
  const n = Number(fsMod().writeRangeSync?.(uri, Math.max(0, offset), data));
  return Number.isFinite(n) && n >= 0;
}

export function getStorageSpace(uri: VirtualUri | string = "data://"): StorageSpaceInfo | null {
  const res = fsMod().statvfs?.(uri);
  if (!res || typeof res !== "object") return null;
  return {
    path: String(res.path ?? ""),
    totalBytes: Number(res.totalBytes ?? 0),
    freeBytes: Number(res.freeBytes ?? 0),
    availableBytes: Number(res.availableBytes ?? 0),
    usedBytes: Number(res.usedBytes ?? 0),
  };
}

export function joinPath(...parts: string[]): string {
  const nonEmpty = parts.filter((p) => typeof p === "string" && p.length > 0);
  if (nonEmpty.length === 0) return "";
  const first = nonEmpty[0];
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)(.*)$/.exec(first);
  const prefix = schemeMatch ? schemeMatch[1] : first.startsWith("/") ? "/" : "";
  const rawSegs: string[] = [];
  if (schemeMatch) {
    rawSegs.push(...schemeMatch[2].split("/"));
  } else {
    rawSegs.push(...first.split("/"));
  }
  for (let i = 1; i < nonEmpty.length; i++) {
    rawSegs.push(...nonEmpty[i].split("/"));
  }
  const clean = rawSegs.filter((s) => s.length > 0 && s !== ".");
  const out: string[] = [];
  for (const s of clean) {
    if (s === "..") {
      if (out.length > 0 && out[out.length - 1] !== "..") out.pop();
      else if (!prefix) out.push("..");
    } else {
      out.push(s);
    }
  }
  return prefix + out.join("/");
}

export function dirname(uriOrPath: string): string {
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)(.*)$/.exec(uriOrPath);
  const prefix = schemeMatch ? schemeMatch[1] : "";
  const rest = (schemeMatch ? schemeMatch[2] : uriOrPath).replace(/\/+$/, "");
  const idx = rest.lastIndexOf("/");
  if (idx < 0) return prefix || ".";
  if (idx === 0) return prefix || "/";
  return prefix + rest.slice(0, idx);
}

export function basename(uriOrPath: string): string {
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)(.*)$/.exec(uriOrPath);
  const rest = (schemeMatch ? schemeMatch[2] : uriOrPath).replace(/\/+$/, "");
  const idx = rest.lastIndexOf("/");
  return idx >= 0 ? rest.slice(idx + 1) : rest;
}

export function extname(uriOrPath: string): string {
  const base = basename(uriOrPath);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot) : "";
}

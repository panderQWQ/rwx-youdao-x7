// SPDX-License-Identifier: MIT
import type { VirtualUri, ZipEntryInfo, ZipPackResult } from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function zipMod(): any {
  const m = getNativeModule("zip");
  if (!m) throw new Error("[OpenFalcon SDK] Native 'zip' module unavailable");
  return m;
}

export async function packDir(
  srcDirUri: VirtualUri | string,
  destZipUri: VirtualUri | string
): Promise<ZipPackResult> {
  const res = await zipMod().packDir(srcDirUri, destZipUri);
  return {
    ok: Boolean(res?.ok),
    path: String(destZipUri),
    entries: Number(res?.entries ?? res?.fileCount ?? 0),
    bytesWritten: Number(res?.bytesWritten ?? res?.byteSize ?? 0),
    error: typeof res?.error === "string" && res.error ? res.error : undefined,
  };
}

export async function extractZip(
  zipUri: VirtualUri | string,
  destDirUri: VirtualUri | string
): Promise<boolean> {
  const z = zipMod();
  if (typeof z.unzip === "function") return Boolean(await z.unzip(zipUri, destDirUri));
  if (typeof z.extract === "function") return Boolean(await z.extract(zipUri, destDirUri));
  throw new Error("[OpenFalcon SDK] Native 'zip.unzip' unavailable");
}

export async function listZip(zipUri: VirtualUri | string): Promise<ZipEntryInfo[]> {
  const list = await zipMod().list(zipUri);
  if (!Array.isArray(list)) return [];
  return list.map((e: any) => ({
    name: String(e?.name ?? ""),
    size: Number(e?.size ?? 0),
    compressedSize: Number(e?.compressedSize ?? 0),
    isDirectory: Boolean(e?.isDirectory),
  }));
}

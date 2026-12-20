// SPDX-License-Identifier: MIT
import type { AsrLevelEvent, AsrResultEvent, ScanResultEvent, VirtualUri } from "@openfalcon/types";
import { getNativeModule } from "./native.js";

export function onScanResult(listener: (event: ScanResultEvent) => void): () => void {
  const ocr = getNativeModule("ocr");
  if (!ocr?.on) return () => {};
  const handler = (raw: any) => {
    listener({
      text: String(raw?.text ?? raw?.ocrResult ?? raw?.result ?? ""),
      ok: raw?.ok !== false,
      singleLine: Boolean(raw?.single_line ?? raw?.singleLine),
      elapsedMs: Number(raw?.elapsed_ms ?? raw?.elapsedMs) || undefined,
      imagePath: typeof raw?.image_path === "string" ? raw.image_path : undefined,
    });
  };
  ocr.on("scanResult", handler);
  return () => {
    ocr.off?.("scanResult", handler);
  };
}

export function onScanStart(listener: () => void): () => void {
  const ocr = getNativeModule("ocr");
  if (!ocr?.on) return () => {};
  ocr.on("scanStart", listener);
  return () => {
    ocr.off?.("scanStart", listener);
  };
}

export async function recognizeImageFile(
  uri: VirtualUri | string,
  opts?: { singleLine?: boolean }
): Promise<ScanResultEvent> {
  const ocr = getNativeModule("ocr");
  if (!ocr?.recognizeFile) {
    throw new Error("[OpenFalcon SDK] On-device OCR module unavailable on this firmware");
  }
  const res: any = await ocr.recognizeFile({
    path: uri,
    singleLine: Boolean(opts?.singleLine),
  });
  return {
    text: String(res?.text ?? res?.result ?? ""),
    ok: res?.ok !== false,
  };
}

export async function startVoiceInput(source = "app"): Promise<void> {
  const asr = getNativeModule("asr");
  await asr?.start?.({ source });
}

export async function stopVoiceInput(): Promise<AsrResultEvent | null> {
  const asr = getNativeModule("asr");
  if (!asr?.stop) return null;
  const res: any = await asr.stop();
  if (!res) return null;
  return {
    text: String(res?.text ?? res?.result ?? ""),
    ok: res?.ok !== false,
  };
}

export function onVoiceResult(listener: (event: AsrResultEvent) => void): () => void {
  const asr = getNativeModule("asr");
  if (!asr?.on) return () => {};
  const handler = (raw: any) => {
    listener({
      text: String(raw?.text ?? raw?.asrResult ?? raw?.result ?? ""),
      ok: raw?.ok !== false,
      lang: typeof raw?.lang === "string" ? raw.lang : undefined,
    });
  };
  asr.on("asrResult", handler);
  return () => {
    asr.off?.("asrResult", handler);
  };
}

export function onVoiceLevel(listener: (event: AsrLevelEvent) => void): () => void {
  const asr = getNativeModule("asr");
  if (!asr?.on) return () => {};
  asr.on("asrLevel", listener);
  return () => {
    asr.off?.("asrLevel", listener);
  };
}

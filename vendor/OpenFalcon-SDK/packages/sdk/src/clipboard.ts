// SPDX-License-Identifier: MIT
import { getNativeModule } from "./native.js";

export function getClipboardTextSync(): string {
  const ofMod = getNativeModule("openfalcon");
  if (typeof ofMod?.getClipboardText === "function") {
    return String(ofMod.getClipboardText());
  }
  return "";
}

export async function getClipboardText(): Promise<string> {
  const navClip = (globalThis as any).navigator?.clipboard;
  if (navClip && typeof navClip.readText === "function") {
    return String(await navClip.readText());
  }
  return getClipboardTextSync();
}

export async function setClipboardText(text: string): Promise<boolean> {
  const str = String(text ?? "");
  const ofMod = getNativeModule("openfalcon");
  if (typeof ofMod?.setClipboardText === "function") {
    return Boolean(ofMod.setClipboardText(str));
  }
  const navClip = (globalThis as any).navigator?.clipboard;
  if (navClip && typeof navClip.writeText === "function") {
    await navClip.writeText(str);
    return true;
  }
  return false;
}

export async function clearClipboard(): Promise<boolean> {
  const ofMod = getNativeModule("openfalcon");
  if (typeof ofMod?.clearClipboard === "function") {
    return Boolean(ofMod.clearClipboard());
  }
  return setClipboardText("");
}

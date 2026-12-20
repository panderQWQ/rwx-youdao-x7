// SPDX-License-Identifier: MIT
import type { DeviceCapability, RuntimeInfo, VirtualUri } from "@openfalcon/types";
import { getNativeModule } from "./native.js";

export function getRuntimeInfo(): RuntimeInfo {
  if (globalThis.__openfalcon__?.getRuntimeInfo) {
    return globalThis.__openfalcon__.getRuntimeInfo();
  }
  const mod = getNativeModule("openfalcon");
  if (mod?.getRuntimeInfo) {
    return mod.getRuntimeInfo();
  }
  const env = globalThis.$falcon?.env ?? {};
  return {
    engine: "OpenFalcon",
    version: "0.2.0",
    apiLevel: 1,
    tier: "pro",
    boardId: "unknown",
    platformId: env.platform ?? "x3s_platform",
    shortModel: env.deviceModel ?? "OpenFalcon",
    deviceModel: env.deviceModel ?? "OpenFalcon Device",
    osName: env.osName ?? "OpenPenOS",
    screenWidth: Number(env.screenWidth) || 800,
    screenHeight: Number(env.screenHeight) || 254,
    displayBpp: 32,
    supportsLeftHandMode: true,
    gpuAccelerated: false,
    renderer: "Cairo-SHM",
    maxIdleBackgroundApps: 2,
    jsHeapLimitBytes: 96 * 1024 * 1024,
    imageCacheMaxBytes: 32 * 1024 * 1024,
  };
}

export function hasCapability(cap: DeviceCapability): boolean {
  if (globalThis.__openfalcon__?.hasCapability) {
    return globalThis.__openfalcon__.hasCapability(cap);
  }
  const mod = getNativeModule("openfalcon");
  return Boolean(mod?.hasCapability?.(cap));
}

export function getCapabilities(): string[] {
  if (globalThis.__openfalcon__?.getCapabilities) {
    return globalThis.__openfalcon__.getCapabilities();
  }
  const mod = getNativeModule("openfalcon");
  return mod?.getCapabilities?.() ?? [];
}

export function resolvePath(uri: VirtualUri | string): string {
  if (globalThis.__openfalcon__?.resolvePath) {
    return globalThis.__openfalcon__.resolvePath(uri);
  }
  const mod = getNativeModule("openfalcon");
  return mod?.resolvePath ? String(mod.resolvePath(uri)) : String(uri);
}

/**
 * Converts a Strip Pixel (`spx`) measurement into logical viewport pixels
 * against the given design height (default `240`).
 */
export function spxToPx(spx: number, designHeight = 240): number {
  const vh = getRuntimeInfo().screenHeight || 240;
  return (vh * spx) / (designHeight > 1 ? designHeight : 240);
}

/**
 * Converts logical viewport pixels back into Strip Pixels (`spx`).
 */
export function pxToSpx(px: number, designHeight = 240): number {
  const vh = getRuntimeInfo().screenHeight || 240;
  return (px * (designHeight > 1 ? designHeight : 240)) / (vh > 1 ? vh : 240);
}

export function isLiteTier(): boolean {
  return getRuntimeInfo().tier === "lite";
}

export function isProTier(): boolean {
  return getRuntimeInfo().tier === "pro";
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, Number(ms) || 0));
  });
}

export function debounce<T extends (...args: any[]) => any>(
  fn: T,
  waitMs = 150
): ((...args: Parameters<T>) => void) & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wrapped = (...args: Parameters<T>) => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn(...args);
    }, Math.max(0, waitMs));
  };
  wrapped.cancel = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
  return wrapped;
}

export function throttle<T extends (...args: any[]) => any>(
  fn: T,
  intervalMs = 150
): ((...args: Parameters<T>) => void) & { cancel: () => void } {
  let lastRun = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wrapped = (...args: Parameters<T>) => {
    const now = Date.now();
    const remain = intervalMs - (now - lastRun);
    if (remain <= 0) {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      lastRun = now;
      fn(...args);
    } else if (timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined;
        lastRun = Date.now();
        fn(...args);
      }, remain);
    }
  };
  wrapped.cancel = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
  return wrapped;
}

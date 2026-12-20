// SPDX-License-Identifier: MIT

const modCache = new Map<string, any>();

export function getNativeModule<T = any>(name: string): T | null {
  if (modCache.has(name)) {
    return modCache.get(name) as T;
  }
  let resolved: any = null;
  try {
    if (typeof globalThis.require === "function") {
      resolved = globalThis.require(name);
    } else if (globalThis.$falcon?.jsapi) {
      resolved = globalThis.$falcon.jsapi[name];
    }
  } catch {
    resolved = null;
  }
  if (resolved) {
    modCache.set(name, resolved);
  }
  return resolved as T | null;
}

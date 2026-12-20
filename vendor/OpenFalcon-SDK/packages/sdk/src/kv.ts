// SPDX-License-Identifier: MIT
import { existsSync, readJsonSync, removeSync, writeJsonSync } from "./fs.js";
import { getNativeModule } from "./native.js";

function storageMod(): any {
  return globalThis.$falcon?.storage ?? getNativeModule("storage");
}

export function kvGet(key: string): string | null {
  const s = storageMod();
  if (!s) return null;
  if (typeof s.getItemSync === "function") return s.getItemSync(key);
  if (typeof s.getSync === "function") return s.getSync(key);
  if (typeof s.getItem === "function") {
    const v = s.getItem(key);
    return typeof v === "string" ? v : null;
  }
  return null;
}

export function kvSet(key: string, value: string): void {
  const s = storageMod();
  if (!s) return;
  if (typeof s.setItemSync === "function") s.setItemSync(key, value);
  else if (typeof s.setSync === "function") s.setSync(key, value);
  else if (typeof s.setItem === "function") s.setItem(key, value);
}

export function kvGetJson<T>(key: string, fallback: T): T {
  const raw = kvGet(key);
  if (raw === null || raw === "") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function kvSetJson(key: string, value: unknown): void {
  kvSet(key, JSON.stringify(value));
}

export function kvRemove(key: string): void {
  const s = storageMod();
  if (!s) return;
  if (typeof s.removeItemSync === "function") s.removeItemSync(key);
  else if (typeof s.removeItem === "function") s.removeItem(key);
}

export function kvKeys(): string[] {
  const s = storageMod();
  const n = getNativeModule("storage");
  const raw =
    typeof s?.keysSync === "function"
      ? s.keysSync()
      : typeof s?.getKeysSync === "function"
      ? s.getKeysSync()
      : typeof s?.getAllKeys === "function"
      ? s.getAllKeys()
      : typeof n?.keysSync === "function"
      ? n.keysSync()
      : typeof n?.getKeysSync === "function"
      ? n.getKeysSync()
      : [];
  return Array.isArray(raw) ? raw.map(String) : [];
}

export function kvHas(key: string): boolean {
  return kvGet(key) !== null;
}

export function kvClear(): void {
  const s = storageMod();
  if (!s) return;
  if (typeof s.clear === "function") s.clear();
  else if (typeof s.clearStorage === "function") s.clearStorage();
}

export interface PreferencesStore {
  get(key: string, defaultValue?: string | null): string | null;
  set(key: string, value: string): void;
  getJson<T>(key: string, fallback: T): T;
  setJson(key: string, value: unknown): void;
  has(key: string): boolean;
  remove(key: string): void;
  keys(): string[];
  clear(): void;
}

/**
 * Android SharedPreferences-style namespaced KV store.
 */
export function createPreferences(namespace: string): PreferencesStore {
  const prefix = `${namespace.replace(/[^a-zA-Z0-9._-]/g, "_")}:`;
  return {
    get(key: string, defaultValue: string | null = null): string | null {
      const v = kvGet(prefix + key);
      return v === null ? defaultValue : v;
    },
    set(key: string, value: string): void {
      kvSet(prefix + key, value);
    },
    getJson<T>(key: string, fallback: T): T {
      return kvGetJson<T>(prefix + key, fallback);
    },
    setJson(key: string, value: unknown): void {
      kvSetJson(prefix + key, value);
    },
    has(key: string): boolean {
      return kvHas(prefix + key);
    },
    remove(key: string): void {
      kvRemove(prefix + key);
    },
    keys(): string[] {
      return kvKeys()
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length));
    },
    clear(): void {
      for (const k of kvKeys()) {
        if (k.startsWith(prefix)) kvRemove(k);
      }
    },
  };
}

export interface PageStateHandle<T extends Record<string, any>> {
  /** Restores saved snapshot (if evicted on 128 MB Lite devices) merged over initial defaults. */
  load(): T;
  /** Saves current snapshot to `tmp://` immediately (call in `onHide` / `beforeDestroy` or after updates). */
  save(state: T): void;
  /** Clears any saved transient snapshot for this page. */
  clear(): void;
}

/**
 * Cross-tier transient page state helper.
 * On 128 MB Lite devices (`maxIdleBackgroundApps === 0`), backgrounded apps are evicted to free RAM;
 * `definePageState` transparently snapshots and restores transient UI state via `tmp://`.
 */
export function definePageState<T extends Record<string, any>>(
  pageKey: string,
  initialState: T
): PageStateHandle<T> {
  const safeKey = pageKey.replace(/[^a-zA-Z0-9._-]/g, "_");
  const snapUri = `tmp://__page_state__/${safeKey}.json` as const;

  return {
    load(): T {
      const base = { ...initialState };
      if (!existsSync(snapUri)) return base;
      const saved = readJsonSync<Partial<T>>(snapUri, {});
      return { ...base, ...saved };
    },
    save(state: T): void {
      try {
        writeJsonSync(snapUri, state);
      } catch {
        // Ignore transient snapshot write errors
      }
    },
    clear(): void {
      try {
        removeSync(snapUri);
      } catch {
        // Ignore
      }
    },
  };
}

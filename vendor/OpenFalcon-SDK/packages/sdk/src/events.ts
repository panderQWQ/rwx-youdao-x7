// SPDX-License-Identifier: MIT
import type { BroadcastMessage } from "@openfalcon/types";
import { getNativeModule } from "./native.js";

export type EventHandler<T = unknown> = (payload: T) => void;

export interface EventBus<Events extends Record<string, any> = Record<string, any>> {
  on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void;
  once<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void;
  off<K extends keyof Events>(event: K, handler?: EventHandler<Events[K]>): void;
  emit<K extends keyof Events>(
    event: K,
    ...args: Events[K] extends void ? [] : [payload: Events[K]]
  ): number;
  clear(): void;
}

/**
 * Lightweight typed in-app EventBus.
 */
export function createEventBus<
  Events extends Record<string, any> = Record<string, any>
>(): EventBus<Events> {
  const listeners = new Map<keyof Events, Set<EventHandler<any>>>();

  const bus: EventBus<Events> = {
    on(event, handler) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(handler);
      return () => bus.off(event, handler);
    },
    once(event, handler) {
      const wrapped: EventHandler<any> = (payload) => {
        bus.off(event, wrapped);
        handler(payload);
      };
      return bus.on(event, wrapped);
    },
    off(event, handler) {
      if (!handler) {
        listeners.delete(event);
        return;
      }
      const set = listeners.get(event);
      if (set) {
        set.delete(handler);
        if (set.size === 0) listeners.delete(event);
      }
    },
    emit(event, ...args) {
      const set = listeners.get(event);
      if (!set || set.size === 0) return 0;
      const snapshot = Array.from(set);
      const payload = args[0];
      for (const fn of snapshot) {
        fn(payload);
      }
      return snapshot.length;
    },
    clear() {
      listeners.clear();
    },
  };

  return bus;
}

/**
 * Emits a cross-app broadcast message delivered to all active apps subscribed via `onBroadcast`.
 */
export function emitBroadcast<T = unknown>(action: string, payload?: T): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.emitBroadcast?.(action, payload));
}

export function onBroadcast<T = unknown>(
  action: string,
  handler: (msg: BroadcastMessage<T>) => void
): () => void {
  const ofMod = getNativeModule("openfalcon");
  if (!ofMod?.onBroadcast) {
    return () => {};
  }
  const tok = ofMod.onBroadcast(action, handler);
  return () => {
    ofMod.offBroadcast?.(tok);
  };
}

export function offBroadcast(
  actionOrTokenOrHandler: string | number | ((msg: BroadcastMessage<any>) => void),
  handler?: (msg: BroadcastMessage<any>) => void
): void {
  const ofMod = getNativeModule("openfalcon");
  if (!ofMod?.offBroadcast) return;
  if (handler !== undefined && typeof actionOrTokenOrHandler === "string") {
    ofMod.offBroadcast(actionOrTokenOrHandler, handler);
  } else {
    ofMod.offBroadcast(actionOrTokenOrHandler);
  }
}

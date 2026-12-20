// SPDX-License-Identifier: MIT
import type { NotificationItem, NotificationPostOptions } from "@openfalcon/types";
import { getNativeModule } from "./native.js";

export function postNotification(opts: NotificationPostOptions): number {
  const ofMod = getNativeModule("openfalcon");
  const id = ofMod?.postNotification?.(opts);
  return typeof id === "number" ? id : 0;
}

export function dismissNotification(id: number): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.dismissNotification?.(id));
}

export function clearNotifications(includeOngoing = false): void {
  const ofMod = getNativeModule("openfalcon");
  ofMod?.clearNotifications?.(includeOngoing);
}

export function listNotifications(): NotificationItem[] {
  const ofMod = getNativeModule("openfalcon");
  const list = ofMod?.listNotifications?.();
  return Array.isArray(list) ? (list as NotificationItem[]) : [];
}

export function openControlShade(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.openControlShade?.());
}

export function closeControlShade(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.closeControlShade?.());
}

export function markNotificationsRead(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.markNotificationsRead?.());
}

export function openNotification(
  item: NotificationItem,
  options?: { dismiss?: boolean }
): void {
  if (!item) return;
  if (options?.dismiss !== false && item.id) {
    dismissNotification(item.id);
  }
  const pm = getNativeModule("pm");
  if (item.actionUrl) {
    let rest = String(item.actionUrl);
    if (rest.startsWith("falcon://")) rest = rest.slice(9);
    const sl = rest.indexOf("/");
    const appId = sl >= 0 ? rest.slice(0, sl) : rest;
    const page = sl >= 0 ? rest.slice(sl + 1) || "index" : "index";
    if (appId) pm?.startApp?.(appId, page);
    return;
  }
  if (item.appId) {
    pm?.startApp?.(item.appId, "index");
  }
}

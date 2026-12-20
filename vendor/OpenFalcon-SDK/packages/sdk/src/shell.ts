// SPDX-License-Identifier: MIT
import type {
  AppEnginePolicy,
  AppRuntimePolicyState,
  AppVisibilityEntry,
  AppVisibilityPatch,
  GuardrailMode,
  GuardrailPolicyState,
  RunningAppSummary,
  ShellConfig,
  ShellMode,
  ShellProviderSummary,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function normalizeIconUri(rawIcon?: string, installPath?: string): string {
  if (!rawIcon) return "";
  if (rawIcon.startsWith("file://") || rawIcon.startsWith("http://") || rawIcon.startsWith("https://")) {
    return rawIcon;
  }
  if (rawIcon.startsWith("/")) return `file://${rawIcon}`;
  if (installPath) {
    const base = installPath.endsWith("/") ? installPath.slice(0, -1) : installPath;
    return `file://${base}/${rawIcon}`;
  }
  return rawIcon;
}

export function getShellConfig(): ShellConfig {
  const ofMod = getNativeModule("openfalcon");
  const cfg = ofMod?.getShellConfig?.();
  if (cfg && typeof cfg === "object") {
    return cfg as ShellConfig;
  }
  const snap = ofMod?.getSystemSnapshot?.();
  return {
    shellMode: snap?.shellMode === "stock" ? "stock" : "openfalcon",
    stockShellAvailable: Boolean(snap?.stockShellAvailable),
    activeHomeAppId: snap?.homeAppId || "openpen-home",
    selectedHomeAppId: snap?.selectedHomeAppId || "openpen-home",
    selectedHomeAppName: snap?.selectedHomeAppName || "OpenFalcon 桌面",
    activeSysUiAppId: snap?.topPanelAppId || "openfalcon-sysui",
    selectedSysUiAppId: snap?.selectedSysUiAppId || "openfalcon-sysui",
    selectedSysUiAppName: snap?.selectedSysUiAppName || "控制与通知中心",
    stockHomeAppId: snap?.stockHomeAppId || "",
    launchers: [],
    sysuis: [],
  };
}

export function listShellProviders(role?: "launcher" | "sysui"): ShellProviderSummary[] {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.listShellProviders?.(role);
  if (Array.isArray(res)) return res as ShellProviderSummary[];
  const cfg = getShellConfig();
  if (role === "launcher") return cfg.launchers;
  if (role === "sysui") return cfg.sysuis;
  return [...cfg.launchers, ...cfg.sysuis];
}

export function getShellMode(): "openfalcon" | "stock" {
  const ofMod = getNativeModule("openfalcon");
  const m = ofMod?.getShellMode?.();
  return m === "stock" ? "stock" : "openfalcon";
}

export function setShellMode(mode: ShellMode | "toggle"): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.setShellMode?.(mode));
}

export function switchDesktop(target: ShellMode | "toggle" = "toggle"): boolean {
  const ofMod = getNativeModule("openfalcon");
  if (ofMod?.switchDesktop) return Boolean(ofMod.switchDesktop(target));
  return Boolean(ofMod?.setShellMode?.(target));
}

export function selectDesktopApp(appId: string, options?: { activateNow?: boolean }): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.selectHomeApp?.(appId, options ?? { activateNow: true }));
}

export function selectSysUiApp(appId: string): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.selectSysUiApp?.(appId));
}

export function goHome(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.goHome?.());
}

export function openMultitasking(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.openMultitasking?.());
}

export function openSystemSettings(tab = "", options?: { forceBuiltin?: boolean }): boolean {
  const ofMod = getNativeModule("openfalcon");
  if (options?.forceBuiltin && ofMod?.openBuiltinSystemSettings) {
    return Boolean(ofMod.openBuiltinSystemSettings(tab));
  }
  return Boolean(ofMod?.openSystemSettings?.(tab, options));
}

export function openBuiltinSystemSettings(tab = ""): boolean {
  const ofMod = getNativeModule("openfalcon");
  if (ofMod?.openBuiltinSystemSettings) {
    return Boolean(ofMod.openBuiltinSystemSettings(tab));
  }
  return Boolean(ofMod?.openSystemSettings?.(tab, { forceBuiltin: true }));
}

export function openStockSettings(page: "index" | "wifi" | "bt" | string = "index"): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.openStockSettings?.(page));
}

export function switchToStockRuntime(): { ok: boolean } {
  const ofMod = getNativeModule("openfalcon");
  const r = ofMod?.switchToStockRuntime?.();
  return r && typeof r === "object" ? { ok: Boolean(r.ok) } : { ok: false };
}

export function listAppsWithVisibility(): AppVisibilityEntry[] {
  const ofMod = getNativeModule("openfalcon");
  const list = ofMod?.listAppsWithVisibility?.();
  if (!Array.isArray(list)) return [];
  return list.map((item: any) => ({
    ...item,
    icon: normalizeIconUri(item?.icon),
  })) as AppVisibilityEntry[];
}

export function listLauncherApps(options?: { includeHidden?: boolean }): AppVisibilityEntry[] {
  const includeHidden = Boolean(options?.includeHidden);
  const visList = listAppsWithVisibility();
  const pm = getNativeModule("pm");
  const pkgList = pm?.getInstalledPackages?.();
  const pkgById = new Map<string, any>();
  if (Array.isArray(pkgList)) {
    for (const pkg of pkgList) {
      if (pkg?.appid) pkgById.set(pkg.appid, pkg);
    }
  }

  const cfg = getShellConfig();
  const shellIds = new Set<string>([
    "openpen-home",
    "openfalcon-sysui",
    cfg.activeHomeAppId,
    cfg.selectedHomeAppId,
    cfg.activeSysUiAppId,
    cfg.selectedSysUiAppId,
    cfg.stockHomeAppId,
    ...cfg.launchers.map((l) => l.appid),
    ...cfg.sysuis.map((s) => s.appid),
  ]);

  const out: AppVisibilityEntry[] = [];
  const seen = new Set<string>();
  for (const v of visList) {
    if (!v.appid || shellIds.has(v.appid)) continue;
    if (!includeHidden && !v.showOnOpenFalcon) continue;
    const rawPkg = pkgById.get(v.appid);
    const icon = v.icon || normalizeIconUri(rawPkg?.icon, rawPkg?.installPath || rawPkg?.path);
    seen.add(v.appid);
    out.push({ ...v, icon });
  }

  if (Array.isArray(pkgList)) {
    for (const pkg of pkgList) {
      if (!pkg?.appid || shellIds.has(pkg.appid) || seen.has(pkg.appid)) continue;
      if (visList.length > 0 && !includeHidden) continue;
      out.push({
        appid: pkg.appid,
        appName: pkg.appName || pkg.name || pkg.appid,
        version: pkg.version || "1.0.0",
        icon: normalizeIconUri(pkg.icon, pkg.installPath || pkg.path),
        showOnOpenFalcon: true,
        showOnStock: true,
      });
    }
  }
  return out;
}

export function setAppVisibility(appId: string, patch: AppVisibilityPatch): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.setAppVisibility?.(appId, patch));
}

export function hideOpenFalconOnlyOnStock(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.hideOpenFalconOnlyOnStock?.());
}

export function onPackagesChanged(listener: () => void): () => void {
  const pm = getNativeModule("pm");
  const cb = () => {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  };
  pm?.on?.("packageChanged", cb);
  return () => {
    pm?.off?.("packageChanged", cb);
  };
}

export function getRunningApps(): RunningAppSummary[] {
  const pm = getNativeModule("pm");
  const list = pm?.getRunningApps?.();
  if (!Array.isArray(list)) return [];
  return list as RunningAppSummary[];
}

export function stopApp(appId: string): boolean {
  const pm = getNativeModule("pm");
  return Boolean(pm?.stopApp?.(appId));
}

export function stopAllBackgroundApps(): number {
  const running = getRunningApps();
  let stopped = 0;
  for (const item of running) {
    if (item?.appid && stopApp(item.appid)) {
      stopped += 1;
    }
  }
  return stopped;
}

export function uninstallApp(appId: string): boolean {
  const pm = getNativeModule("pm");
  return Boolean(pm?.uninstall?.(appId) ?? pm?.removePackage?.(appId));
}

export function getGuardrailPolicy(): GuardrailPolicyState | null {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.getGuardrailPolicy?.();
  return res && typeof res === "object" ? (res as GuardrailPolicyState) : null;
}

export function setGuardrailPolicy(
  patch: Partial<{
    globalMode: GuardrailMode;
    thirdPartyPreferEngine: "stock" | "openfalcon";
    protectInputGrab: boolean;
    protectSystemFs: boolean;
    protectCoreDaemons: boolean;
    protectDisplayHijack: boolean;
  }>
): GuardrailPolicyState | null {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.setGuardrailPolicy?.(patch);
  return res && typeof res === "object" ? (res as GuardrailPolicyState) : null;
}

export function getAppRuntimePolicy(appId: string): AppRuntimePolicyState | null {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.getAppRuntimePolicy?.(appId);
  return res && typeof res === "object" ? (res as AppRuntimePolicyState) : null;
}

export function setAppRuntimePolicy(
  appId: string,
  patch: { engine?: AppEnginePolicy; guardrail?: "inherit" | GuardrailMode }
): AppRuntimePolicyState | null {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.setAppRuntimePolicy?.(appId, patch);
  return res && typeof res === "object" ? (res as AppRuntimePolicyState) : null;
}

export function reapInputGrabs(): number {
  const ofMod = getNativeModule("openfalcon");
  const r = ofMod?.reapInputGrabs?.();
  return typeof r?.reaped === "number" ? r.reaped : 0;
}

export function clearGuardrailEvents(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.clearGuardrailEvents?.());
}

// SPDX-License-Identifier: MIT
import type {
  AudioRouteInfo,
  BatteryStatus,
  BluetoothStatus,
  GripHand,
  ImePromptOptions,
  ImePromptResult,
  InstallPackageResult,
  InstalledAppSummary,
  MemoryInfo,
  SystemSnapshot,
  WifiStatus,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";
import { hasCapability } from "./runtime.js";

export function toast(message: string, duration = 2200): void {
  globalThis.$falcon?.toast?.({ message, duration });
}

export function navTo(page: string, query?: Record<string, unknown>): void {
  globalThis.$falcon?.navTo?.({ url: page, query });
}

export function redirectTo(page: string, query?: Record<string, unknown>): void {
  globalThis.$falcon?.redirectTo?.({ url: page, query });
}

export function navigateBack(): void {
  globalThis.$falcon?.finish?.();
}

export function exitApp(): void {
  if (globalThis.$falcon?.closeApp) {
    globalThis.$falcon.closeApp(globalThis.$falcon.$appid);
  } else {
    globalThis.$falcon?.finish?.();
  }
}

export function launchMiniApp(appId: string, page = "index"): void {
  const pm = getNativeModule("pm");
  if (pm?.startApp) {
    pm.startApp(appId, page);
  } else {
    globalThis.$falcon?.navTo?.(`falcon://${appId}/${page}`);
  }
}

export function getInstalledApps(): InstalledAppSummary[] {
  const pm = getNativeModule("pm");
  const list = pm?.getInstalledPackages?.();
  return Array.isArray(list) ? list : [];
}

export function getBatteryStatus(): BatteryStatus {
  const bat = getNativeModule("batteryInfo");
  const info = bat?.getBatteryInfo?.() ?? bat?.getInfo?.();
  return {
    level: typeof info?.level === "number" ? info.level : 100,
    charging: Boolean(info?.charging ?? info?.isCharging),
  };
}

export function getWifiStatus(): WifiStatus {
  const wifi = getNativeModule("wifi");
  const st = wifi?.getStatus?.();
  return {
    enabled: st?.enabled !== false,
    connected: Boolean(st?.connected),
    ssid: typeof st?.ssid === "string" ? st.ssid : "",
    ip: typeof st?.ip === "string" ? st.ip : undefined,
    rssi: typeof st?.rssi === "number" ? st.rssi : undefined,
  };
}

export function getVolume(): number {
  const vol = getNativeModule("volume");
  const v = vol?.getVolume?.();
  if (typeof v === "number") return v;
  if (typeof v?.volume === "number") return v.volume;
  const snap = getSystemSnapshot();
  if (typeof snap?.volume === "number") return snap.volume;
  return 50;
}

export function setVolume(percent: number): void {
  const vol = getNativeModule("volume");
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (vol?.setVolume) {
    vol.setVolume(clamped);
    return;
  }
  getNativeModule("openfalcon")?.setVolume?.(clamped);
}

export function getBrightness(): number {
  const br = getNativeModule("brightness") ?? getNativeModule("global");
  const v = br?.getBrightness?.();
  if (typeof v === "number") return v;
  if (typeof v?.value === "number") return v.value;
  const snap = getSystemSnapshot();
  if (typeof snap?.brightness === "number") return snap.brightness;
  return 60;
}

export function setBrightness(percent: number): void {
  const br = getNativeModule("brightness") ?? getNativeModule("global");
  const clamped = Math.max(1, Math.min(100, Math.round(percent)));
  if (br?.setBrightness) {
    br.setBrightness(clamped);
    return;
  }
  getNativeModule("openfalcon")?.setBrightness?.(clamped);
}

export function getGripHand(): GripHand {
  if (!hasCapability("hand.left")) return "right";
  const g = getNativeModule("global") ?? getNativeModule("systemInfo");
  const h = g?.getGripHand?.();
  return h === "left" ? "left" : "right";
}

export function setGripHand(hand: GripHand): boolean {
  if (!hasCapability("hand.left")) return false;
  const g = getNativeModule("global") ?? getNativeModule("systemInfo");
  if (g?.setGripHand) {
    g.setGripHand(hand);
    return true;
  }
  const ofMod = getNativeModule("openfalcon");
  if (ofMod?.setGripHand) {
    ofMod.setGripHand(hand);
    return true;
  }
  return false;
}

export function getSystemSnapshot(): SystemSnapshot | null {
  const ofMod = getNativeModule("openfalcon");
  const s = ofMod?.getSystemSnapshot?.();
  return s && typeof s === "object" ? (s as SystemSnapshot) : null;
}

export function getAudioRoute(): AudioRouteInfo {
  const s = getSystemSnapshot();
  if (s?.audioRoute) return s.audioRoute;
  return {
    kind: "speaker",
    deviceName: "扬声器",
    btConnected: false,
    manualSpeakerOverride: false,
  };
}

export function setManualSpeakerOverride(forceSpeaker: boolean): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.setManualSpeakerOverride?.(forceSpeaker));
}

export function getBluetoothStatus(): BluetoothStatus {
  const s = getSystemSnapshot();
  if (s?.bluetooth) return s.bluetooth;
  return {
    supported: false,
    enabled: false,
    connected: false,
    deviceName: "",
    deviceMac: "",
  };
}

export function setWifiEnabled(enabled: boolean): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.setWifiEnabled?.(enabled));
}

export function setBluetoothEnabled(enabled: boolean): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.setBluetoothEnabled?.(enabled));
}

export function setKeepScreenOn(keepOn: boolean): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.setKeepScreenOn?.(Boolean(keepOn)));
}

export function isKeepScreenOn(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.isKeepScreenOn?.());
}

export async function openIme(options: ImePromptOptions = {}): Promise<ImePromptResult> {
  const ofMod = getNativeModule("openfalcon");
  if (typeof ofMod?.openIme === "function") {
    const res = await ofMod.openIme(options);
    return {
      confirmed: Boolean(res?.confirmed),
      text: typeof res?.text === "string" ? res.text : String(res?.text ?? ""),
    };
  }
  const g = getNativeModule("global");
  if (typeof g?.startTextEdit === "function") {
    return new Promise<ImePromptResult>((resolve) => {
      g.startTextEdit(options, (_id: string, rawPayload: string) => {
        try {
          const parsed = typeof rawPayload === "string" ? JSON.parse(rawPayload) : rawPayload;
          resolve({
            confirmed: Boolean(parsed?.editConfirmed),
            text: String(parsed?.text ?? ""),
          });
        } catch {
          resolve({ confirmed: false, text: options.text ?? "" });
        }
      });
    });
  }
  throw new Error("[OpenFalcon SDK] Native IME unavailable");
}

export function getMemoryInfo(): MemoryInfo | null {
  const ofMod = getNativeModule("openfalcon");
  const info = ofMod?.getMemoryInfo?.();
  if (!info || typeof info !== "object") return null;
  return {
    jsHeapUsedBytes: Number(info.jsHeapUsedBytes ?? 0),
    jsHeapLimitBytes: Number(info.jsHeapLimitBytes ?? 0),
    jsMallocSizeBytes: Number(info.jsMallocSizeBytes ?? 0),
    jsObjectCount: Number(info.jsObjectCount ?? 0),
    jsMemoryUsedCount: Number(info.jsMemoryUsedCount ?? 0),
    processRssBytes: Number(info.processRssBytes ?? 0),
    processVmBytes: Number(info.processVmBytes ?? 0),
    systemTotalBytes: Number(info.systemTotalBytes ?? 0),
    systemAvailableBytes: Number(info.systemAvailableBytes ?? 0),
    deviceRamMb: Number(info.deviceRamMb ?? 0),
  };
}

export function installPackage(amrUri: string): InstallPackageResult {
  const ofMod = getNativeModule("openfalcon");
  if (typeof ofMod?.installPackage === "function") {
    const r = ofMod.installPackage(amrUri);
    return {
      ok: Boolean(r?.ok),
      appId: String(r?.appId ?? ""),
      error: typeof r?.error === "string" && r.error ? r.error : undefined,
    };
  }
  const pm = getNativeModule("pm");
  if (typeof pm?.installPackage === "function") {
    const rc = Number(pm.installPackage(amrUri));
    return {
      ok: rc === 0,
      appId: "",
      error: rc === 0 ? undefined : `pm.installPackage failed (${rc})`,
    };
  }
  return { ok: false, appId: "", error: "installPackage unavailable" };
}

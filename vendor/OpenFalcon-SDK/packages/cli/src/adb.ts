// SPDX-License-Identifier: MIT
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

export interface AdbDeviceInfo {
  serial: string;
  state: string;
  model?: string;
  product?: string;
}

export interface AdbExecResult {
  ok: boolean;
  code: number;
  stdout: string;
  stderr: string;
}

export function resolveAdbBinary(): string | null {
  if (process.env.ADB_PATH && fs.existsSync(process.env.ADB_PATH)) {
    return process.env.ADB_PATH;
  }
  const exeName = process.platform === "win32" ? "adb.exe" : "adb";
  const probe = spawnSync(exeName, ["version"], { encoding: "utf8" });
  if (probe.status === 0) return exeName;

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    const candidates = [
      localAppData ? path.join(localAppData, "Android", "Sdk", "platform-tools", "adb.exe") : "",
      "C:\\platform-tools\\adb.exe",
    ].filter(Boolean);
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }
  return null;
}

export function runAdb(args: string[], serial?: string): AdbExecResult {
  const adb = resolveAdbBinary();
  if (!adb) {
    return {
      ok: false,
      code: -1,
      stdout: "",
      stderr: "adb binary not found on PATH (set ADB_PATH or install Android platform-tools)",
    };
  }
  const targetSerial = serial || process.env.ANDROID_SERIAL;
  const fullArgs = targetSerial ? ["-s", targetSerial, ...args] : args;
  const res = spawnSync(adb, fullArgs, { encoding: "utf8" });
  return {
    ok: res.status === 0,
    code: res.status ?? -1,
    stdout: String(res.stdout ?? "").trim(),
    stderr: String(res.stderr ?? "").trim(),
  };
}

export function listAdbDevices(): AdbDeviceInfo[] {
  const res = runAdb(["devices", "-l"]);
  if (!res.ok) return [];
  const devices: AdbDeviceInfo[] = [];
  for (const rawLine of res.stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("List of devices") || line.startsWith("*")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const info: AdbDeviceInfo = { serial: parts[0], state: parts[1] };
    for (const token of parts.slice(2)) {
      if (token.startsWith("model:")) info.model = token.slice(6);
      else if (token.startsWith("product:")) info.product = token.slice(8);
    }
    devices.push(info);
  }
  return devices;
}

export interface DeviceProbeResult {
  connected: boolean;
  serial?: string;
  slotId?: string;
  flavor?: string;
  activeApp?: string;
  runtimeVersion?: string;
  apiLevel?: number;
  needsAuth?: boolean;
  error?: string;
}

export function probeOpenFalconDevice(serial?: string): DeviceProbeResult {
  const devices = listAdbDevices();
  const ready = serial
    ? devices.find((d) => d.serial === serial && d.state === "device")
    : devices.find((d) => d.state === "device");
  if (!ready) {
    return {
      connected: false,
      error: devices.length > 0 ? `No authorized device in 'device' state` : "No ADB device connected",
    };
  }

  const agentRes = runAdb(
    ["shell", `/userdisk/openfalcon/bin/of-agent rpc '{"cmd":"status"}'`],
    ready.serial
  );
  if ((agentRes.stdout + agentRes.stderr).includes("login with 'adb shell auth'")) {
    return {
      connected: true,
      serial: ready.serial,
      needsAuth: true,
      error: "Device shell requires interactive 'adb shell auth'",
    };
  }

  let slotId: string | undefined;
  let flavor: string | undefined;
  try {
    const parsed = JSON.parse(agentRes.stdout);
    slotId = parsed?.data?.current_slot?.slot_id;
    flavor = parsed?.data?.current_slot?.flavor;
  } catch {
    // ignore if of-agent unavailable (e.g. OpenPenOS native image)
  }

  const pingRes = runAdb(
    [
      "shell",
      `(/userdisk/openfalcon/current/bin/miniapp_cli ping 2>/dev/null || miniapp_cli ping 2>/dev/null)`,
    ],
    ready.serial
  );
  let activeApp: string | undefined;
  try {
    const p = JSON.parse(pingRes.stdout);
    activeApp = p?.activeApp;
  } catch {
    // ignore
  }

  let runtimeVersion: string | undefined;
  let apiLevel: number | undefined;
  const rtRes = runAdb(
    [
      "shell",
      `(/userdisk/openfalcon/current/bin/miniapp_cli eval 'JSON.stringify(__openfalcon__.getRuntimeInfo())' 2>/dev/null || miniapp_cli eval 'JSON.stringify(__openfalcon__.getRuntimeInfo())' 2>/dev/null)`,
    ],
    ready.serial
  );
  try {
    const outer = JSON.parse(rtRes.stdout);
    const rt = typeof outer?.result === "string" ? JSON.parse(outer.result) : outer?.result;
    runtimeVersion = rt?.version;
    apiLevel = typeof rt?.apiLevel === "number" ? rt.apiLevel : undefined;
  } catch {
    // ignore
  }

  return {
    connected: true,
    serial: ready.serial,
    slotId,
    flavor,
    activeApp,
    runtimeVersion,
    apiLevel,
  };
}

export function deployAndRunAmr(
  amrPath: string,
  appId: string,
  opts: { serial?: string; page?: string } = {}
): { ok: boolean; output: string; error?: string } {
  const safeId = appId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const remoteTmp = `/tmp/of_${safeId}.amr`;
  const pushRes = runAdb(["push", amrPath, remoteTmp], opts.serial);
  if (!pushRes.ok) {
    return {
      ok: false,
      output: pushRes.stdout,
      error: pushRes.stderr || pushRes.stdout || "adb push failed",
    };
  }

  const safePage = (opts.page || "index").replace(/[^a-zA-Z0-9_./?=&-]/g, "");
  const cliCmd =
    `(CLI=/userdisk/openfalcon/current/bin/miniapp_cli; ` +
    `[ -x "$CLI" ] || CLI=miniapp_cli; ` +
    `"$CLI" install '${remoteTmp}' && rm -f '${remoteTmp}' && "$CLI" start '${safeId}' '${safePage}')`;
  const runRes = runAdb(["shell", cliCmd], opts.serial);
  if (!runRes.ok) {
    return {
      ok: false,
      output: runRes.stdout,
      error: runRes.stderr || runRes.stdout || "miniapp_cli install/start failed",
    };
  }
  return { ok: true, output: runRes.stdout };
}

export function readDeviceLogs(opts: {
  serial?: string;
  tail?: number;
  mode?: "on" | "off" | "clear";
} = {}): AdbExecResult {
  const args: string[] = ["logs"];
  if (opts.mode) args.push(opts.mode);
  if (opts.tail !== undefined) args.push("--tail", String(opts.tail));
  return runAdb(
    [
      "shell",
      `(CLI=/userdisk/openfalcon/current/bin/miniapp_cli; [ -x "$CLI" ] || CLI=miniapp_cli; "$CLI" ${args.join(" ")})`,
    ],
    opts.serial
  );
}

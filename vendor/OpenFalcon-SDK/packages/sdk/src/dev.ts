// SPDX-License-Identifier: MIT
import type {
  DomInspectReport,
  ExecShellOptions,
  ExecShellResult,
  InstallPackageResult,
  JsErrorEntry,
  JsLogSnapshot,
  ShellRiskReport,
  StripCssValidationIssue,
  StripCssValidationResult,
  ViewportCaptureResult,
} from "@openfalcon/types";
import { installPackage } from "./device.js";
import { getNativeModule } from "./native.js";

export function getAppLogs(opts: { tail?: number; clear?: boolean } = {}): JsLogSnapshot | null {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.getAppLogs?.(opts);
  if (!res || typeof res !== "object") return null;
  return {
    verbose: Boolean(res.verbose),
    entries: Array.isArray(res.entries) ? res.entries : [],
  };
}

export function setVerboseLogs(enabled: boolean): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.setVerboseLogs?.(Boolean(enabled)));
}

export function getAppErrors(opts: { tail?: number; clear?: boolean } = {}): JsErrorEntry[] {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.getAppErrors?.(opts);
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.entries)) return res.entries;
  return [];
}

export function inspectAppDom(appId = ""): DomInspectReport | null {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.inspectAppDom?.(appId);
  return res && typeof res === "object" ? (res as DomInspectReport) : null;
}

export function captureViewport(
  outUri = "internal://screenshots/viewport.png"
): ViewportCaptureResult {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.captureViewport?.(outUri);
  if (!res || typeof res !== "object") {
    return { ok: false, path: "", error: "captureViewport unavailable" };
  }
  return {
    ok: Boolean(res.ok),
    path: String(res.path ?? ""),
    uri: typeof res.uri === "string" ? res.uri : undefined,
    error: typeof res.error === "string" && res.error ? res.error : undefined,
  };
}

export function installAmr(amrUri: string): InstallPackageResult {
  return installPackage(amrUri);
}

const LETHAL_SHELL_PATTERNS: Array<{ re: RegExp; category: string; reason: string }> = [
  {
    re: /\b(?:of=\/dev\/(?:mmcblk|mtd)|flashcp|nandwrite|mtd_debug|mkfs(?:\.[a-z0-9]+)?|fdisk\s|parted\s)/i,
    category: "boot_or_sys_mutation",
    reason: "Direct raw block-device / flash / partition write risks permanent device bricking",
  },
  {
    re: /\brm\s+(?:[^\n]*\s)?(?:-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--no-preserve-root)[^\n]*\s+\/(?:\s|$)/i,
    category: "boot_or_sys_mutation",
    reason: "Root filesystem recursive deletion risks permanent device bricking",
  },
  {
    re: /(?:(?:pkill|killall|kill\s)[^\n]*(?:adbd|sshd|remote_debug)|rm\s[^\n]*\.adb_auth_verified)/i,
    category: "adb_kill",
    reason: "Terminating ADB/SSH recovery daemon or deleting auth marker severs unbrick recovery",
  },
];

const HAZARDOUS_SHELL_PATTERNS: Array<{ re: RegExp; category: string; reason: string }> = [
  {
    re: /(?:evtest[^\n]*--grab|shota_dualkey|loli_dualkey|dualkey_final\.sh)/i,
    category: "input_grab",
    reason: "Exclusive input grab can permanently disable HOME/POWER keys",
  },
  {
    re: /(?:pkill|killall)[^\n]*(?:of-agent|weston|surfaceflinger|guardian_run|rundictpen|bluealsa|miniapp\b)/i,
    category: "runtime_kill",
    reason: "Killing critical system/runtime daemon risks UI black screen",
  },
  {
    re: /(?:insmod\s|rmmod\s|modprobe\s|mount\s+[^\n]*(?:--bind|remount,rw)[^\n]*(?:\/usr|\/etc|\/oem|\/lib|\/system|\/boot))/i,
    category: "boot_or_sys_mutation",
    reason: "Kernel module or system mount mutation risks boot failure",
  },
  {
    re: /(?:\/userdisk\/skip_re|\/userdisk\/openfalcon|\/etc\/hosts|(?:cp|mv|rm|chmod|tee|ln|>)\s*[^\n]*(?:\/oem\/|\/etc\/|\/usr\/|\/boot\/|packages\.json))/i,
    category: "boot_or_sys_mutation",
    reason: "Command mutates protected system directory, boot hook, or package registry",
  },
];

export function classifyShellRisk(command: string): ShellRiskReport {
  const cmd = String(command ?? "");
  const ofMod = getNativeModule("openfalcon");
  if (typeof ofMod?.classifyShellRisk === "function") {
    const res = ofMod.classifyShellRisk(cmd);
    if (res && typeof res === "object") {
      return {
        hazardous: Boolean(res.hazardous),
        lethal: Boolean(res.lethal),
        category: typeof res.category === "string" ? res.category : undefined,
        target: typeof res.target === "string" ? res.target : undefined,
        reason: typeof res.reason === "string" ? res.reason : undefined,
      };
    }
  }
  for (const p of LETHAL_SHELL_PATTERNS) {
    if (p.re.test(cmd)) {
      return { hazardous: true, lethal: true, category: p.category, reason: p.reason };
    }
  }
  for (const p of HAZARDOUS_SHELL_PATTERNS) {
    if (p.re.test(cmd)) {
      return { hazardous: true, lethal: false, category: p.category, reason: p.reason };
    }
  }
  return { hazardous: false, lethal: false };
}

export async function execShell(
  command: string,
  opts: ExecShellOptions = {}
): Promise<ExecShellResult> {
  const ofMod = getNativeModule("openfalcon");
  if (typeof ofMod?.execShell !== "function") {
    return {
      ok: false,
      exitCode: -1,
      stdout: "",
      stderr: "[OpenFalcon SDK] Native 'openfalcon.execShell' unavailable on this firmware",
      blocked: false,
    };
  }
  if (opts.signal?.aborted) {
    return {
      ok: false,
      exitCode: 130,
      stdout: "",
      stderr: "Aborted before execution",
      aborted: true,
    };
  }

  const nativePromise: any = ofMod.execShell({
    command,
    cwd: opts.cwd,
    timeoutMs: opts.timeoutMs ?? 10000,
    maxOutputBytes: opts.maxOutputBytes ?? 32768,
  });

  const reqId: string = String(nativePromise?.reqId ?? "");
  let cleanupAbort = () => {};
  if (opts.signal && typeof opts.signal.addEventListener === "function") {
    const onAbort = () => {
      if (reqId && typeof ofMod.abortShell === "function") {
        try {
          ofMod.abortShell(reqId);
        } catch {
          // ignore
        }
      }
    };
    opts.signal.addEventListener("abort", onAbort, { once: true });
    cleanupAbort = () => {
      try {
        opts.signal?.removeEventListener?.("abort", onAbort);
      } catch {
        // ignore
      }
    };
  }

  try {
    const raw = await nativePromise;
    return {
      ok: Boolean(raw?.ok),
      exitCode: Number(raw?.exitCode ?? -1),
      signal: typeof raw?.signal === "number" && raw.signal > 0 ? raw.signal : undefined,
      stdout: String(raw?.stdout ?? ""),
      stderr: String(raw?.stderr ?? ""),
      truncated: Boolean(raw?.truncated),
      timedOut: Boolean(raw?.timedOut),
      aborted: Boolean(raw?.aborted),
      blocked: Boolean(raw?.blocked),
      lethal: Boolean(raw?.lethal),
      category: typeof raw?.category === "string" && raw.category ? raw.category : undefined,
      guardrailReason:
        typeof raw?.guardrailReason === "string" && raw.guardrailReason
          ? raw.guardrailReason
          : undefined,
      durationMs: typeof raw?.durationMs === "number" ? raw.durationMs : undefined,
    };
  } finally {
    cleanupAbort();
  }
}

/** Must stay aligned with `SUPPORTED_STRIP_STYLE_KEYS` in `@openfalcon/vite-plugin/src/sfc.ts`. */
export const SUPPORTED_STRIP_CSS_KEYS: ReadonlySet<string> = new Set([
  "display",
  "position",
  "flexDirection",
  "flexWrap",
  "flex",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "justifyContent",
  "alignItems",
  "alignSelf",
  "width",
  "height",
  "minWidth",
  "minHeight",
  "maxWidth",
  "maxHeight",
  "left",
  "top",
  "right",
  "bottom",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "paddingHorizontal",
  "paddingVertical",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "marginHorizontal",
  "marginVertical",
  "gap",
  "rowGap",
  "columnGap",
  "border",
  "borderWidth",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderColor",
  "borderTopColor",
  "borderBottomColor",
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "background",
  "backgroundColor",
  "backgroundImage",
  "color",
  "opacity",
  "zIndex",
  "pointerEvents",
  "overflow",
  "overflowX",
  "overflowY",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "textDecoration",
  "textOverflow",
  "textAlign",
  "lines",
  "maxLines",
  "webkitLineClamp",
  "lineHeight",
  "letterSpacing",
  "transform",
]);

function kebabToCamelCss(prop: string): string {
  const s = prop.replace(/^-webkit-/, "webkit-");
  return s.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

/**
 * Validates a Strip-CSS stylesheet string or inline style object against the
 * OpenFalcon Flexbox + Cairo subset (reports unsupported Grid, shadow, filter,
 * fixed positioning, CSS variables, or relative viewport/em units).
 */
export function validateStripCss(
  input: string | Record<string, string | number>
): StripCssValidationResult {
  const issues: StripCssValidationIssue[] = [];
  const warnings: StripCssValidationIssue[] = [];

  const checkPair = (rawProp: string, rawVal: string, line?: number) => {
    const prop = rawProp.trim();
    const val = rawVal.trim();
    if (!prop) return;

    if (prop.startsWith("--")) {
      issues.push({
        property: prop,
        value: val,
        reason: "CSS custom properties (--var) are not supported at runtime",
        line,
      });
      return;
    }

    const camel = kebabToCamelCss(prop);
    if (!SUPPORTED_STRIP_CSS_KEYS.has(camel)) {
      issues.push({
        property: prop,
        value: val,
        reason: `Unsupported Strip CSS property '${prop}'`,
        line,
      });
      return;
    }

    const lowerVal = val.toLowerCase();
    if (camel === "display" && (lowerVal === "grid" || lowerVal === "inline-grid" || lowerVal === "table")) {
      issues.push({
        property: prop,
        value: val,
        reason: `display: ${val} is not supported; use flex`,
        line,
      });
    } else if (camel === "position" && (lowerVal === "fixed" || lowerVal === "sticky")) {
      issues.push({
        property: prop,
        value: val,
        reason: `position: ${val} is not supported; use relative or absolute`,
        line,
      });
    }

    if (/(?:^|\s|\d)(rem|em|vw|vh|vmin|vmax)\b/i.test(lowerVal)) {
      warnings.push({
        property: prop,
        value: val,
        reason: "Units rem/em/vw/vh may not resolve as expected; use px (spx at 240p)",
        line,
      });
    }
    if (/var\s*\(/i.test(lowerVal) || /calc\s*\(/i.test(lowerVal)) {
      warnings.push({
        property: prop,
        value: val,
        reason: "var()/calc() expressions are unsupported in runtime Strip CSS",
        line,
      });
    }
  };

  if (typeof input === "object" && input !== null) {
    for (const [k, v] of Object.entries(input)) {
      checkPair(k, String(v ?? ""));
    }
    return { valid: issues.length === 0, issues, warnings };
  }

  const stripped = String(input ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
  const lines = stripped.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i].trim();
    if (/^@(media|keyframes|supports|import)\b/i.test(ln)) {
      warnings.push({
        property: ln.split(/\s+/)[0],
        reason: "CSS at-rules are ignored or unsupported in Strip SFC styles",
        line: i + 1,
      });
    }
  }

  const declChunks: Array<{ body: string; baseLine: number }> = [];
  if (stripped.includes("{")) {
    const blockRe = /\{([^{}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(stripped)) !== null) {
      const prefix = stripped.slice(0, m.index);
      const baseLine = prefix.split("\n").length;
      declChunks.push({ body: m[1], baseLine });
    }
  } else {
    declChunks.push({ body: stripped, baseLine: 1 });
  }

  for (const chunk of declChunks) {
    const parts = chunk.body.split(";");
    let offsetLines = 0;
    for (const part of parts) {
      const cleaned = part.trim();
      if (cleaned) {
        const colon = cleaned.indexOf(":");
        if (colon > 0) {
          checkPair(cleaned.slice(0, colon), cleaned.slice(colon + 1), chunk.baseLine + offsetLines);
        }
      }
      offsetLines += part.split("\n").length - 1;
    }
  }

  return { valid: issues.length === 0, issues, warnings };
}

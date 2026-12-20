// SPDX-License-Identifier: MIT
import type {
  IntentForResultResponse,
  IntentHandlerInfo,
  IntentLaunchResult,
  IntentPayload,
  IntentRequest,
  OpenWithOptions,
  PickFileOptions,
  ShareContentOptions,
  UriGrantInfo,
  VirtualUri,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function ofMod(): any {
  return getNativeModule("openfalcon");
}

function dlinkMod(): any {
  return getNativeModule("openfalcon") ?? getNativeModule("dlink");
}

/** Query installed apps capable of handling an implicit or explicit Intent. */
export function queryIntentHandlers(req: IntentRequest = {}): IntentHandlerInfo[] {
  const m = ofMod();
  const res = m?.queryIntentHandlers?.(req);
  return Array.isArray(res) ? (res as IntentHandlerInfo[]) : [];
}

/** Check whether at least one installed app can handle the specified URI or Intent request. */
export function canOpenWith(uriOrReq: VirtualUri | string | IntentRequest): boolean {
  const req: IntentRequest = typeof uriOrReq === "string" ? { action: "view", uri: uriOrReq } : uriOrReq;
  return queryIntentHandlers(req).length > 0;
}

/** Launch another app via implicit capability matching or explicit target app ID. */
export async function startIntent<T = Record<string, any>>(
  req: IntentRequest
): Promise<IntentLaunchResult<T>> {
  const m = dlinkMod();
  if (!m?.startIntent) {
    return {
      ok: false,
      code: "UNSUPPORTED",
      message: "[OpenFalcon SDK] Intent router unavailable on current runtime",
    };
  }
  const res = await m.startIntent(req);
  if (!res || typeof res !== "object") {
    return { ok: false, code: "UNSUPPORTED", message: "Invalid intent response" };
  }
  return res as IntentLaunchResult<T>;
}

/** Launch another app expecting an asynchronous result when the user completes selection and returns. */
export async function startIntentForResult<T = Record<string, any>>(
  req: Omit<IntentRequest, "expectResult">
): Promise<IntentForResultResponse<T>> {
  return startIntent<T>({ ...req, expectResult: true });
}

/** Open a file URI (`storage://` MTP public disk or private `data://` auto-granted as `grant://`) in a matching viewer/editor. */
export async function openWith(
  uri: VirtualUri | string,
  opts: OpenWithOptions = {}
): Promise<IntentLaunchResult> {
  return startIntent({
    action: opts.action ?? "view",
    uri,
    mimeType: opts.mimeType,
    title: opts.title,
    targetAppId: opts.targetAppId,
    page: opts.page,
    extras: opts.extras,
    grantWrite: opts.grantWrite ?? opts.action === "edit",
    allowPersist: opts.allowPersist ?? true,
    preferChooser: opts.preferChooser,
    includeSelf: opts.includeSelf,
    silent: opts.silent,
    expectResult: false,
  });
}

/** Invoke a file picker app (action `"pick"`) and await the chosen file URI (auto-granted for caller). */
export async function pickFile(opts: PickFileOptions = {}): Promise<IntentForResultResponse> {
  return startIntentForResult({
    action: "pick",
    mimeType: opts.mimeType,
    extension: opts.extension ?? opts.extensions?.[0],
    extensions: opts.extensions,
    title: opts.title ?? "选择文件",
    targetAppId: opts.targetAppId,
    preferChooser: opts.preferChooser,
    includeSelf: opts.includeSelf,
    extras: {
      ...(opts.extras ?? {}),
      extensions: opts.extensions,
    },
  });
}

/** Share text or a file URI with another installed app (action `"share"`). */
export async function shareContent(opts: ShareContentOptions): Promise<IntentLaunchResult> {
  return startIntent({
    action: "share",
    uri: opts.uri,
    mimeType: opts.mimeType ?? (opts.uri ? undefined : "text/plain"),
    title: opts.title,
    targetAppId: opts.targetAppId,
    preferChooser: opts.preferChooser,
    includeSelf: opts.includeSelf,
    extras: {
      ...(opts.extras ?? {}),
      text: opts.text,
    },
  });
}

/** Read (or consume) the Intent that cold-launched or hot-resumed the current app, if any. */
export function getLaunchIntent(consume = false): IntentPayload | null {
  const m = ofMod();
  const res = consume ? m?.consumeLaunchIntent?.() : m?.getLaunchIntent?.();
  return res && typeof res === "object" ? (res as IntentPayload) : null;
}

/**
 * Subscribe to incoming cross-app Intents. If the current app was launched with an
 * unconsumed Intent, the callback fires immediately on registration.
 */
export function onIntent(handler: (intent: IntentPayload) => void): () => void {
  const m = ofMod();
  if (!m?.onIntent) return () => {};
  const tok = m.onIntent(handler);
  return () => {
    m.offIntent?.(tok);
  };
}

/** Complete an active `startIntentForResult` call (e.g. from a file picker) and return to the caller app. */
export function finishIntent(result: {
  ok?: boolean;
  canceled?: boolean;
  uri?: VirtualUri | string;
  mimeType?: string;
  fileName?: string;
  data?: Record<string, unknown>;
} = { canceled: true }): boolean {
  const m = ofMod();
  if (!m?.finishIntentResult) return false;
  const normalized = {
    ok: result.canceled ? false : (result.ok ?? true),
    canceled: Boolean(result.canceled),
    ...(result.uri ? { uri: result.uri } : {}),
    ...(result.mimeType ? { mimeType: result.mimeType } : {}),
    ...(result.fileName ? { fileName: result.fileName } : {}),
    ...(result.data !== undefined ? { data: result.data } : {}),
  };
  return Boolean(m.finishIntentResult(normalized));
}

/** Persist read/write access to a `grant://` URI across app restarts (e.g. when importing a book to bookshelf). */
export function persistUriPermission(uri: VirtualUri | string): boolean {
  if (typeof uri === "string" && (uri.startsWith("storage://") || uri.startsWith("shared://"))) {
    return true;
  }
  return Boolean(ofMod()?.persistUriPermission?.(uri));
}

/** Revoke/release a previously held `grant://` URI permission. */
export function releaseUriPermission(uri: VirtualUri | string): boolean {
  return Boolean(ofMod()?.releaseUriPermission?.(uri));
}

/** Query scope, persistence, and writability metadata for a `storage://` or `grant://` URI. */
export function getUriGrantInfo(uri: VirtualUri | string): UriGrantInfo | null {
  const res = ofMod()?.getUriGrantInfo?.(uri);
  return res && typeof res === "object" ? (res as UriGrantInfo) : null;
}

/** Inspect user-pinned "Always" default app handlers per `(action, extension/mime)` key. */
export function getIntentDefaults(): Record<string, string> {
  const res = ofMod()?.getIntentDefaults?.();
  return res && typeof res === "object" ? (res as Record<string, string>) : {};
}

/** Clear saved "Always" default handler preferences (for one appid or all apps). */
export function clearIntentDefaults(appId?: string): boolean {
  return Boolean(ofMod()?.clearIntentDefaults?.(appId ?? ""));
}

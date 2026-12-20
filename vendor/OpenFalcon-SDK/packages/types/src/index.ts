// SPDX-License-Identifier: MIT

export type DeviceTier = "lite" | "pro";
export type GripHand = "left" | "right";
export type ScaleMode = "fixed-height" | "fit" | "none";

export type KnownCapability =
  | "openfalcon"
  | "spx"
  | "virtual_fs"
  | "fs"
  | "sqlite"
  | "zip"
  | "crypto"
  | "http"
  | "http.stream"
  | "http.download"
  | "zip.pack"
  | "crypto.sha256"
  | "crypto.hmac"
  | "clipboard"
  | "wakelock"
  | "dev.inspector"
  | "dev.shell"
  | "broadcast"
  | "ime.prompt"
  | "intent"
  | "storage.public"
  | "kv"
  | "canvas.2d"
  | "canvas.framebuffer"
  | "canvas.glesBatch"
  | "canvas.webgl"
  | "hand.left"
  | "grip.flip180"
  | "gpu.gles2"
  | "gfx.2d_accel"
  | "ai.aid"
  | "background.multiTask"
  | "display.32bpp"
  | "ui.webview"
  | "wasm"
  | "input.multitouch"
  | "audio.sfx"
  | "game.immersive"
  | "runtime.flutter.v1"
  | "runtime.native_game.v1";

export type DeviceCapability = KnownCapability | (string & {});

export type VirtualUri =
  | `app://${string}`
  | `data://${string}`
  | `tmp://${string}`
  | `shared://${string}`
  | `storage://${string}`
  | `grant://${string}`
  | `file://${string}`;

export interface RuntimeInfo {
  engine: "OpenFalcon" | string;
  version: string;
  apiLevel: number;
  tier: DeviceTier;
  boardId: string;
  platformId: string;
  shortModel: string;
  deviceModel: string;
  osName: string;
  screenWidth: number;
  screenHeight: number;
  displayBpp: number;
  supportsLeftHandMode: boolean;
  gpuAccelerated: boolean;
  renderer: string;
  maxIdleBackgroundApps: number;
  jsHeapLimitBytes: number;
  imageCacheMaxBytes: number;
}

export type ShellRole = "app" | "launcher" | "sysui";

export type ShellPermission =
  | "shell.launcher"
  | "shell.sysui"
  | "shell.settings"
  | "dev.inspector"
  | "dev.shell"
  | "pm.install"
  | (string & {});

export type AppPermission = ShellPermission;

export interface SysUiPagesConfig {
  /** Control & notification shade entry page (default: `"index"`). */
  shade?: string;
  /** Optional multitasking / recent tasks page; omit to fall back to built-in SysUI. */
  tasks?: string;
  /** Optional system settings page; omit to fall back to built-in SysUI. */
  settings?: string;
}

export type IntentAction = "view" | "edit" | "pick" | "share" | (string & {});

export type UriScope = "storage" | "grant" | "transient" | "external" | "none";

export interface ManifestIntentFilter {
  actions: IntentAction[];
  mimeTypes?: string[];
  extensions?: string[];
  schemes?: string[];
  page?: string;
  label?: string;
  priority?: number;
}

export interface OpenFalconManifestConfig {
  runtime?: "quickjs" | "flutter-v1" | "native-game-v1";
  immersive?: boolean;
  entry?: string;
  role?: ShellRole;
  sysui?: SysUiPagesConfig;
  minApiLevel?: number;
  scaleMode?: ScaleMode;
  designWidth?: number;
  designHeight?: number;
  permissions?: ShellPermission[];
  requires?: DeviceCapability[];
  optionalCapabilities?: DeviceCapability[];
  intents?: ManifestIntentFilter[];
  /**
   * Whether to keep readable JS source (`of_app/*.js`) in the `.amr` package (`true`)
   * or precompile to debug-stripped QuickJS BC_VERSION=5 bytecode (`of_app/*.js.bin`)
   * and strip `.js` source (`false`).
   */
  openSource?: boolean;
}

export interface AppManifest {
  appName: string;
  appid: string;
  version: string;
  icon?: string;
  props?: {
    addDesktop?: boolean;
    supportUnInstall?: boolean;
    [key: string]: unknown;
  };
  openfalcon?: OpenFalconManifestConfig;
}

export type CssLengthValue =
  | number
  | `${number}spx`
  | `${number}px`
  | `${number}%`
  | `${number}vw`
  | `${number}vh`
  | `${number}rpx`
  | "auto"
  | "none";

export interface StripStyle {
  display?: "flex" | "none";
  position?: "relative" | "absolute" | "fixed";
  flexDirection?: "column" | "row";
  flexWrap?: "nowrap" | "wrap";
  flex?: number | string;
  flexGrow?: number | string;
  flexShrink?: number | string;
  flexBasis?: CssLengthValue;
  justifyContent?: "flex-start" | "center" | "flex-end" | "space-between" | "space-around" | "space-evenly";
  alignItems?: "stretch" | "flex-start" | "center" | "flex-end";
  alignSelf?: "auto" | "stretch" | "flex-start" | "center" | "flex-end";
  width?: CssLengthValue;
  height?: CssLengthValue;
  minWidth?: CssLengthValue;
  minHeight?: CssLengthValue;
  maxWidth?: CssLengthValue;
  maxHeight?: CssLengthValue;
  left?: CssLengthValue;
  top?: CssLengthValue;
  right?: CssLengthValue;
  bottom?: CssLengthValue;
  padding?: string | CssLengthValue;
  paddingTop?: CssLengthValue;
  paddingRight?: CssLengthValue;
  paddingBottom?: CssLengthValue;
  paddingLeft?: CssLengthValue;
  paddingHorizontal?: CssLengthValue;
  paddingVertical?: CssLengthValue;
  margin?: string | CssLengthValue;
  marginTop?: CssLengthValue;
  marginRight?: CssLengthValue;
  marginBottom?: CssLengthValue;
  marginLeft?: CssLengthValue;
  marginHorizontal?: CssLengthValue;
  marginVertical?: CssLengthValue;
  gap?: string | CssLengthValue;
  rowGap?: CssLengthValue;
  columnGap?: CssLengthValue;
  borderWidth?: CssLengthValue;
  borderTopWidth?: CssLengthValue;
  borderRightWidth?: CssLengthValue;
  borderBottomWidth?: CssLengthValue;
  borderLeftWidth?: CssLengthValue;
  borderColor?: string;
  borderRadius?: CssLengthValue;
  backgroundColor?: string;
  backgroundImage?: string;
  color?: string;
  opacity?: number | string;
  zIndex?: number | string;
  pointerEvents?: "auto" | "none";
  overflow?: "visible" | "hidden";
  fontSize?: CssLengthValue;
  fontWeight?: "normal" | "bold" | number | string;
  fontStyle?: "normal" | "italic";
  textAlign?: "left" | "center" | "right";
  textDecoration?: "none" | "underline" | "line-through";
  textOverflow?: "clip" | "ellipsis";
  maxLines?: number | string;
  lines?: number | string;
  lineHeight?: number | CssLengthValue;
  letterSpacing?: CssLengthValue;
  transform?: string;
}

export type StripStyleSheet = Record<string, StripStyle>;

export interface VNodeData {
  key?: string | number;
  ref?: string;
  staticClass?: string[] | string;
  class?: string | string[] | Record<string, boolean>;
  style?: StripStyle | Record<string, string | number>;
  attrs?: Record<string, unknown>;
  props?: Record<string, unknown>;
  on?: Record<string, (event: any) => void>;
}

export type CreateElementFn = (
  tag: string | object | Function,
  dataOrChildren?: VNodeData | any[] | string,
  children?: any[] | string
) => any;

export interface FileStatInfo {
  size: number;
  mtimeMs: number;
  isFile: boolean;
  isDirectory: boolean;
}

export interface AbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener?(
    type: "abort",
    listener: (...args: any[]) => void,
    options?: { once?: boolean } | boolean
  ): void;
  removeEventListener?(type: "abort", listener: (...args: any[]) => void): void;
}

export interface HttpRequestOptions {
  url: string;
  method?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD" | "PATCH";
  headers?: Record<string, string>;
  data?: string | Record<string, unknown> | ArrayBuffer | Uint8Array;
  timeout?: number;
  responseType?: "text" | "json" | "arraybuffer";
  signal?: AbortSignalLike;
}

export interface HttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  data: T;
  rawText?: string;
}

export interface HttpStreamOptions {
  url: string;
  method?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD" | "PATCH";
  headers?: Record<string, string>;
  body?: string | Record<string, unknown> | ArrayBuffer | Uint8Array;
  timeout?: number;
  binary?: boolean;
  signal?: AbortSignalLike;
}

export interface HttpStreamCallbacks {
  onHeaders?: (status: number, headers: Record<string, string>) => void;
  onChunk?: (chunk: ArrayBuffer | string) => void;
  onComplete?: (result: {
    ok: boolean;
    status: number;
    headers: Record<string, string>;
    error?: string;
  }) => void;
  onError?: (error: { status: number; error?: string; aborted?: boolean }) => void;
}

export interface HttpStreamHandle {
  reqId: string | number;
  abort: () => boolean;
}

export interface SseEvent {
  event: string;
  data: string;
  id?: string;
  retry?: number;
}

export interface FetchSseOptions {
  url: string;
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  headers?: Record<string, string>;
  body?: string | Record<string, unknown> | ArrayBuffer | Uint8Array;
  timeout?: number;
  signal?: AbortSignalLike;
  onOpen?: (status: number, headers: Record<string, string>) => void;
  onEvent: (event: SseEvent) => void;
  onDone?: () => void;
  onError?: (error: Error) => void;
}

export interface DownloadProgress {
  downloadedBytes: number;
  totalBytes: number;
}

export interface DownloadOptions {
  url: string;
  destUri: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  timeout?: number;
  signal?: AbortSignalLike;
  onProgress?: (progress: DownloadProgress) => void;
}

export interface DownloadResult {
  ok: boolean;
  status: number;
  path: string;
  bytesWritten: number;
  error?: string;
}

export interface FsCopyOptions {
  overwrite?: boolean;
}

export interface FsRangeOptions {
  offset?: number;
  length?: number;
}

export interface StorageSpaceInfo {
  path: string;
  totalBytes: number;
  freeBytes: number;
  availableBytes: number;
  usedBytes: number;
}

export interface ZipPackResult {
  ok: boolean;
  path: string;
  entries: number;
  bytesWritten: number;
  error?: string;
}

export interface ZipEntryInfo {
  name: string;
  size: number;
  compressedSize: number;
  isDirectory: boolean;
}

export type CryptoAlgorithm = "md5" | "sha1" | "sha256";
export type CryptoEncoding = "hex" | "base64" | "buffer";

export type SqliteParamValue = string | number | boolean | null | ArrayBuffer | Uint8Array;
export type SqliteBindParams = SqliteParamValue[] | Record<string, SqliteParamValue>;

export interface SqliteOpenOptions {
  readonly?: boolean;
  flags?: number;
}

export interface SqliteRunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface SqliteStatement {
  bind(params?: SqliteBindParams): SqliteStatement;
  step(): boolean;
  row<T = Record<string, unknown>>(): T | null;
  get<T = Record<string, unknown>>(params?: SqliteBindParams): T | null;
  all<T = Record<string, unknown>>(params?: SqliteBindParams): T[];
  run(params?: SqliteBindParams): SqliteRunResult;
  reset(): SqliteStatement;
  clearBindings(): SqliteStatement;
  finalize(): void;
  columnNames(): string[];
  parameterNames(): string[];
}

export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  run(sql: string, params?: SqliteBindParams): SqliteRunResult;
  get<T = Record<string, unknown>>(sql: string, params?: SqliteBindParams): T | null;
  all<T = Record<string, unknown>>(sql: string, params?: SqliteBindParams): T[];
  transaction<T>(fn: (db: SqliteDatabase) => T): T;
  close(): void;
}

export interface MemoryInfo {
  jsHeapUsedBytes: number;
  jsHeapLimitBytes: number;
  jsMallocSizeBytes: number;
  jsObjectCount: number;
  jsMemoryUsedCount: number;
  processRssBytes: number;
  processVmBytes: number;
  systemTotalBytes: number;
  systemAvailableBytes: number;
  deviceRamMb: number;
}

export interface ImePromptOptions {
  text?: string;
  placeholder?: string;
  maxLength?: number;
  inputType?: "text" | "number" | "digit" | "phone" | "tel" | "password" | "ascii" | "email" | "url";
  keyboardMode?: "default" | "pinyin9" | "pinyin26";
  capsLockSwitchOn?: boolean;
}

export interface ImePromptResult {
  confirmed: boolean;
  text: string;
}

export interface InstallPackageResult {
  ok: boolean;
  appId: string;
  error?: string;
}

export interface BroadcastMessage<T = unknown> {
  action: string;
  senderAppId: string;
  payload: T;
  timestampMs: number;
}

export interface JsLogEntry {
  seq: number;
  timestampMs: number;
  level: string;
  appId: string;
  message: string;
}

export interface JsLogSnapshot {
  verbose: boolean;
  entries: JsLogEntry[];
}

export interface JsErrorEntry {
  seq: number;
  timestampMs: number;
  appId: string;
  source: string;
  message: string;
}

export interface DomInspectNode {
  tag: string;
  id?: string;
  text?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  clipW?: number;
  clipH?: number;
  overflowX?: boolean;
  overflowY?: boolean;
  children?: DomInspectNode[];
}

export interface DomInspectReport {
  appId: string;
  screenWidth: number;
  screenHeight: number;
  overflowCount?: number;
  overflowNodes?: Array<{
    tag: string;
    id?: string;
    text?: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }>;
  root?: DomInspectNode | null;
  error?: string;
}

export interface ViewportCaptureResult {
  ok: boolean;
  path: string;
  uri?: string;
  error?: string;
}

export interface ShellRiskReport {
  hazardous: boolean;
  lethal?: boolean;
  category?: string;
  target?: string;
  reason?: string;
}

export interface ExecShellOptions {
  cwd?: VirtualUri | string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  signal?: AbortSignalLike;
}

export interface ExecShellResult {
  ok: boolean;
  exitCode: number;
  signal?: number;
  stdout: string;
  stderr: string;
  truncated?: boolean;
  timedOut?: boolean;
  aborted?: boolean;
  blocked?: boolean;
  lethal?: boolean;
  category?: string;
  guardrailReason?: string;
  durationMs?: number;
}

export interface StripCssValidationIssue {
  property: string;
  value?: string;
  reason: string;
  line?: number;
}

export interface StripCssValidationResult {
  valid: boolean;
  issues: StripCssValidationIssue[];
  warnings: StripCssValidationIssue[];
}

export interface BatteryStatus {
  level: number;
  charging: boolean;
}

export interface WifiStatus {
  enabled: boolean;
  connected: boolean;
  ssid: string;
  ip?: string;
  rssi?: number;
}

export interface InstalledAppSummary {
  appid: string;
  appName: string;
  version: string;
  icon?: string;
  path?: string;
  supportUninstall?: boolean;
}

export interface RunningAppSummary {
  appid: string;
  foreground: boolean;
  playingAudio: boolean;
}

export interface ScanResultEvent {
  text: string;
  ok?: boolean;
  singleLine?: boolean;
  elapsedMs?: number;
  imagePath?: string;
}

export interface AsrResultEvent {
  text: string;
  ok?: boolean;
  lang?: string;
  elapsedMs?: number;
}

export interface AsrLevelEvent {
  rms?: number;
  level?: number;
}

export type AudioOutputKind = "speaker" | "bluetooth_a2dp" | "usb_digital" | "analog_headset";

export interface AudioRouteInfo {
  kind: AudioOutputKind;
  deviceName: string;
  btMac?: string;
  btConnected: boolean;
  manualSpeakerOverride: boolean;
}

export type MediaControlAction = "play" | "pause" | "toggle" | "next" | "previous" | "stop" | "seek";

export interface MediaSessionMetadata {
  title?: string;
  artist?: string;
  coverUri?: string;
  durationMs?: number;
  positionMs?: number;
  rate?: number;
  playing?: boolean;
  paused?: boolean;
  capabilitiesMask?: number;
}

export interface MediaSessionState extends MediaSessionMetadata {
  active: boolean;
  appId: string;
  appName: string;
  explicitSdk: boolean;
}

export interface AudioPlayOptions {
  src: VirtualUri | string;
  startPosition?: number;
  rate?: number;
  volume?: number;
  loop?: boolean;
}

export interface AudioPlayerStatus {
  active: boolean;
  playing: boolean;
  paused: boolean;
  loop: boolean;
  uuid: string;
  appid: string;
  source: string;
  positionMs: number;
  durationMs: number;
  rate: number;
  volume: number;
}

export type AudioEventType = "play" | "pause" | "ended" | "timeupdate" | "loadedmetadata" | "error";

export interface AudioPlayerInstance {
  readonly uuid: string;
  play(srcOrOpts?: VirtualUri | string | AudioPlayOptions): Promise<string>;
  pause(): boolean;
  resume(): Promise<boolean>;
  stop(): boolean;
  seek(positionMs: number): boolean;
  setRate(rate: number): boolean;
  setLoop(loop: boolean): boolean;
  setVolume(volume: number): void;
  getStatus(): AudioPlayerStatus;
  on(event: AudioEventType, listener: (payload: any) => void): () => void;
  dispose(): void;
}

export interface FalconVideoElement {
  src: string;
  poster?: string;
  autoplay?: boolean;
  loop: boolean;
  muted: boolean;
  volume: number;
  playbackRate: number;
  readonly currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  play(startSec?: number): void;
  pause(): void;
  resume(): void;
  stop(): void;
  seekto(sec: number): void;
  seek(sec: number): void;
  setRate(rate: number): void;
  getRate(): number;
}

export interface NotificationPostOptions {
  tag?: string;
  title: string;
  body?: string;
  actionUrl?: string;
  priority?: "low" | "default" | "high" | number;
  ongoing?: boolean;
  headsUp?: boolean;
}

export interface NotificationItem {
  id: number;
  appId: string;
  appName: string;
  tag: string;
  title: string;
  body: string;
  actionUrl: string;
  priority: number;
  ongoing: boolean;
  read: boolean;
  timestampMs: number;
}

export interface BluetoothStatus {
  supported: boolean;
  enabled: boolean;
  connected: boolean;
  deviceName: string;
  deviceMac?: string;
}

export type ShellMode = "openfalcon" | "custom" | "stock";

export interface ShellProviderSummary {
  appid: string;
  appName: string;
  version: string;
  icon?: string;
  role: "launcher" | "sysui";
  runtime?: string;
  isBuiltin: boolean;
  sysui?: SysUiPagesConfig;
}

export interface ShellConfig {
  shellMode: "openfalcon" | "stock";
  stockShellAvailable: boolean;
  activeHomeAppId: string;
  selectedHomeAppId: string;
  selectedHomeAppName: string;
  activeSysUiAppId: string;
  selectedSysUiAppId: string;
  selectedSysUiAppName: string;
  stockHomeAppId: string;
  launchers: ShellProviderSummary[];
  sysuis: ShellProviderSummary[];
}

export type GuardrailMode = "enforce" | "warn" | "off";
export type AppEnginePolicy = "auto" | "openfalcon" | "stock";

export interface AppVisibilityEntry {
  appid: string;
  appName: string;
  version: string;
  icon?: string;
  runtime?: string;
  isOpenFalconExclusive?: boolean;
  isSystemPreset?: boolean;
  canToggleOpenFalcon?: boolean;
  canToggleStock?: boolean;
  lockedOnStock?: boolean;
  showOnOpenFalcon: boolean;
  showOnStock: boolean;
  enginePolicy?: AppEnginePolicy;
  effectiveEngine?: "openfalcon" | "stock";
  guardrailPolicy?: "inherit" | GuardrailMode;
  effectiveGuardrail?: GuardrailMode;
  stockSidecarAvailable?: boolean;
}

export interface AppVisibilityPatch {
  showOnOpenFalcon?: boolean;
  showOnStock?: boolean;
}

export interface GuardrailEventRecord {
  seq: number;
  timestampMs: number;
  appId: string;
  engine: string;
  action: string;
  category: string;
  api: string;
  target: string;
  detail: string;
}

export interface GuardrailStatsSummary {
  blockedCount: number;
  sanitizedCount: number;
  warnedCount: number;
  reapedGrabCount: number;
}

export interface GuardrailPolicyState {
  globalMode: GuardrailMode;
  thirdPartyPreferEngine: "stock" | "openfalcon";
  stockSidecarAvailable: boolean;
  protectInputGrab: boolean;
  protectSystemFs: boolean;
  protectCoreDaemons: boolean;
  protectDisplayHijack: boolean;
  stats: GuardrailStatsSummary;
  recentEvents: GuardrailEventRecord[];
}

export interface AppRuntimePolicyState {
  appId: string;
  engine: AppEnginePolicy;
  guardrail: "inherit" | GuardrailMode;
  effectiveEngine: "openfalcon" | "stock";
  effectiveGuardrail: GuardrailMode;
  isOpenFalconExclusive: boolean;
  isSystemPreset: boolean;
  stockSidecarAvailable: boolean;
}

export interface SystemSnapshot {
  timeStr: string;
  dateStr: string;
  battery: BatteryStatus;
  wifi: WifiStatus;
  bluetooth?: BluetoothStatus;
  audioRoute: AudioRouteInfo;
  volume: number;
  brightness: number;
  gripHand: GripHand;
  supportsLeftHandMode?: boolean;
  gripRightRotates180?: boolean;
  screenRotation?: number;
  homeAppId?: string;
  topPanelAppId?: string;
  selectedHomeAppId?: string;
  selectedHomeAppName?: string;
  selectedSysUiAppId?: string;
  selectedSysUiAppName?: string;
  stockHomeAppId?: string;
  stockSettingsAppId?: string;
  shellMode: "openfalcon" | "stock";
  stockShellAvailable?: boolean;
  stockSidecarAvailable?: boolean;
  guardrailMode?: GuardrailMode;
  guardrailInterceptCount?: number;
  guardrailWarnCount?: number;
  unreadNotifications: number;
  mediaSession: MediaSessionState;
}

export interface IntentHandlerInfo {
  appid: string;
  appName: string;
  icon: string;
  page: string;
  label: string;
  priority: number;
  isDefault: boolean;
}

export interface IntentRequest {
  action?: IntentAction;
  uri?: VirtualUri | string;
  mimeType?: string;
  extension?: string;
  extensions?: string[];
  title?: string;
  targetAppId?: string;
  page?: string;
  extras?: Record<string, unknown>;
  grantWrite?: boolean;
  allowPersist?: boolean;
  preferChooser?: boolean;
  includeSelf?: boolean;
  expectResult?: boolean;
  silent?: boolean;
}

export interface IntentPayload {
  requestId: string;
  callerAppId: string;
  targetAppId: string;
  targetPage: string;
  action: IntentAction;
  uri: VirtualUri | string;
  uriScope: UriScope;
  fileName: string;
  mimeType: string;
  title: string;
  extras: Record<string, any>;
  expectResult: boolean;
  writableGrant: boolean;
  timestampMs: number;
}

export interface IntentLaunchResult<T = Record<string, any>> {
  ok: boolean;
  canceled?: boolean;
  code?:
    | "NO_HANDLER"
    | "CANCELED"
    | "BACKGROUND_DENIED"
    | "RATE_LIMITED"
    | "URI_DENIED"
    | "LAUNCH_FAILED"
    | "INVALID_ARGUMENT"
    | "UNSUPPORTED"
    | string;
  message?: string;
  targetAppId?: string;
  uri?: VirtualUri | string;
  uriScope?: UriScope;
  fileName?: string;
  mimeType?: string;
  data?: T;
}

export type IntentForResultResponse<T = Record<string, any>> = IntentLaunchResult<T>;

export interface OpenWithOptions {
  action?: "view" | "edit" | "share" | IntentAction;
  mimeType?: string;
  title?: string;
  targetAppId?: string;
  page?: string;
  extras?: Record<string, unknown>;
  grantWrite?: boolean;
  allowPersist?: boolean;
  preferChooser?: boolean;
  includeSelf?: boolean;
  silent?: boolean;
}

export interface PickFileOptions {
  mimeType?: string;
  extension?: string;
  extensions?: string[];
  title?: string;
  targetAppId?: string;
  preferChooser?: boolean;
  includeSelf?: boolean;
  extras?: Record<string, unknown>;
}

export interface ShareContentOptions {
  mimeType?: string;
  title?: string;
  text?: string;
  uri?: VirtualUri | string;
  targetAppId?: string;
  preferChooser?: boolean;
  includeSelf?: boolean;
  extras?: Record<string, unknown>;
}

export interface UriGrantInfo {
  valid: boolean;
  scope?: UriScope;
  fileName?: string;
  ownerAppId?: string;
  writable?: boolean;
  persisted?: boolean;
  allowPersist?: boolean;
}

export interface SfxToneOptions {
  freqHz: number;
  durationMs?: number;
  wave?: "square" | "triangle" | "sawtooth" | "sine" | "noise";
  volume?: number;
  slideToHz?: number;
}

export interface SfxPlayOptions {
  volume?: number;
  rate?: number;
  pan?: number;
  loop?: boolean;
}

export interface CanvasImageSourceLike {
  src?: string;
  width?: number;
  height?: number;
  naturalWidth?: number;
  naturalHeight?: number;
  complete?: boolean;
  onload?: ((ev?: any) => void) | null;
  onerror?: ((ev?: any) => void) | null;
}

export interface Canvas2DContext {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  font: string;
  textAlign: "left" | "center" | "right" | "start" | "end";
  globalAlpha: number;
  imageSmoothingEnabled: boolean;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(sx: number, sy: number): void;
  rotate(angleRad: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  resetTransform(): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number, ccw?: boolean): void;
  rect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  strokeText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): { width: number };
  drawImage(image: CanvasImageSourceLike | string, dx: number, dy: number): void;
  drawImage(image: CanvasImageSourceLike | string, dx: number, dy: number, dw: number, dh: number): void;
  drawImage(
    image: CanvasImageSourceLike | string,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ): void;
  putRgbaBuffer?(
    dataOrBuf: Uint8Array | Uint8ClampedArray | ArrayBuffer,
    width: number,
    height: number,
    dx?: number,
    dy?: number
  ): void;
}

export interface OpenFalconGlobalRuntime {
  engine: string;
  version: string;
  apiLevel: number;
  tier: DeviceTier;
  platform: string;
  getRuntimeInfo(): RuntimeInfo;
  hasCapability(cap: DeviceCapability): boolean;
  getCapabilities(): string[];
  resolvePath(uri: VirtualUri | string): string;
  setImmersiveMode?(enabled: boolean): boolean;
  isImmersiveMode?(): boolean;
  sfxLoad?(path: VirtualUri | string): number;
  sfxUnload?(sfxId: number): boolean;
  sfxPlay?(sfxId: number, opts?: SfxPlayOptions): number;
  sfxStop?(voiceId?: number): boolean;
  sfxTone?(opts: SfxToneOptions): number;
}

declare global {
  // eslint-disable-next-line no-var
  var __openfalcon__: OpenFalconGlobalRuntime | undefined;
  // eslint-disable-next-line no-var
  var $falcon: any;
  // eslint-disable-next-line no-var
  var require: ((moduleName: string) => any) | undefined;
  // eslint-disable-next-line no-var
  var Audio: {
    new (src?: string): {
      src: string;
      currentTime: number;
      readonly duration: number;
      readonly paused: boolean;
      readonly ended: boolean;
      loop: boolean;
      volume: number;
      muted: boolean;
      playbackRate: number;
      autoplay: boolean;
      play(): Promise<void>;
      pause(): void;
      load(): void;
      onplay: ((ev: any) => void) | null;
      onpause: ((ev: any) => void) | null;
      onended: ((ev: any) => void) | null;
      ontimeupdate: ((ev: any) => void) | null;
      onloadedmetadata: ((ev: any) => void) | null;
      onerror: ((ev: any) => void) | null;
      addEventListener(type: string, listener: (ev: any) => void): void;
      removeEventListener(type: string, listener: (ev: any) => void): void;
    };
  };
}

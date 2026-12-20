// SPDX-License-Identifier: MIT
import type {
  Canvas2DContext,
  SfxPlayOptions,
  SfxToneOptions,
  VirtualUri,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function getOfRuntime(): any {
  return globalThis.__openfalcon__ ?? getNativeModule("openfalcon");
}

// ---------- Fixed-Timestep Game Loop ----------

export interface GameLoopOptions {
  /** Fixed simulation timestep in seconds (default: 1 / 60). */
  fixedDt?: number;
  /** Maximum simulation catch-up steps per frame (default: 4). */
  maxSubSteps?: number;
  /** Simulation tick called at a fixed dt. */
  update: (dtSec: number, elapsedSec: number) => void;
  /** Frame draw callback invoked after updates. */
  render?: (alpha: number) => void;
  /** Optional FPS readout updated once per second. */
  onFps?: (fps: number) => void;
}

export interface GameLoopController {
  start(): void;
  stop(): void;
  pause(): void;
  resume(): void;
  isRunning(): boolean;
  isPaused(): boolean;
  getFps(): number;
}

export function createGameLoop(options: GameLoopOptions): GameLoopController {
  const fixedDt = Math.max(0.004, Number(options.fixedDt) || 1 / 60);
  const maxSubSteps = Math.max(1, Math.floor(Number(options.maxSubSteps) || 4));

  let running = false;
  let paused = false;
  let rafId: any = 0;
  let lastMs = 0;
  let acc = 0;
  let elapsedSec = 0;
  let fps = 0;
  let fpsFrames = 0;
  let fpsWindowStart = 0;

  const hasRaf = typeof (globalThis as any).requestAnimationFrame === "function";
  const scheduleNext = (cb: () => void) => {
    if (hasRaf) {
      rafId = (globalThis as any).requestAnimationFrame(cb);
    } else {
      rafId = setTimeout(cb, 16);
    }
  };
  const cancelNext = () => {
    if (!rafId) return;
    if (hasRaf && typeof (globalThis as any).cancelAnimationFrame === "function") {
      (globalThis as any).cancelAnimationFrame(rafId);
    } else {
      clearTimeout(rafId);
    }
    rafId = 0;
  };

  const tick = () => {
    if (!running) return;
    const now = Date.now();
    if (lastMs <= 0) {
      lastMs = now;
      fpsWindowStart = now;
    }
    const rawDt = Math.min(0.1, Math.max(0, (now - lastMs) / 1000));
    lastMs = now;

    if (!paused) {
      acc += rawDt;
      let steps = 0;
      while (acc >= fixedDt && steps < maxSubSteps) {
        options.update(fixedDt, elapsedSec);
        elapsedSec += fixedDt;
        acc -= fixedDt;
        steps++;
      }
      if (steps >= maxSubSteps && acc > fixedDt) {
        acc = 0;
      }
    }

    if (options.render) {
      options.render(acc / fixedDt);
    }

    fpsFrames++;
    if (now - fpsWindowStart >= 1000) {
      fps = Math.round((fpsFrames * 1000) / Math.max(1, now - fpsWindowStart));
      fpsFrames = 0;
      fpsWindowStart = now;
      if (options.onFps) {
        options.onFps(fps);
      }
    }

    if (running) {
      scheduleNext(tick);
    }
  };

  return {
    start() {
      if (running) return;
      running = true;
      paused = false;
      lastMs = 0;
      acc = 0;
      fpsFrames = 0;
      scheduleNext(tick);
    },
    stop() {
      running = false;
      cancelNext();
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
      lastMs = Date.now();
    },
    isRunning() {
      return running;
    },
    isPaused() {
      return paused;
    },
    getFps() {
      return fps;
    },
  };
}

// ---------- Immersive Mode ----------

export function setGameImmersiveMode(enabled = true): boolean {
  const rt = getOfRuntime();
  if (rt && typeof rt.setImmersiveMode === "function") {
    return Boolean(rt.setImmersiveMode(Boolean(enabled)));
  }
  return false;
}

export function isGameImmersiveMode(): boolean {
  const rt = getOfRuntime();
  if (rt && typeof rt.isImmersiveMode === "function") {
    return Boolean(rt.isImmersiveMode());
  }
  return false;
}

// ---------- Low-Latency SFX & Retro Synth ----------

export type RetroTonePreset = "jump" | "shoot" | "hit" | "coin" | "click" | "explode";

const TONE_PRESETS: Record<RetroTonePreset, SfxToneOptions> = {
  jump: { freqHz: 280, slideToHz: 620, durationMs: 110, wave: "square", volume: 0.35 },
  shoot: { freqHz: 880, slideToHz: 220, durationMs: 90, wave: "sawtooth", volume: 0.32 },
  hit: { freqHz: 180, slideToHz: 55, durationMs: 130, wave: "noise", volume: 0.45 },
  coin: { freqHz: 988, slideToHz: 1319, durationMs: 120, wave: "square", volume: 0.3 },
  click: { freqHz: 660, slideToHz: 440, durationMs: 45, wave: "triangle", volume: 0.25 },
  explode: { freqHz: 140, slideToHz: 32, durationMs: 260, wave: "noise", volume: 0.5 },
};

export function playRetroTone(presetOrOpts: RetroTonePreset | SfxToneOptions): number {
  const rt = getOfRuntime();
  if (!rt || typeof rt.sfxTone !== "function") return -1;
  const opts = typeof presetOrOpts === "string" ? TONE_PRESETS[presetOrOpts] : presetOrOpts;
  return Number(rt.sfxTone(opts) ?? -1);
}

export interface SoundPool<K extends string = string> {
  play(key: K, opts?: SfxPlayOptions): number;
  stop(voiceId?: number): boolean;
  unloadAll(): void;
}

export function createSoundPool<K extends string>(
  sources: Record<K, VirtualUri | string>
): SoundPool<K> {
  const ids = new Map<string, number>();
  const ensureLoaded = (key: string): number => {
    const existing = ids.get(key);
    if (existing !== undefined && existing >= 0) return existing;
    const rt = getOfRuntime();
    const uri = (sources as Record<string, string>)[key];
    if (!rt || typeof rt.sfxLoad !== "function" || !uri) return -1;
    const id = Number(rt.sfxLoad(uri) ?? -1);
    if (id >= 0) ids.set(key, id);
    return id;
  };

  return {
    play(key: K, opts?: SfxPlayOptions): number {
      const rt = getOfRuntime();
      if (!rt || typeof rt.sfxPlay !== "function") return -1;
      const id = ensureLoaded(String(key));
      if (id < 0) return -1;
      return Number(rt.sfxPlay(id, opts) ?? -1);
    },
    stop(voiceId?: number): boolean {
      const rt = getOfRuntime();
      if (!rt || typeof rt.sfxStop !== "function") return false;
      return Boolean(rt.sfxStop(voiceId ?? -1));
    },
    unloadAll(): void {
      const rt = getOfRuntime();
      if (rt && typeof rt.sfxUnload === "function") {
        for (const id of ids.values()) {
          if (id >= 0) rt.sfxUnload(id);
        }
      }
      ids.clear();
    },
  };
}

// ---------- Hardware & Simulator Keys ----------

export interface GameKeyEvent {
  key: string;
  down: boolean;
  raw?: unknown;
}

const SIM_KEY_MAP: Record<string, string> = {
  ArrowLeft: "LEFT",
  KeyA: "LEFT",
  ArrowRight: "RIGHT",
  KeyD: "RIGHT",
  ArrowUp: "UP",
  KeyW: "UP",
  ArrowDown: "DOWN",
  KeyS: "DOWN",
  Space: "PEN_TIP",
  KeyJ: "PEN_TIP",
  KeyK: "PEN_BTN",
  Enter: "PEN_BTN",
  Escape: "BACK",
};

export function onGameKey(handler: (ev: GameKeyEvent) => void): () => void {
  const falcon = globalThis.$falcon;
  const onFalconBtn = (payload: any) => {
    if (!payload) return;
    handler({
      key: String(payload.key || ""),
      down: Number(payload.action) === 1,
      raw: payload,
    });
  };
  if (falcon && typeof falcon.on === "function") {
    falcon.on("buttonEvent", onFalconBtn);
  }

  let onWinKeyDown: ((e: any) => void) | null = null;
  let onWinKeyUp: ((e: any) => void) | null = null;
  const win = (globalThis as any).window;
  if (win && typeof win.addEventListener === "function") {
    onWinKeyDown = (e: any) => {
      if (e.repeat) return;
      const mapped = SIM_KEY_MAP[String(e.code || "")] || SIM_KEY_MAP[String(e.key || "")];
      if (!mapped) return;
      handler({ key: mapped, down: true, raw: e });
    };
    onWinKeyUp = (e: any) => {
      const mapped = SIM_KEY_MAP[String(e.code || "")] || SIM_KEY_MAP[String(e.key || "")];
      if (!mapped) return;
      handler({ key: mapped, down: false, raw: e });
    };
    win.addEventListener("keydown", onWinKeyDown);
    win.addEventListener("keyup", onWinKeyUp);
  }

  return () => {
    if (falcon && typeof falcon.off === "function") {
      falcon.off("buttonEvent", onFalconBtn);
    }
    if (win && typeof win.removeEventListener === "function") {
      if (onWinKeyDown) win.removeEventListener("keydown", onWinKeyDown);
      if (onWinKeyUp) win.removeEventListener("keyup", onWinKeyUp);
    }
  };
}

// ---------- Multi-Touch Virtual Controls ----------

export interface TouchPointer {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
}

export interface MultiTouchState {
  handleEvent(
    phase: "touchstart" | "touchmove" | "touchend" | "touchcancel",
    ev: any,
    origin?: { x?: number; y?: number; scaleX?: number; scaleY?: number }
  ): void;
  getPointers(): TouchPointer[];
  getPointer(id: number): TouchPointer | undefined;
  clear(): void;
}

export function createMultiTouchState(): MultiTouchState {
  const pointers = new Map<number, TouchPointer>();

  const extractList = (ev: any): any[] => {
    if (!ev) return [];
    if (Array.isArray(ev.changedTouches) && ev.changedTouches.length > 0) {
      return ev.changedTouches;
    }
    if (Array.isArray(ev.touches) && ev.touches.length > 0) {
      return ev.touches;
    }
    return [ev];
  };

  return {
    handleEvent(phase, ev, origin) {
      const ox = origin?.x ?? 0;
      const oy = origin?.y ?? 0;
      const sx = origin?.scaleX ?? 1;
      const sy = origin?.scaleY ?? 1;
      const list = extractList(ev);
      for (let i = 0; i < list.length; i++) {
        const pt = list[i];
        const id = Number(pt.identifier ?? 0);
        const rawX = Number(pt.clientX ?? pt.pageX ?? pt.x ?? 0);
        const rawY = Number(pt.clientY ?? pt.pageY ?? pt.y ?? 0);
        const x = (rawX - ox) * sx;
        const y = (rawY - oy) * sy;

        if (phase === "touchend" || phase === "touchcancel") {
          pointers.delete(id);
        } else {
          const prev = pointers.get(id);
          pointers.set(id, {
            id,
            x,
            y,
            startX: prev && phase !== "touchstart" ? prev.startX : x,
            startY: prev && phase !== "touchstart" ? prev.startY : y,
          });
        }
      }
    },
    getPointers() {
      return Array.from(pointers.values());
    },
    getPointer(id: number) {
      return pointers.get(id);
    },
    clear() {
      pointers.clear();
    },
  };
}

export interface VirtualDpadOptions {
  cx: number;
  cy: number;
  radius: number;
  deadzone?: number;
}

export interface VirtualDpadState {
  active: boolean;
  dx: number;
  dy: number;
  dirX: -1 | 0 | 1;
  dirY: -1 | 0 | 1;
}

export function createVirtualDpad(opts: VirtualDpadOptions) {
  let latchedId: number | null = null;
  let lastState: VirtualDpadState = { active: false, dx: 0, dy: 0, dirX: 0, dirY: 0 };
  const radius = Math.max(12, opts.radius);
  const deadzone = opts.deadzone ?? 0.22;

  return {
    update(touch: MultiTouchState): VirtualDpadState {
      let ptr = latchedId !== null ? touch.getPointer(latchedId) : undefined;
      if (!ptr) {
        latchedId = null;
        for (const p of touch.getPointers()) {
          const dist = Math.hypot(p.x - opts.cx, p.y - opts.cy);
          if (dist <= radius * 1.35) {
            latchedId = p.id;
            ptr = p;
            break;
          }
        }
      }
      if (!ptr) {
        lastState = { active: false, dx: 0, dy: 0, dirX: 0, dirY: 0 };
        return lastState;
      }
      const vx = (ptr.x - opts.cx) / radius;
      const vy = (ptr.y - opts.cy) / radius;
      const mag = Math.hypot(vx, vy);
      const clampedMag = Math.min(1, mag);
      const dx = mag > 1e-4 ? (vx / mag) * clampedMag : 0;
      const dy = mag > 1e-4 ? (vy / mag) * clampedMag : 0;
      const dirX: -1 | 0 | 1 = dx > deadzone ? 1 : dx < -deadzone ? -1 : 0;
      const dirY: -1 | 0 | 1 = dy > deadzone ? 1 : dy < -deadzone ? -1 : 0;
      lastState = { active: true, dx, dy, dirX, dirY };
      return lastState;
    },
    draw(
      ctx: Canvas2DContext,
      colors?: { ring?: string; knob?: string; activeKnob?: string }
    ) {
      ctx.save();
      ctx.strokeStyle = colors?.ring ?? "rgba(255,255,255,0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(opts.cx, opts.cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      const kx = opts.cx + lastState.dx * radius * 0.65;
      const ky = opts.cy + lastState.dy * radius * 0.65;
      ctx.fillStyle = lastState.active
        ? colors?.activeKnob ?? "rgba(77,166,255,0.75)"
        : colors?.knob ?? "rgba(255,255,255,0.32)";
      ctx.beginPath();
      ctx.arc(kx, ky, radius * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
  };
}

export interface VirtualButtonOptions {
  cx: number;
  cy: number;
  radius: number;
  label?: string;
}

export interface VirtualButtonState {
  pressed: boolean;
  justPressed: boolean;
  justReleased: boolean;
}

export function createVirtualButton(opts: VirtualButtonOptions) {
  let wasPressed = false;
  const radius = Math.max(10, opts.radius);

  return {
    update(touch: MultiTouchState): VirtualButtonState {
      let pressed = false;
      for (const p of touch.getPointers()) {
        if (Math.hypot(p.x - opts.cx, p.y - opts.cy) <= radius * 1.15) {
          pressed = true;
          break;
        }
      }
      const state: VirtualButtonState = {
        pressed,
        justPressed: pressed && !wasPressed,
        justReleased: !pressed && wasPressed,
      };
      wasPressed = pressed;
      return state;
    },
    draw(
      ctx: Canvas2DContext,
      colors?: { bg?: string; activeBg?: string; border?: string; text?: string }
    ) {
      ctx.save();
      ctx.fillStyle = wasPressed
        ? colors?.activeBg ?? "rgba(255,95,109,0.75)"
        : colors?.bg ?? "rgba(255,255,255,0.16)";
      ctx.strokeStyle = colors?.border ?? "rgba(255,255,255,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(opts.cx, opts.cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (opts.label) {
        ctx.fillStyle = colors?.text ?? "#FFFFFF";
        ctx.font = `bold ${Math.max(12, Math.round(radius * 0.52))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(opts.label, opts.cx, opts.cy + radius * 0.18);
      }
      ctx.restore();
    },
  };
}

// ---------- Sprite Sheet & Framebuffer Blit ----------

export interface SpriteSheet {
  isReady(): boolean;
  drawFrame(
    ctx: Canvas2DContext,
    frameIndex: number,
    dx: number,
    dy: number,
    dw?: number,
    dh?: number
  ): boolean;
}

export function createSpriteSheet(
  src: VirtualUri | string,
  frameW: number,
  frameH: number
): SpriteSheet {
  let ready = false;
  let img: any = null;
  const ImgCtor = (globalThis as any).Image;
  if (typeof ImgCtor === "function") {
    img = new ImgCtor();
    img.onload = () => {
      ready = true;
    };
    img.src = src;
  }

  return {
    isReady: () => ready && (img?.naturalWidth ?? img?.width ?? 0) > 0,
    drawFrame(ctx, frameIndex, dx, dy, dw, dh) {
      if (!img || !ready) return false;
      const totalW = Number(img.naturalWidth || img.width || 0);
      if (totalW <= 0) return false;
      const cols = Math.max(1, Math.floor(totalW / Math.max(1, frameW)));
      const idx = Math.max(0, Math.floor(frameIndex));
      const sx = (idx % cols) * frameW;
      const sy = Math.floor(idx / cols) * frameH;
      ctx.drawImage(img, sx, sy, frameW, frameH, dx, dy, dw ?? frameW, dh ?? frameH);
      return true;
    },
  };
}

export function blitRgbaFramebuffer(
  ctx: Canvas2DContext,
  rgba: Uint8Array | Uint8ClampedArray | ArrayBuffer,
  width: number,
  height: number,
  dx = 0,
  dy = 0
): boolean {
  if (typeof ctx.putRgbaBuffer === "function") {
    ctx.putRgbaBuffer(rgba, width, height, dx, dy);
    return true;
  }
  const anyCtx = ctx as any;
  if (typeof anyCtx.createImageData === "function" && typeof anyCtx.putImageData === "function") {
    const imgData = anyCtx.createImageData(width, height);
    const bytes = rgba instanceof ArrayBuffer ? new Uint8Array(rgba) : rgba;
    imgData.data.set(bytes.subarray(0, width * height * 4));
    anyCtx.putImageData(imgData, dx, dy);
    return true;
  }
  return false;
}

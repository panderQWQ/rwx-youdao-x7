// SPDX-License-Identifier: MIT
import type {
  AudioEventType,
  AudioPlayOptions,
  AudioPlayerInstance,
  AudioPlayerStatus,
  MediaControlAction,
  MediaSessionMetadata,
  MediaSessionState,
  VirtualUri,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function soundMod(): any {
  return getNativeModule("soundPlayer") ?? getNativeModule("audioPlayer") ?? getNativeModule("mediaPlayer");
}

function emptyAudioStatus(): AudioPlayerStatus {
  return {
    active: false,
    playing: false,
    paused: false,
    loop: false,
    uuid: "",
    appid: "",
    source: "",
    positionMs: 0,
    durationMs: 0,
    rate: 1,
    volume: 1,
  };
}

/** Plays a local, `bundle://`, `internal://`, `data:audio/*`, or `http(s)://` audio stream through HostAudioMixer. */
export function playAudio(srcOrOpts: VirtualUri | string | AudioPlayOptions): Promise<string> {
  const sp = soundMod();
  if (!sp?.playFile) {
    return Promise.reject(new Error("[OpenFalcon SDK] soundPlayer module unavailable"));
  }
  const opts: AudioPlayOptions = typeof srcOrOpts === "string" ? { src: srcOrOpts } : srcOrOpts;
  return new Promise((resolve, reject) => {
    try {
      sp.playFile({
        src: opts.src,
        startPosition: opts.startPosition ?? 0,
        rate: opts.rate ?? 1,
        volume: opts.volume,
        loop: opts.loop ?? false,
        success: (uuid: string) => resolve(String(uuid || "")),
        fail: (err: any) => reject(new Error(err?.message ?? err?.error ?? "audio playback failed")),
      });
    } catch (e: any) {
      reject(new Error(e?.message ?? String(e)));
    }
  });
}

export function pauseAudio(uuid?: string): boolean {
  const sp = soundMod();
  return Boolean(uuid ? sp?.pause?.(uuid) : sp?.pause?.());
}

export function resumeAudio(uuid?: string): boolean {
  const sp = soundMod();
  return Boolean(uuid ? sp?.resume?.(uuid) : sp?.resume?.());
}

export function stopAudio(uuid?: string): boolean {
  const sp = soundMod();
  return Boolean(uuid ? sp?.stop?.(uuid) : sp?.stop?.());
}

export function seekAudio(positionMs: number, uuid?: string): boolean {
  const sp = soundMod();
  const pos = Math.max(0, Math.round(positionMs));
  return Boolean(uuid ? sp?.seek?.(uuid, pos) : sp?.seek?.(pos));
}

export function setAudioRate(rate: number, uuid?: string): boolean {
  const sp = soundMod();
  return Boolean(uuid ? sp?.setRate?.(uuid, rate) : sp?.setRate?.(rate));
}

export function setAudioLoop(loop: boolean, uuid?: string): boolean {
  const sp = soundMod();
  return Boolean(uuid ? sp?.setLoop?.(uuid, loop) : sp?.setLoop?.(loop));
}

export function setAudioVolume(volume: number): void {
  const clamped = Math.max(0, Math.min(1, volume > 1 ? volume / 100 : volume));
  soundMod()?.setVolume?.(clamped);
}

export function getAudioVolume(): number {
  const v = soundMod()?.getVolume?.();
  return typeof v === "number" ? v : 1;
}

export function getAudioStatus(): AudioPlayerStatus {
  const st = soundMod()?.getStatus?.();
  if (!st || typeof st !== "object") return emptyAudioStatus();
  return {
    active: Boolean(st.active),
    playing: Boolean(st.playing),
    paused: Boolean(st.paused),
    loop: Boolean(st.loop),
    uuid: String(st.uuid ?? ""),
    appid: String(st.appid ?? ""),
    source: String(st.source ?? ""),
    positionMs: Number(st.positionMs ?? st.position ?? 0) || 0,
    durationMs: Number(st.durationMs ?? st.duration ?? 0) || 0,
    rate: Number(st.rate ?? 1) || 1,
    volume: typeof st.volume === "number" ? st.volume : 1,
  };
}

function subscribeSoundEvent(
  eventNames: string[],
  handler: (uuid: string, payload: any) => void
): () => void {
  const sp = soundMod();
  if (!sp?.on) return () => {};
  const primary = eventNames[0];
  sp.on(primary, handler);
  return () => {
    sp.off?.(primary, handler);
  };
}

export function onAudioFinished(cb: (uuid: string, ev: any) => void): () => void {
  return subscribeSoundEvent(["playFinished"], cb);
}

export function onAudioError(cb: (uuid: string, ev: any) => void): () => void {
  return subscribeSoundEvent(["playError"], cb);
}

export function onAudioTimeUpdate(cb: (uuid: string, ev: { position: number; durationMs: number }) => void): () => void {
  return subscribeSoundEvent(["timeupdate"], cb);
}

/** High-level stateful audio player controller bound to an instance UUID and optional MediaSession sync. */
export function createAudioPlayer(
  initialOpts?: Partial<AudioPlayOptions> & {
    mediaSession?: Pick<MediaSessionMetadata, "title" | "artist" | "coverUri" | "capabilitiesMask">;
  }
): AudioPlayerInstance {
  let activeUuid = "";
  let disposed = false;
  const listeners = new Map<AudioEventType, Set<(payload: any) => void>>();

  const emit = (type: AudioEventType, payload: any) => {
    const set = listeners.get(type);
    if (!set) return;
    for (const fn of Array.from(set)) {
      try {
        fn(payload);
      } catch {
        // Ignore listener error
      }
    }
  };

  const unsubMeta = subscribeSoundEvent(["loadedmetadata"], (id, ev) => {
    if (!activeUuid || id !== activeUuid) return;
    if (initialOpts?.mediaSession) {
      updateMediaSession({
        ...initialOpts.mediaSession,
        durationMs: Number(ev?.durationMs ?? 0) || undefined,
      });
    }
    emit("loadedmetadata", ev);
  });
  const unsubTime = subscribeSoundEvent(["timeupdate"], (id, ev) => {
    if (!activeUuid || id !== activeUuid) return;
    emit("timeupdate", ev);
  });
  const unsubEnd = subscribeSoundEvent(["playFinished"], (id, ev) => {
    if (!activeUuid || id !== activeUuid) return;
    activeUuid = "";
    emit("ended", ev);
  });
  const unsubErr = subscribeSoundEvent(["playError"], (id, ev) => {
    if (activeUuid && id !== activeUuid) return;
    activeUuid = "";
    emit("error", ev);
  });

  return {
    get uuid() {
      return activeUuid;
    },
    async play(srcOrOpts?: VirtualUri | string | AudioPlayOptions): Promise<string> {
      if (disposed) throw new Error("AudioPlayer disposed");
      const opts: AudioPlayOptions =
        typeof srcOrOpts === "string"
          ? { ...initialOpts, src: srcOrOpts }
          : { ...(initialOpts as AudioPlayOptions), ...(srcOrOpts ?? {}) };
      if (!opts.src) throw new Error("Missing audio src");
      activeUuid = await playAudio(opts);
      if (initialOpts?.mediaSession) {
        updateMediaSession({
          ...initialOpts.mediaSession,
          playing: true,
          paused: false,
          positionMs: opts.startPosition ?? 0,
          rate: opts.rate ?? 1,
        });
      }
      emit("play", { uuid: activeUuid, src: opts.src });
      return activeUuid;
    },
    pause(): boolean {
      if (!activeUuid) return false;
      const ok = pauseAudio(activeUuid);
      if (ok) emit("pause", { uuid: activeUuid });
      return ok;
    },
    async resume(): Promise<boolean> {
      if (!activeUuid) return false;
      const ok = resumeAudio(activeUuid);
      if (ok) emit("play", { uuid: activeUuid });
      return ok;
    },
    stop(): boolean {
      if (!activeUuid) return false;
      const id = activeUuid;
      activeUuid = "";
      return stopAudio(id);
    },
    seek(positionMs: number): boolean {
      if (!activeUuid) return false;
      return seekAudio(positionMs, activeUuid);
    },
    setRate(rate: number): boolean {
      if (!activeUuid) return false;
      return setAudioRate(rate, activeUuid);
    },
    setLoop(loop: boolean): boolean {
      if (!activeUuid) return false;
      return setAudioLoop(loop, activeUuid);
    },
    setVolume(volume: number): void {
      setAudioVolume(volume);
    },
    getStatus(): AudioPlayerStatus {
      const st = getAudioStatus();
      if (!activeUuid || st.uuid !== activeUuid) return emptyAudioStatus();
      return st;
    },
    on(event: AudioEventType, listener: (payload: any) => void): () => void {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener);
      return () => {
        set?.delete(listener);
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (activeUuid) stopAudio(activeUuid);
      activeUuid = "";
      unsubMeta();
      unsubTime();
      unsubEnd();
      unsubErr();
      listeners.clear();
    },
  };
}

export function updateMediaSession(meta: MediaSessionMetadata): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.updateMediaSession?.(meta));
}

export function clearMediaSession(): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.clearMediaSession?.());
}

export function getMediaSession(): MediaSessionState | null {
  const ofMod = getNativeModule("openfalcon");
  const res = ofMod?.getMediaSession?.();
  return res && typeof res === "object" ? (res as MediaSessionState) : null;
}

/**
 * Dispatches a media control action (`play`/`pause`/`toggle`/`stop`/`next`/`previous`/`seek`).
 * An app may control its own active `MediaSession` directly; cross-app global control requires
 * `shell.launcher` or `shell.sysui` manifest permission.
 */
export function dispatchMediaControl(action: MediaControlAction, seekMs = 0): boolean {
  const ofMod = getNativeModule("openfalcon");
  return Boolean(ofMod?.dispatchMediaControl?.(action, seekMs));
}

export function onMediaAction(handler: ((action: MediaControlAction, seekMs: number) => void) | null): void {
  const ofMod = getNativeModule("openfalcon");
  ofMod?.onMediaAction?.(handler);
}

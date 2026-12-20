// SPDX-License-Identifier: MIT
import type { CreateElementFn, IntentPayload, StripStyleSheet } from "@openfalcon/types";
import { onIntent as registerSdkIntentListener } from "./intent.js";

export interface AppDefinition {
  name: string;
  version?: string;
  pages: Record<string, () => Promise<any>>;
  styles?: StripStyleSheet;
  onLaunch?: (opts: { page?: string }) => void | Promise<void>;
  onIntent?: (intent: IntentPayload) => void | Promise<void>;
  onShow?: (opts: { page?: string }) => void | Promise<void>;
  onHide?: () => void;
  onDestroy?: () => void;
}

/**
 * Registers an OpenFalcon MiniApp entry and page module map without manual `$falcon.__AppClazz` boilerplate.
 */
export function defineApp(config: AppDefinition): any {
  const BaseApp = globalThis.$falcon?.App ?? class {};
  class SdkApp extends BaseApp {
    onLaunch(opts: { page?: string }) {
      return config.onLaunch?.(opts);
    }
    onShow(opts: { page?: string }) {
      return config.onShow?.(opts);
    }
    onHide() {
      config.onHide?.();
    }
    onDestroy() {
      config.onDestroy?.();
    }
  }

  const pageKeys = Object.keys(config.pages);
  (SdkApp as any).meta = {
    name: config.name,
    version: config.version ?? "1.0.0",
    isSingleJsBundle: true,
    pages: pageKeys,
    styles: config.styles ?? {},
  };

  if (globalThis.$falcon) {
    globalThis.$falcon.__AppClazz = SdkApp;
    globalThis.$falcon.__loadModuleDefault = async (pageName: string) => {
      const clean = String(pageName || "index").replace(/^\.?\//, "");
      const loader = config.pages[clean] ?? config.pages.index;
      if (!loader) return null;
      const mod = await loader();
      return mod?.default ?? mod;
    };
  }
  if (typeof config.onIntent === "function") {
    registerSdkIntentListener((intent) => {
      void config.onIntent?.(intent);
    });
  }

  return SdkApp;
}

export interface PageComponentOptions<D = Record<string, any>> {
  name?: string;
  data?: () => D;
  computed?: Record<string, (this: D & any) => any>;
  methods?: Record<string, (this: D & any, ...args: any[]) => any>;
  components?: Record<string, any>;
  style?: StripStyleSheet;
  mounted?: (this: D & any) => void;
  beforeDestroy?: (this: D & any) => void;
  onLoad?: (this: D & any, query: Record<string, string>) => void;
  onShow?: (this: D & any) => void;
  onHide?: (this: D & any) => void;
  onBackPress?: (this: D & any) => boolean;
  render?: (this: D & any, h: CreateElementFn) => any;
}

/**
 * Type-safe page component helper compatible with both `.vue` SFC compilation and TSX/render functions.
 */
export function definePage<D = Record<string, any>>(
  options: PageComponentOptions<D>
): PageComponentOptions<D> {
  return options;
}

// SPDX-License-Identifier: MIT
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";

const requireCjs = createRequire(import.meta.url);

interface IconifySet {
  width?: number;
  height?: number;
  icons: Record<string, { body: string; width?: number; height?: number }>;
  aliases?: Record<string, { parent: string }>;
}

let cachedIconsSet: IconifySet | null = null;
let cachedResvgCtor: any = null;

function getMaterialSymbolsSet(): IconifySet {
  if (!cachedIconsSet) {
    cachedIconsSet = requireCjs("@iconify-json/material-symbols/icons.json") as IconifySet;
  }
  return cachedIconsSet;
}

function getResvg(): any {
  if (!cachedResvgCtor) {
    cachedResvgCtor = requireCjs("@resvg/resvg-js").Resvg;
  }
  return cachedResvgCtor;
}

export function normalizeMdIconName(raw: string): string {
  return raw
    .trim()
    .replace(/^md:/, "")
    .replace(/_/g, "-")
    .toLowerCase();
}

function lookupSymbolEntry(set: IconifySet, rawName: string): { body: string; w: number; h: number } | null {
  const base = normalizeMdIconName(rawName);
  const candidates = [
    `${base}-rounded`,
    base,
    `${base}-outline-rounded`,
    `${base}-outline`,
  ];
  for (const key of candidates) {
    let target = key;
    if (!set.icons[target] && set.aliases?.[target]?.parent) {
      target = set.aliases[target].parent;
    }
    const entry = set.icons[target];
    if (entry) {
      return {
        body: entry.body,
        w: entry.width ?? set.width ?? 24,
        h: entry.height ?? set.height ?? 24,
      };
    }
  }
  return null;
}

const ICON_TONES: Record<string, string> = {
  "": "#E6E8EE",       // M3 onSurface / onSecondaryContainer light
  "__muted": "#B8BAC4",// M3 onSurfaceVariant
  "__dark": "#10141C", // M3 onPrimary dark (for filled pastel buttons)
};

/**
 * Scans source/bundle code for Material Symbol references (`"md:<name>"` or `<MdIcon name="<name>"`)
 * and rasterizes ONLY the referenced icons into crisp `48x48` RGBA PNG textures under `dist/assets/md-icons/`.
 */
export function extractAndEmitMaterialIcons(
  bundleSources: string[],
  outDir: string,
  extraIcons: string[] = []
): number {
  const discovered = new Set<string>(extraIcons.map(normalizeMdIconName).filter(Boolean));

  const mdPrefixRe = /["'`]md:([a-zA-Z0-9_-]+)["'`]/g;
  const mdTagPropRe = /<MdIcon\b[^>]*?\bname=["']([a-zA-Z0-9_:-]+)["']/g;

  for (const code of bundleSources) {
    if (code.includes("MdTopAppBar") || code.includes("MdNavRail")) {
      discovered.add("arrow-back");
    }
    if (code.includes("MdChip")) {
      discovered.add("check");
    }
    if (code.includes("MdTextField")) {
      discovered.add("close");
    }
    if (code.includes("MdPromptBar")) {
      discovered.add("mic");
      discovered.add("send");
      discovered.add("stop");
      discovered.add("document-scanner");
    }
    if (code.includes("MdCodeView")) {
      discovered.add("content-copy");
      discovered.add("check");
    }
    if (code.includes("MdEmptyState")) {
      discovered.add("inbox");
    }
    let m: RegExpExecArray | null;
    while ((m = mdPrefixRe.exec(code)) !== null) {
      discovered.add(normalizeMdIconName(m[1]));
    }
    while ((m = mdTagPropRe.exec(code)) !== null) {
      discovered.add(normalizeMdIconName(m[1]));
    }
  }

  if (discovered.size === 0) return 0;

  const set = getMaterialSymbolsSet();
  const Resvg = getResvg();
  const iconsDir = path.join(outDir, "assets", "md-icons");
  fs.mkdirSync(iconsDir, { recursive: true });

  let emittedCount = 0;
  for (const iconName of discovered) {
    const entry = lookupSymbolEntry(set, iconName);
    if (!entry) {
      console.warn(`[openfalcon:icons] Material Symbol '${iconName}' not found in @iconify-json/material-symbols`);
      continue;
    }
    for (const [suffix, hexColor] of Object.entries(ICON_TONES)) {
      const coloredBody = entry.body.replace(/currentColor/g, hexColor);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${entry.w} ${entry.h}" width="48" height="48">${coloredBody}</svg>`;
      const pngBytes: Buffer = new Resvg(svg).render().asPng();
      fs.writeFileSync(path.join(iconsDir, `${iconName}${suffix}.png`), pngBytes);
    }
    emittedCount++;
  }
  return emittedCount;
}

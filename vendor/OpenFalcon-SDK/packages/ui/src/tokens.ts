// SPDX-License-Identifier: MIT
import { CorePalette, argbFromHex, hexFromArgb } from "@material/material-color-utilities";

export type MdPaletteName = "googleBlue" | "baselinePurple" | "emeraldTeal" | "warmAmber";

export interface MdColorScheme {
  name: string;
  seedHex: string;
  // Primary tonal roles
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  // Secondary tonal roles
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  // Tertiary tonal roles
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  // Error roles
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  // Pure-Black AMOLED & M3 Tonal Surface Container hierarchy
  background: string;
  onBackground: string;
  surface: string;
  surfaceDim: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  disabledContainer: string;
  onDisabled: string;
}

export interface MdSeedOptions {
  /** Keep root `background` and `surface` at `#000000` to blend into dictionary pen bezels (default: `true`). */
  pureBlack?: boolean;
  name?: string;
}

/**
 * Generates a complete Material Design 3 Dark / Pure-Black color scheme from any hex seed color
 * using Google's official HCT (`@material/material-color-utilities`) perceptual color space.
 */
export function createMdSchemeFromSeed(seedHex: string, opts: MdSeedOptions = {}): MdColorScheme {
  const pureBlack = opts.pureBlack !== false;
  const p = CorePalette.of(argbFromHex(seedHex));
  const tone = (pal: { tone(t: number): number }, t: number) => hexFromArgb(pal.tone(t));

  return {
    name: opts.name ?? seedHex,
    seedHex,
    primary: tone(p.a1, 80),
    onPrimary: tone(p.a1, 20),
    primaryContainer: tone(p.a1, 30),
    onPrimaryContainer: tone(p.a1, 90),

    secondary: tone(p.a2, 80),
    onSecondary: tone(p.a2, 20),
    secondaryContainer: tone(p.a2, 30),
    onSecondaryContainer: tone(p.a2, 90),

    tertiary: tone(p.a3, 80),
    onTertiary: tone(p.a3, 20),
    tertiaryContainer: tone(p.a3, 30),
    onTertiaryContainer: tone(p.a3, 90),

    error: tone(p.error, 80),
    onError: tone(p.error, 20),
    errorContainer: tone(p.error, 30),
    onErrorContainer: tone(p.error, 90),

    background: pureBlack ? "#000000" : tone(p.n1, 6),
    onBackground: tone(p.n1, 90),
    surface: pureBlack ? "#000000" : tone(p.n1, 6),
    surfaceDim: tone(p.n1, 4),
    surfaceContainerLowest: tone(p.n1, 4),
    surfaceContainerLow: tone(p.n1, 10),
    surfaceContainer: tone(p.n1, 14),
    surfaceContainerHigh: tone(p.n1, 19),
    surfaceContainerHighest: tone(p.n1, 24),
    onSurface: tone(p.n1, 90),
    onSurfaceVariant: tone(p.n2, 80),
    outline: tone(p.n2, 60),
    outlineVariant: tone(p.n2, 30),
    inverseSurface: tone(p.n1, 90),
    inverseOnSurface: tone(p.n1, 20),
    disabledContainer: tone(p.n1, 16),
    onDisabled: tone(p.n2, 45),
  };
}

export const MdPalettes: Record<MdPaletteName, MdColorScheme> = {
  googleBlue: createMdSchemeFromSeed("#1A73E8", { name: "googleBlue", pureBlack: true }),
  baselinePurple: createMdSchemeFromSeed("#6750A4", { name: "baselinePurple", pureBlack: true }),
  emeraldTeal: createMdSchemeFromSeed("#00897B", { name: "emeraldTeal", pureBlack: true }),
  warmAmber: createMdSchemeFromSeed("#FB8C00", { name: "warmAmber", pureBlack: true }),
};

export const MdShape = {
  none: "0px",
  extraSmall: "4spx",
  small: "8spx",
  medium: "12spx",
  large: "16spx",
  extraLarge: "24spx",
  full: "999spx",
} as const;

export const MdTypescale = {
  headlineSmall: { fontSize: "21spx", fontWeight: "bold" },
  titleLarge: { fontSize: "19spx", fontWeight: "bold" },
  titleMedium: { fontSize: "16spx", fontWeight: "bold" },
  titleSmall: { fontSize: "14spx", fontWeight: "bold" },
  bodyLarge: { fontSize: "15spx", fontWeight: "normal" },
  bodyMedium: { fontSize: "13spx", fontWeight: "normal" },
  labelLarge: { fontSize: "14spx", fontWeight: "bold" },
  labelMedium: { fontSize: "12spx", fontWeight: "bold" },
  labelSmall: { fontSize: "11spx", fontWeight: "bold" },
} as const;

interface ThemeStore {
  palette: string;
  colors: MdColorScheme;
}

function createReactiveThemeStore(): ThemeStore {
  const raw: ThemeStore = {
    palette: "googleBlue",
    colors: { ...MdPalettes.googleBlue },
  };
  const VueCtor = (globalThis as any).Vue;
  if (VueCtor && typeof VueCtor.observable === "function") {
    return VueCtor.observable(raw);
  }
  return raw;
}

let themeStore: ThemeStore | null = null;

function ensureThemeStore(): ThemeStore {
  if (!themeStore) {
    themeStore = createReactiveThemeStore();
  }
  return themeStore;
}

export function useMdColors(): MdColorScheme {
  return ensureThemeStore().colors;
}

export function getMdPaletteName(): string {
  return ensureThemeStore().palette;
}

export function setMdPalette(name: MdPaletteName): MdColorScheme {
  const next = MdPalettes[name] ?? MdPalettes.googleBlue;
  const store = ensureThemeStore();
  store.palette = next.name;
  Object.assign(store.colors, next);
  return store.colors;
}

/**
 * Dynamically generates and applies an HCT Material 3 Pure-Black scheme from any hex seed color.
 */
export function setMdSeedColor(seedHex: string, opts?: MdSeedOptions): MdColorScheme {
  const next = createMdSchemeFromSeed(seedHex, opts);
  const store = ensureThemeStore();
  store.palette = next.name;
  Object.assign(store.colors, next);
  return store.colors;
}

// Backwards-compatible aliases
export const StripColors = MdPalettes.googleBlue;
export const StripMetrics = {
  designHeightSpx: 240,
  pagePaddingX: "16spx",
  pagePaddingY: "10spx",
  topBarHeight: "40spx",
  cardRadius: MdShape.large,
  pillRadius: MdShape.small,
  buttonRadius: MdShape.full,
} as const;

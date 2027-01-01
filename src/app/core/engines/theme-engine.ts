export type ThemeMode = 'light' | 'dark' | 'auto';

export interface ThemeColors {
  lightPrimary: string;
  darkPrimary: string;
  lightBackground: string;
  darkBackground: string;
}

export interface AutoThemePreset {
  id: string;
  name: string;
  background: string;
  primary: string;
  isDark: boolean;
  useBuiltinMaterialTokens?: boolean;
}

export interface BackgroundPreset {
  id: string;
  name: string;
  color: string;
  isDark: boolean;
}

export interface PrimaryPreset {
  id: string;
  name: string;
  color: string;
}

export interface ThemePreference extends ThemeColors {
  mode: ThemeMode;
}

export interface ComputedTheme {
  mode: ThemeMode;
  resolvedMode: 'light' | 'dark';
  isDark: boolean;
  colorScheme: 'light' | 'dark';
  label: 'Light' | 'Dark' | 'Auto';
  primary: string;
  lightPrimary: string;
  darkPrimary: string;
  lightBackground: string;
  darkBackground: string;
  background: string;
  primaryPresetId: string | null;
  lightPrimaryPresetId: string | null;
  darkPrimaryPresetId: string | null;
  lightBackgroundPresetId: string | null;
  darkBackgroundPresetId: string | null;
  useBuiltinMaterialTokens: boolean;
  cssVars: Record<string, string>;
  monacoThemeName: string;
  monacoBase: 'vs' | 'vs-dark';
  monacoColors: Record<string, string>;
  metaThemeColor: string;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export const DEFAULT_LIGHT_BACKGROUND = '#faf9fd';
export const DEFAULT_LIGHT_PRIMARY = '#005cbb';
export const DEFAULT_DARK_BACKGROUND = '#111318';
export const DEFAULT_DARK_PRIMARY = '#4fd8eb';
export const DEFAULT_PRIMARY = DEFAULT_LIGHT_PRIMARY;
export const DEFAULT_AUTO_LIGHT_PRESET_ID = 'daylight';
export const DEFAULT_AUTO_DARK_PRESET_ID = 'obsidian';

export const AUTO_LIGHT_PRESETS: readonly AutoThemePreset[] = [
  {
    id: 'daylight',
    name: 'Daylight',
    background: DEFAULT_LIGHT_BACKGROUND,
    primary: DEFAULT_LIGHT_PRIMARY,
    isDark: false,
    useBuiltinMaterialTokens: true,
  },
  {
    id: 'porcelain',
    name: 'Porcelain',
    background: '#ffffff',
    primary: '#ff6c37',
    isDark: false,
  },
  {
    id: 'alabaster',
    name: 'Alabaster',
    background: '#faf9f6',
    primary: '#d97706',
    isDark: false,
  },
  {
    id: 'parchment',
    name: 'Parchment',
    background: '#fdf6e3',
    primary: '#268bd2',
    isDark: false,
  },
  {
    id: 'mist',
    name: 'Mist',
    background: '#eef2f6',
    primary: '#14b8a6',
    isDark: false,
  },
];

export const AUTO_DARK_PRESETS: readonly AutoThemePreset[] = [
  {
    id: 'obsidian',
    name: 'Obsidian',
    background: DEFAULT_DARK_BACKGROUND,
    primary: DEFAULT_DARK_PRIMARY,
    isDark: true,
    useBuiltinMaterialTokens: true,
  },
  {
    id: 'charcoal',
    name: 'Charcoal',
    background: '#262626',
    primary: '#ff6c37',
    isDark: true,
  },
  {
    id: 'carbon',
    name: 'Carbon',
    background: '#18181b',
    primary: '#f59e0b',
    isDark: true,
  },
  {
    id: 'twilight',
    name: 'Twilight',
    background: '#282a36',
    primary: '#bd93f9',
    isDark: true,
  },
  {
    id: 'midnight',
    name: 'Midnight',
    background: '#16243a',
    primary: '#7aa2f7',
    isDark: true,
  },
  {
    id: 'nordic',
    name: 'Nordic',
    background: '#2e3440',
    primary: '#88c0d0',
    isDark: true,
  },
  {
    id: 'evergreen',
    name: 'Evergreen',
    background: '#142b24',
    primary: '#34d399',
    isDark: true,
  },
];

export const LIGHT_BACKGROUND_PRESETS: readonly BackgroundPreset[] = [
  { id: 'daylight', name: 'Daylight', color: DEFAULT_LIGHT_BACKGROUND, isDark: false },
  { id: 'porcelain', name: 'Porcelain', color: '#ffffff', isDark: false },
  { id: 'alabaster', name: 'Alabaster', color: '#faf9f6', isDark: false },
  { id: 'parchment', name: 'Parchment', color: '#fdf6e3', isDark: false },
  { id: 'mist', name: 'Mist', color: '#eef2f6', isDark: false },
  { id: 'sage', name: 'Sage', color: '#eff5f2', isDark: false },
];

export const DARK_BACKGROUND_PRESETS: readonly BackgroundPreset[] = [
  { id: 'obsidian', name: 'Obsidian', color: DEFAULT_DARK_BACKGROUND, isDark: true },
  { id: 'charcoal', name: 'Charcoal', color: '#262626', isDark: true },
  { id: 'midnight', name: 'Midnight', color: '#16243a', isDark: true },
  { id: 'plum', name: 'Plum', color: '#2a1f36', isDark: true },
  { id: 'evergreen', name: 'Evergreen', color: '#142b24', isDark: true },
  { id: 'espresso', name: 'Espresso', color: '#2b211b', isDark: true },
];

export const BACKGROUND_PRESETS: readonly BackgroundPreset[] = [
  ...LIGHT_BACKGROUND_PRESETS,
  ...DARK_BACKGROUND_PRESETS,
];

export const LIGHT_PRIMARY_PRESETS: readonly PrimaryPreset[] = [
  { id: 'cobalt', name: 'Cobalt', color: DEFAULT_LIGHT_PRIMARY },
  { id: 'teal', name: 'Teal', color: '#0f766e' },
  { id: 'emerald', name: 'Emerald', color: '#147236' },
  { id: 'olive', name: 'Olive', color: '#466e0e' },
  { id: 'amber', name: 'Amber', color: '#a14d07' },
  { id: 'crimson', name: 'Crimson', color: '#be123c' },
  { id: 'magenta', name: 'Magenta', color: '#a21caf' },
  { id: 'violet', name: 'Violet', color: '#6d28d9' },
];

export const DARK_PRIMARY_PRESETS: readonly PrimaryPreset[] = [
  { id: 'glacier', name: 'Glacier', color: DEFAULT_DARK_PRIMARY },
  { id: 'sky', name: 'Sky', color: '#7aa2f7' },
  { id: 'lavender', name: 'Lavender', color: '#c4b5fd' },
  { id: 'orchid', name: 'Orchid', color: '#f0abfc' },
  { id: 'rose', name: 'Rose', color: '#fb7185' },
  { id: 'tangerine', name: 'Tangerine', color: '#fb923c' },
  { id: 'gold', name: 'Gold', color: '#facc15' },
  { id: 'mint', name: 'Mint', color: '#4ade80' },
];

export const PRIMARY_PRESETS: readonly PrimaryPreset[] = [
  ...LIGHT_PRIMARY_PRESETS,
  ...DARK_PRIMARY_PRESETS,
];

export const SYSTEM_CSS_VAR_KEYS: readonly string[] = [
  '--mat-sys-surface',
  '--mat-sys-surface-dim',
  '--mat-sys-surface-bright',
  '--mat-sys-surface-container-lowest',
  '--mat-sys-surface-container-low',
  '--mat-sys-surface-container',
  '--mat-sys-surface-container-high',
  '--mat-sys-surface-container-highest',
  '--mat-sys-surface-tint',
  '--mat-sys-background',
  '--mat-sys-on-background',
  '--mat-sys-on-surface',
  '--mat-sys-on-surface-variant',
  '--mat-sys-outline',
  '--mat-sys-outline-variant',
  '--mat-sys-inverse-surface',
  '--mat-sys-inverse-on-surface',
  '--mat-sys-primary',
  '--mat-sys-on-primary',
  '--mat-sys-primary-container',
  '--mat-sys-on-primary-container',
  '--mat-sys-inverse-primary',
  '--mat-sys-secondary',
  '--mat-sys-on-secondary',
  '--mat-sys-secondary-container',
  '--mat-sys-on-secondary-container',
  '--mat-sys-tertiary',
  '--mat-sys-on-tertiary',
  '--mat-sys-tertiary-container',
  '--mat-sys-on-tertiary-container',
  '--mat-sys-error',
  '--mat-sys-on-error',
  '--mat-sys-error-container',
  '--mat-sys-on-error-container',
  '--mat-sys-shadow',
  '--mat-sys-scrim',
];

const HEX_SHORT_RE = /^#([0-9a-fA-F]{3})$/;
const HEX_LONG_RE = /^#([0-9a-fA-F]{6})$/;

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const shortMatch = HEX_SHORT_RE.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const longMatch = HEX_LONG_RE.exec(trimmed);
  if (longMatch) {
    return `#${longMatch[1].toLowerCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): RgbColor {
  const normalized = normalizeHexColor(hex) ?? '#000000';
  const intVal = parseInt(normalized.slice(1), 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255,
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const w = Math.max(0, Math.min(1, weightB));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex({
    r: a.r + (b.r - a.r) * w,
    g: a.g + (b.g - a.g) * w,
    b: a.b + (b.b - a.b) * w,
  });
}

function linearizeChannel(channel8Bit: number): number {
  const c = channel8Bit / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const lumA = relativeLuminance(foregroundHex);
  const lumB = relativeLuminance(backgroundHex);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Determines whether a background color belongs to a dark theme using the WCAG
 * perceptual luminance midpoint (~0.179) where white overtakes black in contrast.
 */
export function isDarkBackground(backgroundHex: string): boolean {
  return relativeLuminance(backgroundHex) < 0.179;
}

export function pickContrastingText(
  backgroundHex: string,
  lightText = '#ffffff',
  darkText = '#111318',
): string {
  const lightRatio = contrastRatio(lightText, backgroundHex);
  const darkRatio = contrastRatio(darkText, backgroundHex);
  return lightRatio >= darkRatio ? lightText : darkText;
}

/**
 * Adjusts `foregroundHex` toward white (on dark backgrounds) or black (on light
 * backgrounds) until it reaches at least `minRatio` contrast against `backgroundHex`.
 */
export function ensureContrast(
  foregroundHex: string,
  backgroundHex: string,
  minRatio = 4.5,
): string {
  const baseFg = normalizeHexColor(foregroundHex) ?? '#000000';
  const baseBg = normalizeHexColor(backgroundHex) ?? '#ffffff';
  if (contrastRatio(baseFg, baseBg) >= minRatio) {
    return baseFg;
  }

  const target = isDarkBackground(baseBg) ? '#ffffff' : '#000000';
  if (contrastRatio(target, baseBg) < minRatio) {
    return pickContrastingText(baseBg, '#ffffff', '#000000');
  }

  let low = 0;
  let high = 1;
  let best = target;
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    const candidate = mixHex(baseFg, target, mid);
    if (contrastRatio(candidate, baseBg) >= minRatio) {
      best = candidate;
      high = mid;
    } else {
      low = mid;
    }
  }
  return best;
}

export function shiftHue(hex: string, degrees: number): string {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  if (s < 0.08) {
    h = 205 / 360;
    s = 0.55;
  }

  const nextH = ((((h * 360 + degrees) % 360) + 360) % 360) / 360;
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return rgbToHex({
    r: hue2rgb(p, q, nextH + 1 / 3) * 255,
    g: hue2rgb(p, q, nextH) * 255,
    b: hue2rgb(p, q, nextH - 1 / 3) * 255,
  });
}

export function findAutoLightPreset(id: string | undefined | null): AutoThemePreset | undefined {
  if (!id) return undefined;
  return AUTO_LIGHT_PRESETS.find((preset) => preset.id === id);
}

export function findAutoDarkPreset(id: string | undefined | null): AutoThemePreset | undefined {
  if (!id) return undefined;
  return AUTO_DARK_PRESETS.find((preset) => preset.id === id);
}

export function findBackgroundPresetById(id: string | undefined | null): BackgroundPreset | undefined {
  if (!id) return undefined;
  return BACKGROUND_PRESETS.find((preset) => preset.id === id);
}

export function findPrimaryPresetById(id: string | undefined | null): PrimaryPreset | undefined {
  if (!id) return undefined;
  return PRIMARY_PRESETS.find((preset) => preset.id === id);
}

export function findBackgroundPresetByColor(color: string): BackgroundPreset | undefined {
  const normalized = normalizeHexColor(color);
  if (!normalized) return undefined;
  return BACKGROUND_PRESETS.find((preset) => preset.color.toLowerCase() === normalized);
}

export function findPrimaryPresetByColor(color: string): PrimaryPreset | undefined {
  const normalized = normalizeHexColor(color);
  if (!normalized) return undefined;
  return PRIMARY_PRESETS.find((preset) => preset.color.toLowerCase() === normalized);
}

export function normalizeLightBackground(color: unknown): string {
  const normalized = normalizeHexColor(color);
  if (
    normalized &&
    LIGHT_BACKGROUND_PRESETS.some((preset) => preset.color.toLowerCase() === normalized)
  ) {
    return normalized;
  }
  return DEFAULT_LIGHT_BACKGROUND;
}

export function normalizeDarkBackground(color: unknown): string {
  const normalized = normalizeHexColor(color);
  if (
    normalized &&
    DARK_BACKGROUND_PRESETS.some((preset) => preset.color.toLowerCase() === normalized)
  ) {
    return normalized;
  }
  return DEFAULT_DARK_BACKGROUND;
}

export function resolveThemeMode(
  preference: ThemeMode,
  systemPrefersDark: boolean,
): 'light' | 'dark' {
  if (preference === 'auto') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

export function createDefaultThemePreference(): ThemePreference {
  return {
    mode: 'auto',
    lightPrimary: DEFAULT_LIGHT_PRIMARY,
    darkPrimary: DEFAULT_DARK_PRIMARY,
    lightBackground: DEFAULT_LIGHT_BACKGROUND,
    darkBackground: DEFAULT_DARK_BACKGROUND,
  };
}

function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'auto';
}

export function parseThemePreference(
  raw: string | null,
  _systemPrefersDark: boolean,
): ThemePreference {
  if (!raw) {
    return createDefaultThemePreference();
  }
  const trimmed = raw.trim();
  if (trimmed === 'light') {
    return {
      ...createDefaultThemePreference(),
      mode: 'light',
    };
  }
  if (trimmed === 'dark') {
    return {
      ...createDefaultThemePreference(),
      mode: 'dark',
    };
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const hasSplitPrimaryKeys =
          'lightPrimary' in parsed || 'darkPrimary' in parsed;
        const hasNewColorKeys =
          hasSplitPrimaryKeys ||
          'lightBackground' in parsed ||
          'darkBackground' in parsed;

        // Current format (with separate light/dark primaries) or previous shared-primary format
        if (hasNewColorKeys) {
          const mode: ThemeMode = isValidThemeMode(parsed['mode'])
            ? parsed['mode']
            : 'auto';
          const sharedPrimary = normalizeHexColor(parsed['primary']);
          const lightPrimary =
            normalizeHexColor(parsed['lightPrimary']) ??
            sharedPrimary ??
            DEFAULT_LIGHT_PRIMARY;
          const darkPrimary =
            normalizeHexColor(parsed['darkPrimary']) ??
            sharedPrimary ??
            DEFAULT_DARK_PRIMARY;
          const lightBackground = normalizeLightBackground(parsed['lightBackground']);
          const darkBackground = normalizeDarkBackground(parsed['darkBackground']);
          return {
            mode,
            lightPrimary,
            darkPrimary,
            lightBackground,
            darkBackground,
          };
        }

        const rawMode = parsed['mode'];
        const lightPreset =
          findAutoLightPreset(
            typeof parsed['autoLightPresetId'] === 'string'
              ? parsed['autoLightPresetId']
              : undefined,
          ) ?? findAutoLightPreset(DEFAULT_AUTO_LIGHT_PRESET_ID)!;
        const darkPreset =
          findAutoDarkPreset(
            typeof parsed['autoDarkPresetId'] === 'string'
              ? parsed['autoDarkPresetId']
              : undefined,
          ) ?? findAutoDarkPreset(DEFAULT_AUTO_DARK_PRESET_ID)!;

        // Legacy auto / system format
        if (rawMode === 'auto' || rawMode === 'system') {
          const rawOverride = parsed['autoOverrideScheme'];
          const mode: ThemeMode =
            rawOverride === 'light' || rawOverride === 'dark' ? rawOverride : 'auto';
          const sharedPrimary = normalizeHexColor(parsed['primary']);
          return {
            mode,
            lightPrimary: sharedPrimary ?? lightPreset.primary,
            darkPrimary: sharedPrimary ?? darkPreset.primary,
            lightBackground: normalizeLightBackground(lightPreset.background),
            darkBackground: normalizeDarkBackground(darkPreset.background),
          };
        }

        // Legacy custom format: { mode: 'custom', background, primary, autoLightPresetId?, autoDarkPresetId? }
        const legacyBg = normalizeHexColor(parsed['background']);
        const legacyPrimary = normalizeHexColor(parsed['primary']);
        if (legacyBg && legacyPrimary) {
          const bgIsDark = isDarkBackground(legacyBg);
          return {
            mode: bgIsDark ? 'dark' : 'light',
            lightPrimary: bgIsDark ? lightPreset.primary : legacyPrimary,
            darkPrimary: bgIsDark ? legacyPrimary : darkPreset.primary,
            lightBackground: normalizeLightBackground(bgIsDark ? lightPreset.background : legacyBg),
            darkBackground: normalizeDarkBackground(bgIsDark ? legacyBg : darkPreset.background),
          };
        }

        // Partial format with only mode / primary
        if (isValidThemeMode(rawMode) || legacyPrimary) {
          return {
            mode: isValidThemeMode(rawMode) ? rawMode : 'auto',
            lightPrimary: legacyPrimary ?? lightPreset.primary,
            darkPrimary: legacyPrimary ?? darkPreset.primary,
            lightBackground: normalizeLightBackground(lightPreset.background),
            darkBackground: normalizeDarkBackground(darkPreset.background),
          };
        }
      }
    } catch {
      // Ignore malformed stored theme and fall back to default.
    }
  }

  return createDefaultThemePreference();
}

export function serializeThemePreference(pref: ThemePreference): string | null {
  const mode: ThemeMode = isValidThemeMode(pref.mode) ? pref.mode : 'auto';
  const lightPrimary = normalizeHexColor(pref.lightPrimary) ?? DEFAULT_LIGHT_PRIMARY;
  const darkPrimary = normalizeHexColor(pref.darkPrimary) ?? DEFAULT_DARK_PRIMARY;
  const lightBackground = normalizeLightBackground(pref.lightBackground);
  const darkBackground = normalizeDarkBackground(pref.darkBackground);

  const isDefault =
    mode === 'auto' &&
    lightPrimary === DEFAULT_LIGHT_PRIMARY &&
    darkPrimary === DEFAULT_DARK_PRIMARY &&
    lightBackground === DEFAULT_LIGHT_BACKGROUND &&
    darkBackground === DEFAULT_DARK_BACKGROUND;

  if (isDefault) {
    return null;
  }

  return JSON.stringify({
    mode,
    lightPrimary,
    darkPrimary,
    lightBackground,
    darkBackground,
  });
}

function modeLabel(mode: ThemeMode): 'Light' | 'Dark' | 'Auto' {
  if (mode === 'light') return 'Light';
  if (mode === 'dark') return 'Dark';
  return 'Auto';
}

export function computeTheme(
  pref: ThemePreference,
  systemPrefersDark: boolean,
): ComputedTheme {
  const mode: ThemeMode = isValidThemeMode(pref.mode) ? pref.mode : 'auto';
  const resolvedMode = resolveThemeMode(mode, systemPrefersDark);
  const lightPrimary = normalizeHexColor(pref.lightPrimary) ?? DEFAULT_LIGHT_PRIMARY;
  const darkPrimary = normalizeHexColor(pref.darkPrimary) ?? DEFAULT_DARK_PRIMARY;
  const lightBackground = normalizeLightBackground(pref.lightBackground);
  const darkBackground = normalizeDarkBackground(pref.darkBackground);

  const background = resolvedMode === 'dark' ? darkBackground : lightBackground;
  const primary = resolvedMode === 'dark' ? darkPrimary : lightPrimary;

  // Theme mode always determines appearance rules; never override with background luminance.
  const isDark = resolvedMode === 'dark';
  const useBuiltinMaterialTokens =
    (background === DEFAULT_LIGHT_BACKGROUND && primary === DEFAULT_LIGHT_PRIMARY) ||
    (background === DEFAULT_DARK_BACKGROUND && primary === DEFAULT_DARK_PRIMARY);

  const lightPrimaryPresetId =
    LIGHT_PRIMARY_PRESETS.find((p) => p.color.toLowerCase() === lightPrimary)?.id ?? null;
  const darkPrimaryPresetId =
    DARK_PRIMARY_PRESETS.find((p) => p.color.toLowerCase() === darkPrimary)?.id ?? null;
  const primaryPresetId =
    resolvedMode === 'dark' ? darkPrimaryPresetId : lightPrimaryPresetId;
  const lightBackgroundPresetId =
    LIGHT_BACKGROUND_PRESETS.find((p) => p.color.toLowerCase() === lightBackground)?.id ?? null;
  const darkBackgroundPresetId =
    DARK_BACKGROUND_PRESETS.find((p) => p.color.toLowerCase() === darkBackground)?.id ?? null;
  const colorScheme: 'light' | 'dark' = isDark ? 'dark' : 'light';
  const label = modeLabel(mode);

  if (useBuiltinMaterialTokens) {
    return {
      mode,
      resolvedMode,
      isDark,
      colorScheme,
      label,
      primary,
      lightPrimary,
      darkPrimary,
      lightBackground,
      darkBackground,
      background,
      primaryPresetId,
      lightPrimaryPresetId,
      darkPrimaryPresetId,
      lightBackgroundPresetId,
      darkBackgroundPresetId,
      useBuiltinMaterialTokens: true,
      cssVars: {},
      monacoThemeName: isDark ? 'vs-dark' : 'vs',
      monacoBase: isDark ? 'vs-dark' : 'vs',
      monacoColors: {},
      metaThemeColor: isDark ? '#111318' : '#1769aa',
    };
  }

  const tintedBase = mixHex(background, primary, isDark ? 0.025 : 0.015);
  const surface = background;
  const surfaceDim = isDark
    ? mixHex(tintedBase, '#000000', 0.16)
    : mixHex(tintedBase, '#000000', 0.08);
  const surfaceBright = isDark
    ? mixHex(tintedBase, '#ffffff', 0.18)
    : mixHex(surface, '#ffffff', 0.65);
  const surfaceContainerLowest = isDark
    ? mixHex(surface, '#000000', 0.24)
    : mixHex(surface, '#ffffff', 0.78);
  const surfaceContainerLow = isDark
    ? mixHex(tintedBase, '#ffffff', 0.03)
    : mixHex(tintedBase, '#000000', 0.022);
  const surfaceContainer = isDark
    ? mixHex(tintedBase, '#ffffff', 0.065)
    : mixHex(tintedBase, '#000000', 0.045);
  const surfaceContainerHigh = isDark
    ? mixHex(tintedBase, '#ffffff', 0.105)
    : mixHex(tintedBase, '#000000', 0.075);
  const surfaceContainerHighest = isDark
    ? mixHex(tintedBase, '#ffffff', 0.155)
    : mixHex(tintedBase, '#000000', 0.11);

  const onSurface = ensureContrast(
    isDark ? mixHex('#f8fafc', surface, 0.06) : mixHex('#0f172a', surface, 0.06),
    surfaceContainer,
    7.0,
  );
  const onSurfaceVariant = ensureContrast(
    isDark ? mixHex('#cbd5e1', surface, 0.20) : mixHex('#475569', surface, 0.15),
    surfaceContainerHigh,
    4.6,
  );
  const outline = ensureContrast(
    isDark ? mixHex('#94a3b8', surface, 0.22) : mixHex('#64748b', surface, 0.18),
    surfaceContainer,
    3.0,
  );
  const outlineVariant = isDark
    ? mixHex(tintedBase, '#ffffff', 0.22)
    : mixHex(tintedBase, '#000000', 0.19);

  const inverseSurface = isDark
    ? mixHex('#f1f5f9', surface, 0.08)
    : mixHex('#1e293b', surface, 0.08);
  const inverseOnSurface = pickContrastingText(inverseSurface, '#f8fafc', '#0f172a');

  const primaryToken = ensureContrast(primary, surfaceContainer, 4.5);
  const onPrimary = pickContrastingText(primaryToken, '#ffffff', '#0f172a');
  const primaryContainer = mixHex(surface, primary, isDark ? 0.24 : 0.16);
  const onPrimaryContainer = ensureContrast(primary, primaryContainer, 4.5);
  const inversePrimary = ensureContrast(primary, inverseSurface, 4.5);

  const secondaryRaw = mixHex(primary, isDark ? '#cbd5e1' : '#475569', 0.35);
  const secondaryToken = ensureContrast(secondaryRaw, surfaceContainer, 4.5);
  const onSecondary = pickContrastingText(secondaryToken, '#ffffff', '#0f172a');
  const secondaryContainer = mixHex(surface, secondaryRaw, isDark ? 0.22 : 0.14);
  const onSecondaryContainer = ensureContrast(secondaryRaw, secondaryContainer, 4.5);

  const tertiaryRaw = shiftHue(primary, isDark ? 35 : -35);
  const tertiaryToken = ensureContrast(tertiaryRaw, surfaceContainer, 4.5);
  const onTertiary = pickContrastingText(tertiaryToken, '#ffffff', '#0f172a');
  const tertiaryContainer = mixHex(surface, tertiaryRaw, isDark ? 0.22 : 0.14);
  const onTertiaryContainer = ensureContrast(tertiaryRaw, tertiaryContainer, 4.5);

  const errorToken = ensureContrast(isDark ? '#f87171' : '#dc2626', surfaceContainer, 4.5);
  const onError = pickContrastingText(errorToken, '#ffffff', '#450a0a');
  const errorContainer = mixHex(surface, errorToken, isDark ? 0.22 : 0.14);
  const onErrorContainer = ensureContrast(errorToken, errorContainer, 4.5);

  const cssVars: Record<string, string> = {
    '--mat-sys-surface': surface,
    '--mat-sys-surface-dim': surfaceDim,
    '--mat-sys-surface-bright': surfaceBright,
    '--mat-sys-surface-container-lowest': surfaceContainerLowest,
    '--mat-sys-surface-container-low': surfaceContainerLow,
    '--mat-sys-surface-container': surfaceContainer,
    '--mat-sys-surface-container-high': surfaceContainerHigh,
    '--mat-sys-surface-container-highest': surfaceContainerHighest,
    '--mat-sys-surface-tint': primaryToken,
    '--mat-sys-background': surface,
    '--mat-sys-on-background': onSurface,
    '--mat-sys-on-surface': onSurface,
    '--mat-sys-on-surface-variant': onSurfaceVariant,
    '--mat-sys-outline': outline,
    '--mat-sys-outline-variant': outlineVariant,
    '--mat-sys-inverse-surface': inverseSurface,
    '--mat-sys-inverse-on-surface': inverseOnSurface,
    '--mat-sys-primary': primaryToken,
    '--mat-sys-on-primary': onPrimary,
    '--mat-sys-primary-container': primaryContainer,
    '--mat-sys-on-primary-container': onPrimaryContainer,
    '--mat-sys-inverse-primary': inversePrimary,
    '--mat-sys-secondary': secondaryToken,
    '--mat-sys-on-secondary': onSecondary,
    '--mat-sys-secondary-container': secondaryContainer,
    '--mat-sys-on-secondary-container': onSecondaryContainer,
    '--mat-sys-tertiary': tertiaryToken,
    '--mat-sys-on-tertiary': onTertiary,
    '--mat-sys-tertiary-container': tertiaryContainer,
    '--mat-sys-on-tertiary-container': onTertiaryContainer,
    '--mat-sys-error': errorToken,
    '--mat-sys-on-error': onError,
    '--mat-sys-error-container': errorContainer,
    '--mat-sys-on-error-container': onErrorContainer,
    '--mat-sys-shadow': '#000000',
    '--mat-sys-scrim': '#000000',
  };

  const editorBg = isDark ? surfaceContainerLow : surfaceContainerLowest;
  const monacoColors: Record<string, string> = {
    'editor.background': editorBg,
    'editor.foreground': onSurface,
    'editorLineNumber.foreground': onSurfaceVariant,
    'editorLineNumber.activeForeground': primaryToken,
    'editorCursor.foreground': primaryToken,
    'editor.selectionBackground': `${primaryToken}38`,
    'editor.inactiveSelectionBackground': `${primaryToken}20`,
    'editor.lineHighlightBackground': isDark ? `${surfaceContainerHigh}90` : `${surfaceContainer}90`,
    'editorGutter.background': editorBg,
    'editorWidget.background': surfaceContainer,
    'editorWidget.border': outlineVariant,
  };

  return {
    mode,
    resolvedMode,
    isDark,
    colorScheme,
    label,
    primary,
    lightPrimary,
    darkPrimary,
    lightBackground,
    darkBackground,
    background,
    primaryPresetId,
    lightPrimaryPresetId,
    darkPrimaryPresetId,
    lightBackgroundPresetId,
    darkBackgroundPresetId,
    useBuiltinMaterialTokens: false,
    cssVars,
    monacoThemeName: `workbench-custom-${colorScheme}`,
    monacoBase: isDark ? 'vs-dark' : 'vs',
    monacoColors,
    metaThemeColor: isDark ? surfaceContainer : primaryToken,
  };
}

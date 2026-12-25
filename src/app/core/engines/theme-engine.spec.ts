import { describe, expect, it } from 'vitest';
import {
  DARK_BACKGROUND_PRESETS,
  DARK_PRIMARY_PRESETS,
  DEFAULT_DARK_BACKGROUND,
  DEFAULT_DARK_PRIMARY,
  DEFAULT_LIGHT_BACKGROUND,
  DEFAULT_LIGHT_PRIMARY,
  LIGHT_BACKGROUND_PRESETS,
  LIGHT_PRIMARY_PRESETS,
  SYSTEM_CSS_VAR_KEYS,
  computeTheme,
  contrastRatio,
  ensureContrast,
  isDarkBackground,
  normalizeHexColor,
  parseThemePreference,
  resolveThemeMode,
  serializeThemePreference,
} from './theme-engine';

describe('theme-engine', () => {
  it('normalizes valid hex colors and rejects invalid ones', () => {
    expect(normalizeHexColor('#abc')).toBe('#aabbcc');
    expect(normalizeHexColor(' #FF6C37 ')).toBe('#ff6c37');
    expect(normalizeHexColor('red')).toBeNull();
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('url(javascript:alert(1))')).toBeNull();
  });

  it('auto-detects light vs dark backgrounds accurately', () => {
    expect(isDarkBackground('#ffffff')).toBe(false);
    expect(isDarkBackground('#fdf6e3')).toBe(false);
    expect(isDarkBackground('#282a36')).toBe(true);
    expect(isDarkBackground('#1a1b26')).toBe(true);
    expect(isDarkBackground('#000000')).toBe(true);
  });

  it('resolves theme mode based on preference and system scheme', () => {
    expect(resolveThemeMode('light', true)).toBe('light');
    expect(resolveThemeMode('light', false)).toBe('light');
    expect(resolveThemeMode('dark', true)).toBe('dark');
    expect(resolveThemeMode('dark', false)).toBe('dark');
    expect(resolveThemeMode('auto', true)).toBe('dark');
    expect(resolveThemeMode('auto', false)).toBe('light');
  });

  it('defaults new installations to auto mode with original built-in light and dark tokens', () => {
    const pref = parseThemePreference(null, false);
    expect(pref).toEqual({
      mode: 'auto',
      lightPrimary: DEFAULT_LIGHT_PRIMARY,
      darkPrimary: DEFAULT_DARK_PRIMARY,
      lightBackground: DEFAULT_LIGHT_BACKGROUND,
      darkBackground: DEFAULT_DARK_BACKGROUND,
    });
    expect(serializeThemePreference(pref)).toBeNull();

    const light = computeTheme(pref, false);
    expect(light.useBuiltinMaterialTokens).toBe(true);
    expect(light.primary).toBe(DEFAULT_LIGHT_PRIMARY);
    expect(light.background).toBe(DEFAULT_LIGHT_BACKGROUND);

    const dark = computeTheme(pref, true);
    expect(dark.useBuiltinMaterialTokens).toBe(true);
    expect(dark.primary).toBe(DEFAULT_DARK_PRIMARY);
    expect(dark.background).toBe(DEFAULT_DARK_BACKGROUND);
  });

  it('falls back to safe defaults for invalid or incomplete stored preferences', () => {
    const invalidJson = parseThemePreference('{broken json', true);
    expect(invalidJson).toEqual({
      mode: 'auto',
      lightPrimary: DEFAULT_LIGHT_PRIMARY,
      darkPrimary: DEFAULT_DARK_PRIMARY,
      lightBackground: DEFAULT_LIGHT_BACKGROUND,
      darkBackground: DEFAULT_DARK_BACKGROUND,
    });

    const partialInvalid = parseThemePreference(
      JSON.stringify({
        mode: 'invalid',
        lightPrimary: 'not-a-color',
        darkPrimary: '#bd93f9',
        lightBackground: '#fdf6e3',
        darkBackground: 'bad',
      }),
      false,
    );
    expect(partialInvalid).toEqual({
      mode: 'auto',
      lightPrimary: DEFAULT_LIGHT_PRIMARY,
      darkPrimary: '#bd93f9',
      lightBackground: '#fdf6e3',
      darkBackground: DEFAULT_DARK_BACKGROUND,
    });
  });

  it('migrates legacy light/dark strings, shared-primary JSON, and auto/custom JSON preferences', () => {
    const lightPref = parseThemePreference('light', true);
    expect(lightPref).toEqual({
      mode: 'light',
      lightPrimary: DEFAULT_LIGHT_PRIMARY,
      darkPrimary: DEFAULT_DARK_PRIMARY,
      lightBackground: DEFAULT_LIGHT_BACKGROUND,
      darkBackground: DEFAULT_DARK_BACKGROUND,
    });

    const darkPref = parseThemePreference('dark', false);
    expect(darkPref.mode).toBe('dark');
    expect(darkPref.darkPrimary).toBe(DEFAULT_DARK_PRIMARY);

    // Previous shared-primary format
    const sharedPrimary = parseThemePreference(
      JSON.stringify({
        mode: 'auto',
        primary: '#14b8a6',
        lightBackground: '#fdf6e3',
        darkBackground: '#16243a',
      }),
      false,
    );
    expect(sharedPrimary).toEqual({
      mode: 'auto',
      lightPrimary: '#14b8a6',
      darkPrimary: '#14b8a6',
      lightBackground: '#fdf6e3',
      darkBackground: '#16243a',
    });

    const legacyAuto = parseThemePreference(
      JSON.stringify({
        mode: 'auto',
        autoLightPresetId: 'parchment',
        autoDarkPresetId: 'midnight',
        autoOverrideScheme: null,
      }),
      true,
    );
    expect(legacyAuto).toEqual({
      mode: 'auto',
      lightPrimary: '#268bd2',
      darkPrimary: '#7aa2f7',
      lightBackground: '#fdf6e3',
      darkBackground: '#16243a',
    });

    const legacyCustomDark = parseThemePreference(
      JSON.stringify({
        mode: 'custom',
        autoLightPresetId: 'mist',
        autoDarkPresetId: 'obsidian',
        background: '#1e293b',
        primary: '#38bdf8',
        isDark: true,
      }),
      false,
    );
    expect(legacyCustomDark).toEqual({
      mode: 'dark',
      lightPrimary: '#14b8a6',
      darkPrimary: '#38bdf8',
      lightBackground: '#eef2f6',
      darkBackground: DEFAULT_DARK_BACKGROUND,
    });
  });

  it('migrates unsupported custom background colors safely to curated defaults', () => {
    const parsed = parseThemePreference(
      JSON.stringify({
        mode: 'auto',
        lightPrimary: '#0369a1',
        darkPrimary: '#7aa2f7',
        lightBackground: '#f0f0f0',
        darkBackground: '#123456',
      }),
      false,
    );
    expect(parsed).toEqual({
      mode: 'auto',
      lightPrimary: '#0369a1',
      darkPrimary: '#7aa2f7',
      lightBackground: DEFAULT_LIGHT_BACKGROUND,
      darkBackground: DEFAULT_DARK_BACKGROUND,
    });
  });

  it('never lets background luminance silently override an explicit light or dark mode', () => {
    const forcedLight = computeTheme(
      {
        mode: 'light',
        lightPrimary: DEFAULT_LIGHT_PRIMARY,
        darkPrimary: DEFAULT_DARK_PRIMARY,
        lightBackground: DEFAULT_DARK_BACKGROUND,
        darkBackground: DEFAULT_DARK_BACKGROUND,
      },
      true,
    );
    expect(forcedLight.resolvedMode).toBe('light');
    expect(forcedLight.isDark).toBe(false);
    expect(forcedLight.background).toBe(DEFAULT_LIGHT_BACKGROUND);

    const forcedDark = computeTheme(
      {
        mode: 'dark',
        lightPrimary: DEFAULT_LIGHT_PRIMARY,
        darkPrimary: DEFAULT_DARK_PRIMARY,
        lightBackground: DEFAULT_LIGHT_BACKGROUND,
        darkBackground: DEFAULT_LIGHT_BACKGROUND,
      },
      false,
    );
    expect(forcedDark.resolvedMode).toBe('dark');
    expect(forcedDark.isDark).toBe(true);
    expect(forcedDark.background).toBe(DEFAULT_DARK_BACKGROUND);
  });

  it('round-trips separate light and dark primaries and backgrounds cleanly', () => {
    const raw = serializeThemePreference({
      mode: 'auto',
      lightPrimary: '#ff6c37',
      darkPrimary: '#bd93f9',
      lightBackground: '#fdf6e3',
      darkBackground: '#16243a',
    });
    expect(raw).toBeTruthy();
    const parsed = parseThemePreference(raw, true);
    expect(parsed).toEqual({
      mode: 'auto',
      lightPrimary: '#ff6c37',
      darkPrimary: '#bd93f9',
      lightBackground: '#fdf6e3',
      darkBackground: '#16243a',
    });
    expect(computeTheme(parsed, false).primary).toBe('#ff6c37');
    expect(computeTheme(parsed, false).background).toBe('#fdf6e3');
    expect(computeTheme(parsed, true).primary).toBe('#bd93f9');
    expect(computeTheme(parsed, true).background).toBe('#16243a');
  });

  it('enforces readable contrast even for extreme foreground/background combinations', () => {
    const onLight = ensureContrast('#ffff00', '#ffffff', 4.5);
    expect(contrastRatio(onLight, '#ffffff')).toBeGreaterThanOrEqual(4.5);

    const onDark = ensureContrast('#1e1b4b', '#111318', 4.5);
    expect(contrastRatio(onDark, '#111318')).toBeGreaterThanOrEqual(4.5);
  });

  it('provides 8 high-contrast primary presets and 6 background presets for light and dark separately', () => {
    expect(LIGHT_PRIMARY_PRESETS).toHaveLength(8);
    expect(DARK_PRIMARY_PRESETS).toHaveLength(8);
    expect(LIGHT_BACKGROUND_PRESETS).toHaveLength(6);
    expect(DARK_BACKGROUND_PRESETS).toHaveLength(6);

    for (const bg of LIGHT_BACKGROUND_PRESETS) {
      for (const pri of LIGHT_PRIMARY_PRESETS) {
        expect(contrastRatio(pri.color, bg.color)).toBeGreaterThanOrEqual(4.5);
        const computed = computeTheme(
          {
            mode: 'light',
            lightPrimary: pri.color,
            darkPrimary: DEFAULT_DARK_PRIMARY,
            lightBackground: bg.color,
            darkBackground: DEFAULT_DARK_BACKGROUND,
          },
          false,
        );
        expect(computed.isDark).toBe(false);
        expect(computed.label).toBe('Light');
        if (!computed.useBuiltinMaterialTokens) {
          for (const key of SYSTEM_CSS_VAR_KEYS) {
            expect(computed.cssVars[key]).toBeTruthy();
          }
          expect(
            contrastRatio(
              computed.cssVars['--mat-sys-on-surface'],
              computed.cssVars['--mat-sys-surface-container'],
            ),
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            contrastRatio(
              computed.cssVars['--mat-sys-on-primary'],
              computed.cssVars['--mat-sys-primary'],
            ),
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }

    for (const bg of DARK_BACKGROUND_PRESETS) {
      for (const pri of DARK_PRIMARY_PRESETS) {
        expect(contrastRatio(pri.color, bg.color)).toBeGreaterThanOrEqual(4.5);
        const computed = computeTheme(
          {
            mode: 'dark',
            lightPrimary: DEFAULT_LIGHT_PRIMARY,
            darkPrimary: pri.color,
            lightBackground: DEFAULT_LIGHT_BACKGROUND,
            darkBackground: bg.color,
          },
          false,
        );
        expect(computed.isDark).toBe(true);
        expect(computed.label).toBe('Dark');
        if (!computed.useBuiltinMaterialTokens) {
          for (const key of SYSTEM_CSS_VAR_KEYS) {
            expect(computed.cssVars[key]).toBeTruthy();
          }
          expect(
            contrastRatio(
              computed.cssVars['--mat-sys-on-surface'],
              computed.cssVars['--mat-sys-surface-container'],
            ),
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            contrastRatio(
              computed.cssVars['--mat-sys-on-primary'],
              computed.cssVars['--mat-sys-primary'],
            ),
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

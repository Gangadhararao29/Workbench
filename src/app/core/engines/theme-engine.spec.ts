import { describe, expect, it } from 'vitest';
import {
  AUTO_DARK_PRESETS,
  AUTO_LIGHT_PRESETS,
  BACKGROUND_PRESETS,
  PRIMARY_PRESETS,
  SYSTEM_CSS_VAR_KEYS,
  computeTheme,
  contrastRatio,
  ensureContrast,
  isDarkBackground,
  normalizeHexColor,
  parseThemePreference,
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

  it('enforces readable contrast even for extreme foreground/background combinations', () => {
    const onLight = ensureContrast('#ffff00', '#ffffff', 4.5);
    expect(contrastRatio(onLight, '#ffffff')).toBeGreaterThanOrEqual(4.5);

    const onDark = ensureContrast('#1e1b4b', '#111318', 4.5);
    expect(contrastRatio(onDark, '#111318')).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps backward compatibility with legacy light/dark localStorage values', () => {
    const lightPref = parseThemePreference('light', true);
    expect(lightPref.mode).toBe('auto');
    expect(lightPref.autoOverrideScheme).toBe('light');
    expect(serializeThemePreference(lightPref)).toBe('light');

    const darkPref = parseThemePreference('dark', false);
    expect(darkPref.mode).toBe('auto');
    expect(darkPref.autoOverrideScheme).toBe('dark');
    expect(serializeThemePreference(darkPref)).toBe('dark');

    const systemPref = parseThemePreference(null, true);
    expect(systemPref.mode).toBe('auto');
    expect(systemPref.autoOverrideScheme).toBeNull();
    expect(serializeThemePreference(systemPref)).toBeNull();
  });

  it('persists auto light/dark preset pairs and custom palettes safely', () => {
    const autoRaw = serializeThemePreference({
      mode: 'auto',
      autoLightPresetId: 'parchment',
      autoDarkPresetId: 'midnight',
      autoOverrideScheme: null,
      background: '#fdf6e3',
      primary: '#268bd2',
    });
    expect(autoRaw).toBeTruthy();
    const autoParsed = parseThemePreference(autoRaw, true);
    expect(autoParsed.mode).toBe('auto');
    expect(autoParsed.autoLightPresetId).toBe('parchment');
    expect(autoParsed.autoDarkPresetId).toBe('midnight');
    expect(computeTheme(autoParsed, true).background).toBe('#1a1b26');
    expect(computeTheme(autoParsed, false).background).toBe('#fdf6e3');

    const customRaw = serializeThemePreference({
      mode: 'custom',
      autoLightPresetId: 'daylight',
      autoDarkPresetId: 'obsidian',
      background: '#1e293b',
      primary: '#38bdf8',
    });
    const customParsed = parseThemePreference(customRaw, false);
    expect(customParsed.mode).toBe('custom');
    expect(customParsed.background).toBe('#1e293b');
    expect(customParsed.primary).toBe('#38bdf8');
  });

  it('computes Auto and Custom themes with accessible contrast across all presets', () => {
    const defaultLight = computeTheme(parseThemePreference('light', false), false);
    expect(defaultLight.label).toBe('Auto');
    expect(defaultLight.useBuiltinMaterialTokens).toBe(true);
    expect(defaultLight.isDark).toBe(false);
    expect(defaultLight.monacoThemeName).toBe('vs');

    const defaultDark = computeTheme(parseThemePreference('dark', false), false);
    expect(defaultDark.label).toBe('Auto');
    expect(defaultDark.useBuiltinMaterialTokens).toBe(true);
    expect(defaultDark.isDark).toBe(true);
    expect(defaultDark.monacoThemeName).toBe('vs-dark');

    for (const light of AUTO_LIGHT_PRESETS) {
      const computed = computeTheme(
        {
          mode: 'auto',
          autoLightPresetId: light.id,
          autoDarkPresetId: 'obsidian',
          autoOverrideScheme: 'light',
          background: light.background,
          primary: light.primary,
        },
        true,
      );
      expect(computed.isDark).toBe(false);
      expect(computed.label).toBe('Auto');
    }

    for (const dark of AUTO_DARK_PRESETS) {
      const computed = computeTheme(
        {
          mode: 'auto',
          autoLightPresetId: 'daylight',
          autoDarkPresetId: dark.id,
          autoOverrideScheme: 'dark',
          background: dark.background,
          primary: dark.primary,
        },
        false,
      );
      expect(computed.isDark).toBe(true);
      expect(computed.label).toBe('Auto');
    }

    for (const bg of BACKGROUND_PRESETS) {
      for (const pri of PRIMARY_PRESETS) {
        const computed = computeTheme(
          {
            mode: 'custom',
            autoLightPresetId: 'daylight',
            autoDarkPresetId: 'obsidian',
            background: bg.color,
            primary: pri.color,
          },
          false,
        );
        expect(computed.label).toBe('Custom');
        expect(computed.isDark).toBe(bg.isDark);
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

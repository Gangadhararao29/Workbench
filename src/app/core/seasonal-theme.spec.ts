import { describe, expect, it } from 'vitest';
import {
  SEASONAL_THEME_SCHEDULE,
  SEASONAL_THEMES,
  getActiveSeasonalTheme,
  resolveSeasonalThemeId,
} from './seasonal-theme';

describe('seasonal-theme configuration', () => {
  it('contains the configurable annual schedule', () => {
    expect(SEASONAL_THEME_SCHEDULE).toEqual([
      { id: 'christmas', start: { month: 12, day: 19 }, end: { month: 12, day: 29 } },
      { id: 'new-year', start: { month: 12, day: 30 }, end: { month: 1, day: 9 } },
      { id: 'sankranti', start: { month: 1, day: 10 }, end: { month: 1, day: 16 } },
    ]);
  });

  it('resolves every Christmas start and end date inclusively', () => {
    expect(resolveSeasonalThemeId(new Date(2026, 11, 19))).toBe('christmas');
    expect(resolveSeasonalThemeId(new Date(2026, 11, 29))).toBe('christmas');
    expect(resolveSeasonalThemeId(new Date(2026, 11, 18))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2026, 11, 30))).toBe('new-year');
  });

  it('resolves every New Year start and end date across the year boundary', () => {
    expect(resolveSeasonalThemeId(new Date(2026, 11, 30))).toBe('new-year');
    expect(resolveSeasonalThemeId(new Date(2027, 0, 1))).toBe('new-year');
    expect(resolveSeasonalThemeId(new Date(2027, 0, 9))).toBe('new-year');
    expect(resolveSeasonalThemeId(new Date(2026, 11, 29))).toBe('christmas');
    expect(resolveSeasonalThemeId(new Date(2027, 0, 10))).toBe('sankranti');
  });

  it('resolves every Sankranti start and end date inclusively', () => {
    expect(resolveSeasonalThemeId(new Date(2027, 0, 10))).toBe('sankranti');
    expect(resolveSeasonalThemeId(new Date(2027, 0, 16))).toBe('sankranti');
    expect(resolveSeasonalThemeId(new Date(2027, 0, 9))).toBe('new-year');
    expect(resolveSeasonalThemeId(new Date(2027, 0, 17))).toBe('none');
  });

  it('resolves dates outside seasonal ranges to none', () => {
    expect(resolveSeasonalThemeId(new Date(2026, 0, 9))).toBe('new-year');
    expect(resolveSeasonalThemeId(new Date(2026, 1, 1))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2026, 11, 14))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2027, 0, 17))).toBe('none');
  });

  it('preserves the Sankranti seasonal theme configuration for future activation', () => {
    const sankranti = getActiveSeasonalTheme('sankranti');
    expect(sankranti).toBe(SEASONAL_THEMES.sankranti);
    expect(sankranti.id).toBe('sankranti');
    expect(sankranti.badge).toBe('Sankranti');
    expect(sankranti.toggleLabel).toContain('Sankranti');
  });

  it('preserves the Christmas seasonal theme configuration for future activation', () => {
    const christmas = getActiveSeasonalTheme('christmas');
    expect(christmas).toBe(SEASONAL_THEMES.christmas);
    expect(christmas.id).toBe('christmas');
    expect(christmas.badge).toBe('Christmas');
    expect(christmas.toggleLabel).toContain('Christmas');
  });
});

import { describe, expect, it } from 'vitest';
import {
  SEASONAL_THEME_SCHEDULE,
  SEASONAL_THEMES,
  getActiveSeasonalTheme,
  getNewYearCelebrationYear,
  isSeasonalThemePreference,
  resolveSeasonalTheme,
  resolveSeasonalThemeId,
} from './seasonal-theme';

describe('seasonal-theme configuration', () => {
  it('contains the configurable annual schedule with 2027 lunar festival dates', () => {
    expect(SEASONAL_THEME_SCHEDULE).toEqual([
      { id: 'christmas', start: { month: 12, day: 19 }, end: { month: 12, day: 29 } },
      { id: 'new-year', start: { month: 12, day: 30 }, end: { month: 1, day: 9 } },
      { id: 'sankranti', start: { month: 1, day: 10 }, end: { month: 1, day: 16 } },
      { id: 'holi', start: { month: 3, day: 20 }, end: { month: 3, day: 24 } },
      { id: 'ugadi', start: { month: 4, day: 5 }, end: { month: 4, day: 9 } },
      { id: 'ganesh-chaturthi', start: { month: 9, day: 3 }, end: { month: 9, day: 14 } },
      { id: 'navratri', start: { month: 9, day: 30 }, end: { month: 10, day: 9 } },
      { id: 'diwali', start: { month: 10, day: 26 }, end: { month: 11, day: 1 } },
    ]);
  });

  it('resolves every 2027 lunar festival start and end date inclusively', () => {
    expect(resolveSeasonalThemeId(new Date(2027, 2, 19))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2027, 2, 22))).toBe('holi');
    expect(resolveSeasonalThemeId(new Date(2027, 2, 24))).toBe('holi');
    expect(resolveSeasonalThemeId(new Date(2027, 2, 25))).toBe('none');

    expect(resolveSeasonalThemeId(new Date(2027, 3, 4))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2027, 3, 7))).toBe('ugadi');
    expect(resolveSeasonalThemeId(new Date(2027, 3, 9))).toBe('ugadi');
    expect(resolveSeasonalThemeId(new Date(2027, 3, 10))).toBe('none');

    expect(resolveSeasonalThemeId(new Date(2027, 8, 2))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2027, 8, 4))).toBe('ganesh-chaturthi');
    expect(resolveSeasonalThemeId(new Date(2027, 8, 14))).toBe('ganesh-chaturthi');
    expect(resolveSeasonalThemeId(new Date(2027, 8, 15))).toBe('none');

    expect(resolveSeasonalThemeId(new Date(2027, 8, 29))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2027, 8, 30))).toBe('navratri');
    expect(resolveSeasonalThemeId(new Date(2027, 9, 9))).toBe('navratri');
    expect(resolveSeasonalThemeId(new Date(2027, 9, 10))).toBe('none');

    expect(resolveSeasonalThemeId(new Date(2027, 9, 25))).toBe('none');
    expect(resolveSeasonalThemeId(new Date(2027, 9, 29))).toBe('diwali');
    expect(resolveSeasonalThemeId(new Date(2027, 10, 1))).toBe('diwali');
    expect(resolveSeasonalThemeId(new Date(2027, 10, 2))).toBe('none');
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

  it('derives the New Year celebration year dynamically across annual transitions', () => {
    expect(getNewYearCelebrationYear(new Date(2026, 11, 30))).toBe(2027);
    expect(getNewYearCelebrationYear(new Date(2026, 11, 31))).toBe(2027);
    expect(getNewYearCelebrationYear(new Date(2027, 0, 1))).toBe(2027);
    expect(getNewYearCelebrationYear(new Date(2027, 0, 9))).toBe(2027);
    expect(getNewYearCelebrationYear(new Date(2027, 11, 30))).toBe(2028);
    expect(getNewYearCelebrationYear(new Date(2028, 0, 5))).toBe(2028);

    const ny2027 = resolveSeasonalTheme('automatic', new Date(2026, 11, 30));
    expect(ny2027.badge).toBe('New Year');
    expect(ny2027.toggleLabel).toBe('Enable New Year theme');
    expect(ny2027.intensityLabel).toBe('New Year effect density');
    expect(ny2027.description).not.toMatch(/202\d/);
    expect(ny2027.toggleLabel).not.toMatch(/202\d/);

    const ny2028 = resolveSeasonalTheme('automatic', new Date(2028, 0, 2));
    expect(ny2028.badge).toBe('New Year');
    expect(ny2028.toggleLabel).toBe('Enable New Year theme');
  });

  it('registers all five additional festival themes as valid preferences', () => {
    for (const [id, badge] of [
      ['ugadi', 'Ugadi'],
      ['holi', 'Holi'],
      ['ganesh-chaturthi', 'Ganesh Chaturthi'],
      ['navratri', 'Navratri'],
      ['diwali', 'Diwali'],
    ] as const) {
      expect(isSeasonalThemePreference(id)).toBe(true);
      const theme = getActiveSeasonalTheme(id);
      expect(theme.id).toBe(id);
      expect(theme.badge).toBe(badge);
      expect(theme.toggleLabel).toContain(badge);
    }
  });
});

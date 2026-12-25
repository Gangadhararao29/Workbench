import { describe, expect, it } from 'vitest';
import {
  ACTIVE_SEASONAL_THEME_ID,
  SEASONAL_THEMES,
  getActiveSeasonalTheme,
} from './seasonal-theme';

describe('seasonal-theme configuration', () => {
  it('activates the New Year 2027 theme by default', () => {
    expect(ACTIVE_SEASONAL_THEME_ID).toBe('new-year');
    const active = getActiveSeasonalTheme();
    expect(active.id).toBe('new-year');
    expect(active.badge).toBe('New Year 2027');
    expect(active.toggleLabel).toContain('New Year');
    expect(active.intensityLabel).toContain('New Year');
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

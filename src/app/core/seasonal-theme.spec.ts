import { describe, expect, it } from 'vitest';
import {
  ACTIVE_SEASONAL_THEME_ID,
  SEASONAL_THEMES,
  getActiveSeasonalTheme,
} from './seasonal-theme';

describe('seasonal-theme configuration', () => {
  it('activates the Sankranti theme by default', () => {
    expect(ACTIVE_SEASONAL_THEME_ID).toBe('sankranti');
    const active = getActiveSeasonalTheme();
    expect(active.id).toBe('sankranti');
    expect(active.badge).toBe('Sankranti');
    expect(active.toggleLabel).toContain('Sankranti');
    expect(active.intensityLabel).toContain('Sankranti');
  });

  it('preserves the Christmas seasonal theme configuration for future activation', () => {
    const christmas = getActiveSeasonalTheme('christmas');
    expect(christmas).toBe(SEASONAL_THEMES.christmas);
    expect(christmas.id).toBe('christmas');
    expect(christmas.badge).toBe('Christmas');
    expect(christmas.toggleLabel).toContain('Christmas');
  });
});

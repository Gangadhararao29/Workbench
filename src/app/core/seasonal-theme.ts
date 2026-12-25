/**
 * Central configuration for seasonal UI themes (particles and toolbar scene).
 *
 * To add a new festival later (for example, Sankranti / Pongal / Bhogi):
 * 1. Add its ID to `SeasonalThemeId` (e.g. `'christmas' | 'sankranti'`).
 * 2. Add an entry to `SEASONAL_THEMES`.
 * 3. Add matching `@case` branches in `SeasonalEffect` and `SeasonalToolbarScene`.
 * 4. Switch `ACTIVE_SEASONAL_THEME_ID` to the new ID.
 */
export type SeasonalThemeId = 'christmas';

export interface SeasonalThemeConfig {
  id: SeasonalThemeId;
  /** Heading shown in the Home Options panel. */
  label: string;
  /** Short badge pill shown next to the heading. */
  badge: string;
  /** Short description shown below the heading. */
  description: string;
  /** Accessible label for the enable/disable toggle. */
  toggleLabel: string;
  /** Accessible label for the intensity segmented switch. */
  intensityLabel: string;
  /** Reset confirmation detail message. */
  resetDetail: string;
}

export const ACTIVE_SEASONAL_THEME_ID: SeasonalThemeId = 'christmas';

export const SEASONAL_THEMES: Record<SeasonalThemeId, SeasonalThemeConfig> = {
  christmas: {
    id: 'christmas',
    label: 'Seasonal theming',
    badge: 'Christmas',
    description: 'Snowfall, reindeer, a sleigh and festive trees.',
    toggleLabel: 'Enable Christmas theme',
    intensityLabel: 'Christmas effect density',
    resetDetail: 'Seasonal theme reverts to enabled at normal intensity',
  },
};

export function getActiveSeasonalTheme(
  id: SeasonalThemeId = ACTIVE_SEASONAL_THEME_ID,
): SeasonalThemeConfig {
  return SEASONAL_THEMES[id];
}

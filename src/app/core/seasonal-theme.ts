/**
 * Central configuration for seasonal UI themes (particles, brand accent, and toolbar scene).
 *
 * To add a new festival later:
 * 1. Add its ID to `SeasonalThemeId`.
 * 2. Add an entry to `SEASONAL_THEMES`.
 * 3. Add matching `@case` branches in `SeasonalEffect`, `SeasonalToolbarScene`,
 *    and `SeasonalBrandAccent`.
 * 4. Switch `ACTIVE_SEASONAL_THEME_ID` to the new ID.
 */
export type SeasonalThemeId = 'christmas' | 'sankranti' | 'new-year';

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

export const ACTIVE_SEASONAL_THEME_ID: SeasonalThemeId = 'new-year';

export const SEASONAL_THEMES: Record<SeasonalThemeId, SeasonalThemeConfig> = {
  'new-year': {
    id: 'new-year',
    label: 'Seasonal theming',
    badge: 'New Year 2027',
    description: 'Midnight fireworks, glowing stars, gentle confetti and a 2027 skyline.',
    toggleLabel: 'Enable New Year 2027 theme',
    intensityLabel: 'New Year 2027 effect density',
    resetDetail: 'Seasonal theme reverts to enabled at normal intensity',
  },
  sankranti: {
    id: 'sankranti',
    label: 'Seasonal theming',
    badge: 'Sankranti',
    description: 'Flying kites, paddy fields, Gangireddu, muggu and a Bhogi bonfire.',
    toggleLabel: 'Enable Sankranti theme',
    intensityLabel: 'Sankranti effect density',
    resetDetail: 'Seasonal theme reverts to enabled at normal intensity',
  },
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

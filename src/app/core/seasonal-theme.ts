/**
 * Central configuration for seasonal UI themes (particles, brand accent, and toolbar scene).
 *
 * To add a new festival later:
 * 1. Add its ID to `SeasonalThemeId`.
 * 2. Add an entry to `SEASONAL_THEMES`.
 * 3. Add matching `@case` branches in `SeasonalEffect`, `SeasonalToolbarScene`,
 *    and `SeasonalBrandAccent`.
 * 4. Add a date range to `SEASONAL_THEME_SCHEDULE`.
 */
export type SeasonalThemeId = 'christmas' | 'sankranti' | 'new-year';
export type ResolvedSeasonalThemeId = SeasonalThemeId | 'none';
export type SeasonalThemePreference = 'automatic' | ResolvedSeasonalThemeId;

export interface SeasonalMonthDay {
  month: number;
  day: number;
}

export interface SeasonalThemeRange {
  id: SeasonalThemeId;
  start: SeasonalMonthDay;
  end: SeasonalMonthDay;
}

export interface SeasonalThemeConfig {
  id: ResolvedSeasonalThemeId;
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

export const SEASONAL_THEME_SCHEDULE: readonly SeasonalThemeRange[] = [
  { id: 'christmas', start: { month: 12, day: 19 }, end: { month: 12, day: 29 } },
  { id: 'new-year', start: { month: 12, day: 30 }, end: { month: 1, day: 9 } },
  { id: 'sankranti', start: { month: 1, day: 10 }, end: { month: 1, day: 16 } },
];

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

export const NONE_SEASONAL_THEME: SeasonalThemeConfig = {
  id: 'none',
  label: 'Seasonal theming',
  badge: 'None',
  description: 'Seasonal decorations are disabled.',
  toggleLabel: 'Enable seasonal theme',
  intensityLabel: 'Seasonal effect density',
  resetDetail: 'Seasonal theme reverts to Automatic',
};

export function resolveSeasonalThemeId(
  date: Date = new Date(),
  schedule: readonly SeasonalThemeRange[] = SEASONAL_THEME_SCHEDULE,
): ResolvedSeasonalThemeId {
  const month = date.getMonth() + 1;
  const day = date.getDate();

  for (const range of schedule) {
    const start = range.start.month * 100 + range.start.day;
    const end = range.end.month * 100 + range.end.day;
    const current = month * 100 + day;

    if (start <= end) {
      if (current >= start && current <= end) return range.id;
    } else if (current >= start || current <= end) {
      return range.id;
    }
  }

  return 'none';
}

export function resolveSeasonalTheme(
  preference: SeasonalThemePreference,
  date: Date = new Date(),
): SeasonalThemeConfig {
  if (preference === 'automatic') {
    const id = resolveSeasonalThemeId(date);
    return id === 'none' ? NONE_SEASONAL_THEME : SEASONAL_THEMES[id];
  }
  if (preference === 'none') return NONE_SEASONAL_THEME;
  return SEASONAL_THEMES[preference];
}

export function isSeasonalThemePreference(value: unknown): value is SeasonalThemePreference {
  return (
    value === 'automatic' ||
    value === 'none' ||
    value === 'christmas' ||
    value === 'new-year' ||
    value === 'sankranti'
  );
}

export function getActiveSeasonalTheme(id: ResolvedSeasonalThemeId = 'none'): SeasonalThemeConfig {
  return id === 'none' ? NONE_SEASONAL_THEME : SEASONAL_THEMES[id];
}

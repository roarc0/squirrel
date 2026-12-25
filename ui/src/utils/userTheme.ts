import { createTheme, type MantineColorsTuple, type CSSVariablesResolver } from '@mantine/core';

export type ThemeAccent = 'teal' | 'amber' | 'ocean' | 'violet' | 'rose';
export type ThemeScheme = 'light' | 'dark';

export const ACCENT_HEX: Record<ThemeAccent, string> = {
  teal: '#12b886',
  amber: '#f97316',
  ocean: '#228be6',
  violet: '#7950f2',
  rose: '#e64980',
};

export const ACCENT_LABELS: Record<ThemeAccent, string> = {
  teal: 'Teal',
  amber: 'Orange',
  ocean: 'Ocean',
  violet: 'Violet',
  rose: 'Rose',
};

export const ACCENTS = Object.keys(ACCENT_HEX) as ThemeAccent[];

export const ACCENT_PALETTES: Record<ThemeAccent, MantineColorsTuple> = {
  teal: [
    '#e6fcf5', '#c3fae8', '#96f2d7', '#63e6be', '#38d9a9',
    '#20c997', '#12b886', '#0ca678', '#099268', '#087f5b',
  ],
  amber: [
    '#fff7ed', '#ffedd5', '#fed7aa', '#fdba74', '#fb923c',
    '#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12',
  ],
  ocean: [
    '#e7f5ff', '#d0ebff', '#a5d8ff', '#74c0fc', '#4dabf7',
    '#339af0', '#228be6', '#1c7ed6', '#1971c2', '#1864ab',
  ],
  violet: [
    '#f3f0ff', '#e5dbff', '#d0bfff', '#b197fc', '#9775fa',
    '#845ef7', '#7950f2', '#6741d9', '#5f3dc4', '#5c37b8',
  ],
  rose: [
    '#fff0f6', '#ffdeeb', '#fcc2d7', '#faa2c1', '#f783ac',
    '#f06595', '#e64980', '#d6336c', '#c2255c', '#a61e4d',
  ],
};

// The UI aliases teal to the accent, which can duplicate another series on the same chart.
export function seriesColor(color: string) {
  return color === 'teal' ? ACCENT_PALETTES.teal[5] : `var(--mantine-color-${color}-5)`;
}

export function buildMantineTheme(accent: ThemeAccent) {
  return createTheme({
    primaryColor: accent,
    primaryShade: { light: 8, dark: 8 },
    colors: ACCENT_PALETTES,
    defaultRadius: 'md',
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
    headings: { fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' },
  });
}

export const themeCssResolver: CSSVariablesResolver = (theme) => {
  const p = theme.colors[theme.primaryColor] ?? ACCENT_PALETTES.teal;
  const shared = {
    '--mantine-color-body': 'var(--surface)',
    '--mantine-color-text': 'var(--ink)',
    '--mantine-color-dimmed': 'var(--secondary)',
    '--mantine-color-default': 'var(--surface)',
    '--mantine-color-default-color': 'var(--ink)',
    '--mantine-color-default-hover': 'var(--quiet)',
    '--mantine-color-default-border': 'var(--line)',
    '--mantine-color-gray-light': 'var(--quiet)',
    '--mantine-color-gray-light-color': 'var(--ink)',
    // Match Mantine's scheme-specific rules so buttons and icons follow the same accent.
    '--mantine-color-teal-filled': p[8],
    '--mantine-color-teal-filled-hover': p[9],
    '--mantine-color-teal-light': `color-mix(in srgb, ${p[5]} 15%, transparent)`,
    '--mantine-color-teal-light-hover': `color-mix(in srgb, ${p[5]} 20%, transparent)`,
    '--mantine-color-teal-light-color': 'var(--accent-ink)',
    '--mantine-color-teal-outline': p[6],
    '--mantine-color-teal-outline-hover': `color-mix(in srgb, ${p[5]} 8%, transparent)`,
  };
  return {
    variables: {
      '--mantine-color-teal-0': p[0],
      '--mantine-color-teal-1': p[1],
      '--mantine-color-teal-2': p[2],
      '--mantine-color-teal-3': p[3],
      '--mantine-color-teal-4': p[4],
      '--mantine-color-teal-5': p[5],
      '--mantine-color-teal-6': p[6],
      '--mantine-color-teal-7': p[7],
      '--mantine-color-teal-8': p[8],
      '--mantine-color-teal-9': p[9],
    },
    light: { ...shared, '--mantine-color-placeholder': '#607187' },
    dark: {
      ...shared,
      '--mantine-color-placeholder': '#9eafc4',
      // Mantine also uses numbered shades directly in tables, menus and segmented controls.
      '--mantine-color-dark-0': 'var(--ink)',
      '--mantine-color-dark-1': '#c5d0df',
      '--mantine-color-dark-2': 'var(--secondary)',
      '--mantine-color-dark-3': '#798ba1',
      '--mantine-color-dark-4': 'var(--line)',
      '--mantine-color-dark-5': '#344258',
      '--mantine-color-dark-6': 'var(--quiet)',
      '--mantine-color-dark-7': 'var(--surface)',
      '--mantine-color-dark-8': 'var(--canvas)',
      '--mantine-color-dark-9': '#0b1017',
      '--mantine-color-gray-light-hover': 'var(--line)',
    },
  };
};

/**
 * Deterministically generates a distinct accent color for a user if they have not chosen one.
 * Maps user IDs to different vivid accents: amber (orange), ocean (blue), violet (purple), rose (pink), teal (green).
 */
export function getDistinctAccentForUser(userKey?: string | null): ThemeAccent {
  if (!userKey || userKey === 'guest') return 'teal';
  let hash = 0;
  for (let i = 0; i < userKey.length; i++) {
    hash = (hash * 31 + userKey.charCodeAt(i)) >>> 0;
  }
  return ACCENTS[hash % ACCENTS.length];
}

/**
 * Resolves the theme scheme and accent for a given user.
 * Priority:
 * 1. Saved theme in profile string ("scheme:accent")
 * 2. User-scoped localStorage cache ("squirrel.scheme.<userId>", "squirrel.accent.<userId>")
 * 3. Default scheme ('dark') + distinct default accent based on the user's ID
 */
export function resolveUserTheme(
  savedTheme?: string | null,
  userKey?: string | null,
): { scheme: ThemeScheme; accent: ThemeAccent } {
  if (savedTheme) {
    const [s, a] = savedTheme.split(':');
    if ((s === 'light' || s === 'dark') && a in ACCENT_HEX) {
      return { scheme: s as ThemeScheme, accent: a as ThemeAccent };
    }
  }

  const key = userKey || 'guest';
  if (typeof localStorage !== 'undefined') {
    const scopedScheme = localStorage.getItem(`squirrel.scheme.${key}`);
    const scopedAccent = localStorage.getItem(`squirrel.accent.${key}`) as ThemeAccent | null;
    if ((scopedScheme === 'light' || scopedScheme === 'dark') && scopedAccent && scopedAccent in ACCENT_HEX) {
      return { scheme: scopedScheme as ThemeScheme, accent: scopedAccent };
    }
  }

  return {
    scheme: 'dark',
    accent: getDistinctAccentForUser(userKey),
  };
}

/**
 * Saves per-user preferences and the last scheme for the initial page paint.
 */
export function saveUserThemeLocally(userKey: string, scheme: ThemeScheme, accent: ThemeAccent): void {
  if (typeof localStorage === 'undefined') return;
  const key = userKey || 'guest';
  try {
    localStorage.setItem(`squirrel.scheme.${key}`, scheme);
    localStorage.setItem(`squirrel.accent.${key}`, accent);
    // Set the canvas scheme before React mounts.
    localStorage.setItem('squirrel.scheme', scheme);
  } catch {
    /* ignore storage quota/access errors */
  }
}

// Color presets the user can pick in Profile → Appearance.
// Each preset only changes the brand colors (primary, accent, gradients); backgrounds, text and
// status colors (success/error/warning) stay the same so readability is unchanged.

export type ThemePresetId = 'violet' | 'ocean' | 'teal' | 'sunset';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface BrandPalette {
  primary: string;
  primaryLight: string;
  primaryDark: string;
  accent: string;
  secondary: string;
  secondaryAlt: string;
}

export interface ThemePreset {
  id: ThemePresetId;
  label: string;
  light: BrandPalette;
  dark: BrandPalette;
}

export const DEFAULT_PRESET: ThemePresetId = 'violet';
export const DEFAULT_MODE: ThemeMode = 'system';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'violet',
    label: 'Violet',
    light: { primary: '#8B5CF6', primaryLight: '#A78BFA', primaryDark: '#7C3AED', accent: '#3B82F6', secondary: '#F59E0B', secondaryAlt: '#F59E0B' },
    dark: { primary: '#A78BFA', primaryLight: '#C4B5FD', primaryDark: '#8B5CF6', accent: '#60A5FA', secondary: '#FCD34D', secondaryAlt: '#FCD34D' },
  },
  {
    id: 'ocean',
    label: 'Ocean',
    light: { primary: '#2563EB', primaryLight: '#60A5FA', primaryDark: '#1D4ED8', accent: '#06B6D4', secondary: '#F59E0B', secondaryAlt: '#FBBF24' },
    dark: { primary: '#3B82F6', primaryLight: '#93C5FD', primaryDark: '#2563EB', accent: '#22D3EE', secondary: '#FCD34D', secondaryAlt: '#FDE68A' },
  },
  {
    id: 'teal',
    label: 'Mint',
    light: { primary: '#0D9488', primaryLight: '#5EEAD4', primaryDark: '#0F766E', accent: '#0EA5E9', secondary: '#F59E0B', secondaryAlt: '#FBBF24' },
    dark: { primary: '#14B8A6', primaryLight: '#99F6E4', primaryDark: '#0D9488', accent: '#38BDF8', secondary: '#FCD34D', secondaryAlt: '#FDE68A' },
  },
  {
    id: 'sunset',
    label: 'Sunset',
    light: { primary: '#EA580C', primaryLight: '#FDBA74', primaryDark: '#C2410C', accent: '#DB2777', secondary: '#8B5CF6', secondaryAlt: '#A78BFA' },
    dark: { primary: '#F97316', primaryLight: '#FDBA74', primaryDark: '#EA580C', accent: '#F472B6', secondary: '#A78BFA', secondaryAlt: '#C4B5FD' },
  },
];

export function getPreset(id: string | null | undefined): ThemePreset {
  return THEME_PRESETS.find(p => p.id === id) ?? THEME_PRESETS[0];
}

export function isThemePresetId(value: unknown): value is ThemePresetId {
  return typeof value === 'string' && THEME_PRESETS.some(p => p.id === value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

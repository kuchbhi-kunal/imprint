/** Monochrome palette, iOS-style. The app is dark mode only. */
const dark = {
  dark: true,
  bg: '#000000',
  surface: '#161618',
  thumb: '#3A3A3C',
  text: '#FFFFFF',
  secondary: '#8D8D93',
  tertiary: '#48484A',
  separator: 'rgba(84,84,88,0.45)',
  inverse: '#000000',
  scrim: 'rgba(0,0,0,0.6)',
  sheet: '#1C1C1E',
  // Status accents (Apple's dark-mode system colors), used sparingly.
  success: '#30D158',
  successSoft: 'rgba(48,209,88,0.12)',
  danger: '#FF453A',
  dangerLine: 'rgba(255,69,58,0.45)',
};

export type Theme = typeof dark;

export function useTheme(): Theme {
  return dark;
}

/**
 * Suisse Intl, embedded by the expo-font plugin (app.json). Each weight is its own file, named after its
 * PostScript name, so the same fontFamily works on Android (file name) and iOS (PostScript name).
 * Pick weights with font(), not fontWeight: there is no Bold file, so 700 uses SemiBold rather than a
 * synthesized bold.
 */
const FONT = { 400: 'SuisseIntl-Regular', 500: 'SuisseIntl-Medium', 600: 'SuisseIntl-SemiBold' } as const;
export const font = (weight: 400 | 500 | 600 | 700 = 400) => ({
  fontFamily: FONT[weight === 700 ? 600 : weight],
  fontWeight: 'normal' as const,
});

/** iOS type scale, set in Suisse Intl. */
export const type = {
  largeTitle: { fontSize: 34, ...font(700), letterSpacing: 0.37 },
  title: { fontSize: 22, ...font(700), letterSpacing: 0.35 },
  headline: { fontSize: 17, ...font(600), letterSpacing: -0.41 },
  body: { fontSize: 17, ...font(400), letterSpacing: -0.41 },
  subhead: { fontSize: 15, ...font(400), letterSpacing: -0.24 },
  footnote: { fontSize: 13, ...font(400), letterSpacing: -0.08 },
  caption: { fontSize: 11, ...font(500), letterSpacing: 0.07 },
};

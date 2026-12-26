/**
 * Design tokens: the only place colours, type, spacing and shapes are defined.
 * Every text/background pair used together meets WCAG AA (4.5:1) in both themes.
 */

const light = {
  background: '#EEF0F8',
  card: '#FCFCFF',
  field: '#E3E6F2', // inputs and inactive controls
  text: '#171B2C',
  textMuted: '#4A5068',
  outline: '#767C94',
  divider: '#C9CDDE',
  scrim: 'rgba(10, 12, 24, 0.45)',

  primary: '#2F54EB',
  onPrimary: '#FFFFFF',
  primarySoft: '#DDE3FF',
  onPrimarySoft: '#0B1F7A',
  secondarySoft: '#DCE1F3',
  onSecondarySoft: '#1B2340',

  // The balance card, the one loud surface in the app.
  hero: '#2F54EB',
  onHero: '#FFFFFF',
  onHeroMuted: '#DCE3FF',
  accent: '#D5F36B',
  onAccent: '#1C2600',

  success: '#0B6B45',
  successSoft: '#C9F2DA',
  onSuccessSoft: '#00391F',
  danger: '#B3261E',
  dangerSoft: '#FBDAD6',
  onDangerSoft: '#5C0F0A',
  warning: '#8A4B00',
  warningSoft: '#FFE2BD',
  onWarningSoft: '#4A2800',

  snackbar: '#2B2F42',
  onSnackbar: '#F2F3FC',
};

export type Colors = typeof light;

const dark: Colors = {
  background: '#0F111A',
  card: '#1B1E2A',
  field: '#2A2E3D',
  text: '#E6E8F5',
  textMuted: '#B4B9CF',
  outline: '#8A90A8',
  divider: '#3B4054',
  scrim: 'rgba(0, 0, 0, 0.6)',

  primary: '#B6C3FF',
  onPrimary: '#0A1E78',
  primarySoft: '#2B3F9E',
  onPrimarySoft: '#DEE3FF',
  secondarySoft: '#343A50',
  onSecondarySoft: '#DFE3F8',

  hero: '#2A45C4',
  onHero: '#FFFFFF',
  onHeroMuted: '#D3DBFF',
  accent: '#D5F36B',
  onAccent: '#1C2600',

  success: '#7FDBA6',
  successSoft: '#0E4A2F',
  onSuccessSoft: '#C5F5D8',
  danger: '#FFB4AB',
  dangerSoft: '#7A1C15',
  onDangerSoft: '#FFDAD6',
  warning: '#FFC27A',
  warningSoft: '#5E3700',
  onWarningSoft: '#FFE2BD',

  snackbar: '#E6E8F5',
  onSnackbar: '#1B1E2A',
};

export const palettes = { light, dark };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

/** Grouped lists use `group` on the outside and `inner` where items meet. */
export const radius = { inner: 5, md: 12, lg: 16, group: 24, hero: 32, pill: 999 };

export const fonts = { regular: 'GoogleSans', medium: 'GoogleSans-Medium', bold: 'GoogleSans-Bold' };

export const type = {
  display: { fontFamily: fonts.bold, fontSize: 48, lineHeight: 56, letterSpacing: -1 },
  headline: { fontFamily: fonts.medium, fontSize: 30, lineHeight: 38, letterSpacing: -0.3 },
  title: { fontFamily: fonts.medium, fontSize: 20, lineHeight: 28 },
  subtitle: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
};

export const MAX_CONTENT_WIDTH = 640;
export const MIN_TOUCH = 48;

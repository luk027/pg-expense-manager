import { useColorScheme } from 'react-native';
import { palettes, type Colors } from './tokens';

export interface Theme {
  colors: Colors;
  isDark: boolean;
}

/** Follows the phone's light or dark setting. */
export function useTheme(): Theme {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? palettes.dark : palettes.light, isDark };
}

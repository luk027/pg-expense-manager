import { Text as NativeText, type TextProps as NativeTextProps } from 'react-native';
import { useTheme } from '../../lib/theme';
import { type, type Colors } from '../../lib/tokens';

const TONES = {
  default: 'text',
  muted: 'textMuted',
  primary: 'primary',
  success: 'success',
  danger: 'danger',
  warning: 'warning',
} satisfies Record<string, keyof Colors>;

export interface TextProps extends NativeTextProps {
  variant?: keyof typeof type;
  tone?: keyof typeof TONES;
  align?: 'left' | 'center' | 'right';
}

/** All text in the app. Digits are always the same width, so amounts line up. */
export function Text({ variant = 'body', tone = 'default', align, style, ...rest }: TextProps) {
  const { colors } = useTheme();
  return <NativeText {...rest} style={[type[variant], { color: colors[TONES[tone]], textAlign: align, fontVariant: ['tabular-nums'] }, style]} />;
}

import { Switch } from 'react-native';
import { haptics } from '../../lib/haptics';
import { useTheme } from '../../lib/theme';
import { ListItem } from './Group';

export function SwitchRow({ title, subtitle, leading, value, onChange, disabled }: { title: string; subtitle?: string; leading?: React.ReactNode; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <ListItem
      title={title}
      subtitle={subtitle}
      leading={leading}
      trailing={
        <Switch
          value={value}
          disabled={disabled}
          accessibilityLabel={title}
          onValueChange={(next) => {
            haptics.tap();
            onChange(next);
          }}
          trackColor={{ false: colors.outline, true: colors.primary }}
          thumbColor={value ? colors.onPrimary : colors.card}
          {...({ activeThumbColor: colors.onPrimary } as object)}
        />
      }
    />
  );
}

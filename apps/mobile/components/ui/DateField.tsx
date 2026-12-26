import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { formatDay, formatTime } from '../../lib/dates';
import { useTheme } from '../../lib/theme';
import { PickerBox, styles } from './PickerBox';

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}

const pad = (n: number) => String(n).padStart(2, '0');
// The picker works in the phone's own time zone, so convert through local parts only.
const toPicker = (date: string, time = '12:00') => {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes);
};
const toDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Android opens the system dialog. iOS shows the picker under the field. */
export function DateField({ label, value, onChange, error, min, max }: FieldProps & { min?: string; max?: string }) {
  const { isDark } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const limits = { minimumDate: min ? toPicker(min) : undefined, maximumDate: max ? toPicker(max) : undefined };
  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ ...limits, mode: 'date', value: toPicker(value || max || toDate(new Date())), onValueChange: (_, date) => onChange(toDate(date)) });
    } else setIsOpen(!isOpen);
  };
  return (
    <View style={styles.wrap}>
      <PickerBox label={label} value={value ? formatDay(value) : 'Choose a date'} icon="calendar-month-outline" error={error} onPress={open} />
      {isOpen && (
        <DateTimePicker
          {...limits}
          mode="date"
          display="inline"
          themeVariant={isDark ? 'dark' : 'light'}
          value={toPicker(value || max || toDate(new Date()))}
          onValueChange={(_, date) => {
            onChange(toDate(date));
            setIsOpen(false);
          }}
        />
      )}
    </View>
  );
}

export function TimeField({ label, value, onChange, error }: FieldProps) {
  const { isDark } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const current = toPicker('2026-01-01', value);
  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ mode: 'time', value: current, onValueChange: (_, date) => onChange(toTime(date)) });
    } else setIsOpen(!isOpen);
  };
  return (
    <View style={styles.wrap}>
      <PickerBox label={label} value={formatTime(value)} icon="clock-outline" error={error} onPress={open} />
      {isOpen && (
        <DateTimePicker mode="time" display="spinner" themeVariant={isDark ? 'dark' : 'light'} value={current} onValueChange={(_, date) => onChange(toTime(date))} />
      )}
    </View>
  );
}

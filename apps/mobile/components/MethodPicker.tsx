import type { PaymentMethod } from '../lib/types';
import { Card, Segmented, Text } from './ui';

export function MethodPicker({ value, onChange }: { value: PaymentMethod; onChange: (method: PaymentMethod) => void }) {
  return (
    <Card>
      <Text variant="label" tone="muted">
        Paid with
      </Text>
      <Segmented
        label="Paid with"
        options={[
          { value: 'upi', label: 'UPI', icon: 'cellphone' },
          { value: 'cash', label: 'Cash', icon: 'cash' },
        ]}
        value={value}
        onChange={onChange}
      />
    </Card>
  );
}

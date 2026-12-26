import type { IconName } from './ui';

const ICONS: Record<string, IconName> = {
  rent: 'home-variant',
  electricity: 'flash',
  water: 'water',
  groceries: 'basket',
  cleaning: 'broom',
  'wi-fi': 'wifi',
  gas: 'gas-cylinder',
  maintenance: 'wrench',
};

export const categoryIcon = (name: string): IconName => ICONS[name.toLowerCase()] ?? 'tag';

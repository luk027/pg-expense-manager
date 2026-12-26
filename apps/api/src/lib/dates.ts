/** Date helpers. All calendar logic uses IST; periods are YYYY-MM and dates YYYY-MM-DD. */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIstDate(value: Date): string {
  return new Date(value.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function istToday(now = new Date()): string {
  return toIstDate(now);
}

export function istTime(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
}

export function currentPeriod(now = new Date()): string {
  return istToday(now).slice(0, 7);
}

export function addMonths(period: string, delta: number): string {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

export const nextPeriod = (period: string) => addMonths(period, 1);
export const previousPeriod = (period: string) => addMonths(period, -1);

export function lastDateOf(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export function isValidPeriod(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Rejects impossible dates such as 2026-02-31. */
export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function periodLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${names[month - 1]} ${year}`;
}

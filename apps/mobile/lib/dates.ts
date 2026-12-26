/** Dates are YYYY-MM-DD and months are YYYY-MM, always in Indian time to match the server. */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const istIso = (value: Date) => new Date(value.getTime() + IST_OFFSET_MS).toISOString();

export const today = () => istIso(new Date()).slice(0, 10);
export const timeNow = () => istIso(new Date()).slice(11, 16);
export const currentPeriod = () => today().slice(0, 7);

export function addMonths(period: string, delta: number): string {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function addDays(date: string, delta: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

export function daysInMonth(period: string): number {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 0 = Sunday */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** November 2026 */
export function formatPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

/** November, or November 2025 when it isn't this year */
export function formatMonth(period: string): string {
  return period.slice(0, 4) === today().slice(0, 4) ? MONTHS[Number(period.slice(5)) - 1] : formatPeriod(period);
}

export const formatMonthShort = (period: string) => MONTHS[Number(period.slice(5)) - 1].slice(0, 3);

/** 12 Nov, or 12 Nov 2025 when it isn't this year */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const text = `${day} ${MONTHS[month - 1].slice(0, 3)}`;
  return String(year) === today().slice(0, 4) ? text : `${text} ${year}`;
}

/** Today, Yesterday, or Thursday, 12 Nov */
export function formatDay(date: string): string {
  if (date === today()) return 'Today';
  if (date === addDays(today(), -1)) return 'Yesterday';
  return `${WEEKDAYS[weekdayOf(date)]}, ${formatDate(date)}`;
}

/** 18:30 -> 6:30 pm */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(':');
  const h = Number(hours);
  return `${h % 12 || 12}:${minutes} ${h < 12 ? 'am' : 'pm'}`;
}

export const dateOf = (timestamp: string) => istIso(new Date(timestamp)).slice(0, 10);
export const timeOf = (timestamp: string) => istIso(new Date(timestamp)).slice(11, 16);

/** Today at 6:30 pm, or 12 Nov at 6:30 pm */
export function formatTimestamp(timestamp: string): string {
  const date = dateOf(timestamp);
  const day = date === today() || date === addDays(today(), -1) ? formatDay(date) : formatDate(date);
  return `${day} at ${formatTime(timeOf(timestamp))}`;
}

/** The settlement day in a month, moved back for short months (31 becomes 30 or 28). */
export function dueDate(period: string, settlementDay: number): string {
  return `${period}-${String(Math.min(settlementDay, daysInMonth(period))).padStart(2, '0')}`;
}

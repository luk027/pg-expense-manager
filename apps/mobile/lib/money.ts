/** Money is always integer paise. These are the only places it becomes text or back. */

/** 12480050 -> ₹1,24,800.50. Decimals appear only when needed. */
export function formatPaise(paise: number): string {
  const decimals = paise % 100 === 0 ? 0 : 2;
  const amount = Math.abs(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${paise < 0 ? '−' : ''}₹${amount}`;
}

/** Short form for tight spaces such as calendar days: ₹850, ₹2.4k, ₹1.2L */
export function formatPaiseShort(paise: number): string {
  const rupees = Math.round(paise / 100);
  const trim = (value: number) => value.toFixed(1).replace(/\.0$/, '');
  if (rupees >= 99_950) return `₹${trim(rupees / 100_000)}L`;
  if (rupees >= 1_000) return `₹${trim(rupees / 1_000)}k`;
  return `₹${rupees}`;
}

/** Reads typed rupees. Returns null unless it is a valid amount with at most two decimals. */
export function parseRupees(text: string): number | null {
  const clean = text.replace(/[,\s₹]/g, '');
  const match = /^(\d{1,8})(?:\.(\d{0,2}))?$/.exec(clean);
  if (!match) return null;
  // Built from the digits, not by multiplying a float, so 19.99 is exactly 1999.
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || 0);
}

export function paiseToInput(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

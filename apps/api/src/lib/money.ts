/** Formats integer paise as rupees with Indian grouping: 12480050 -> ₹1,24,800.50 */
export function formatPaise(paise: number): string {
  const decimals = paise % 100 === 0 ? 0 : 2;
  const amount = Math.abs(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${paise < 0 ? '-' : ''}₹${amount}`;
}

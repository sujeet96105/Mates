/** ₹ with Indian digit grouping: 1234567.5 -> ₹12,34,567.50. Whole rupees show no decimals. */
export function formatMoney(amount: number): string {
  const paise = Math.round((Number.isFinite(amount) ? amount : 0) * 100);
  const abs = Math.abs(paise);
  const digits = String(Math.floor(abs / 100));
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const whole = head ? `${head},${digits.slice(-3)}` : digits;
  const rest = abs % 100;
  return `${paise < 0 ? '-' : ''}₹${whole}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** Keeps a text field to a valid rupee amount: digits, one dot, two decimals. */
export function cleanAmountInput(text: string): string {
  const [whole, ...rest] = text.replace(/,/g, '.').replace(/[^0-9.]/g, '').split('.');
  return rest.length ? `${whole.slice(0, 8)}.${rest.join('').slice(0, 2)}` : whole.slice(0, 8);
}

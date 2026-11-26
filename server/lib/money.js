/**
 * Money is stored and transferred strictly as integer minor units (kobo/cents).
 * This removes binary floating-point drift from every financial calculation.
 */

const MAX_SAFE_MINOR = Number.MAX_SAFE_INTEGER;

/** Parse a user-entered decimal amount into integer minor units. Half-up rounding beyond 2dp. */
export function toMinor(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Invalid amount');
    return Math.round((value + Number.EPSILON) * 100);
  }
  let raw = String(value).trim().replace(/[,\s₦$€£]/g, '');
  if (raw === '' || raw === '-' || raw === '.') return 0;
  if (!/^-?\d*(\.\d*)?$/.test(raw)) throw new Error(`Invalid amount: ${value}`);
  if (raw.startsWith('.')) raw = `0${raw}`;
  const negative = raw.startsWith('-');
  if (negative) raw = raw.slice(1);
  const [whole = '0', frac = ''] = raw.split('.');
  const head = Number(whole || '0');
  if (!Number.isSafeInteger(head)) throw new Error('Amount is too large');
  let minor = head * 100;
  if (frac.length <= 2) {
    minor += Number(frac.padEnd(2, '0') || '0');
  } else {
    const firstTwo = Number(frac.slice(0, 2));
    const rest = Number(frac.slice(2));
    minor += firstTwo + (rest >= 5 ? 1 : 0);
  }
  if (!Number.isSafeInteger(minor) || Math.abs(minor) > MAX_SAFE_MINOR) {
    throw new Error('Amount is too large');
  }
  return negative ? -minor : minor;
}

/** Ensure a value is a safe integer minor amount, with an optional range guard. */
export function assertMinor(value, { min = -MAX_SAFE_MINOR, max = MAX_SAFE_MINOR, field = 'amount' } = {}) {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isSafeInteger(n)) throw new Error(`${field} must be an integer minor amount`);
  if (n < min || n > max) throw new Error(`${field} is out of range`);
  return n;
}

export function formatMoney(minor, currency = 'NGN', locale = 'en-NG') {
  const amount = (Number(minor) || 0) / 100;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** Plain decimal string with exactly two decimals — used for CSV and receipts. */
export function toDecimalString(minor) {
  const n = Math.round(Number(minor) || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function sumMinor(values) {
  return values.reduce((acc, v) => acc + (Number(v) || 0), 0);
}

export function percentChange(current, previous) {
  const base = Number(previous) || 0;
  const value = Number(current) || 0;
  if (!base) return value ? null : 0;
  return ((value - base) / Math.abs(base)) * 100;
}

export function marginPercent(priceMinor, costMinor) {
  if (!priceMinor) return 0;
  return ((priceMinor - costMinor) / priceMinor) * 100;
}

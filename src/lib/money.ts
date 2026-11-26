const CURRENCY_LOCALES: Record<string, string> = {
  NGN: 'en-NG',
  USD: 'en-US',
  GBP: 'en-GB',
  EUR: 'de-DE',
  GHS: 'en-GH',
  KES: 'en-KE',
  ZAR: 'en-ZA',
};

export function formatMoney(minor: number | undefined | null, currency = 'NGN', options: { compact?: boolean } = {}) {
  const amount = (Number(minor) || 0) / 100;
  const locale = CURRENCY_LOCALES[currency] || 'en-NG';
  try {
    if (options.compact) {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(amount);
    }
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

export function currencySymbol(currency = 'NGN') {
  try {
    const parts = new Intl.NumberFormat(CURRENCY_LOCALES[currency] || 'en-NG', {
      style: 'currency',
      currency,
    }).formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value || currency;
  } catch {
    return currency;
  }
}

export function compactMoney(minor: number | undefined | null, currency = 'NGN') {
  const symbol = currencySymbol(currency);
  const amount = (Number(minor) || 0) / 100;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${symbol}${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${sign}${symbol}${(abs / 1_000).toFixed(0)}k`;
  if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(1)}k`;
  return `${sign}${symbol}${abs.toFixed(0)}`;
}

/** Parse a decimal money input into exact integer minor units (half-up). */
export function parseAmountToMinor(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.round((value + Number.EPSILON) * 100);
  }
  let raw = String(value).trim().replace(/[,\s₦$€£]/g, '');
  if (raw === '' || raw === '-' || raw === '.') return 0;
  if (raw.startsWith('.')) raw = `0${raw}`;
  const negative = raw.startsWith('-');
  if (negative) raw = raw.slice(1);
  const [whole = '0', frac = ''] = raw.split('.');
  const head = Number(whole || '0');
  if (!Number.isFinite(head)) return 0;
  let minor = head * 100;
  if (frac.length <= 2) minor += Number(frac.padEnd(2, '0') || '0');
  else {
    minor += Number(frac.slice(0, 2)) + (Number(frac.slice(2)) >= 5 ? 1 : 0);
  }
  const rounded = Math.round(minor);
  return negative ? -rounded : rounded;
}

export function minorToInput(minor: number | undefined | null): string {
  return ((Number(minor) || 0) / 100).toFixed(2);
}

export function formatPercent(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatNumber(value: number | null | undefined) {
  return new Intl.NumberFormat('en-US').format(Number(value) || 0);
}

export function formatDelta(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const rounded = Math.abs(value) < 0.05 ? 0 : value;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)}%`;
}

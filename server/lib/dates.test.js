import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildRange,
  localDateString,
  localDateToUtcIso,
  localNow,
  trailingRange,
} from './dates.js';
import { assertMinor, marginPercent, percentChange, toDecimalString, toMinor } from './money.js';

describe('toMinor', () => {
  it('parses decimals, separators and symbols', () => {
    expect(toMinor('1,234.56')).toBe(123456);
    expect(toMinor('₦ 1 234.56')).toBe(123456);
    expect(toMinor('.5')).toBe(50);
    expect(toMinor('-5.25')).toBe(-525);
    expect(toMinor('')).toBe(0);
  });

  it('rounds half-up past two decimals', () => {
    expect(toMinor('0.005')).toBe(1);
    expect(toMinor('12.344')).toBe(1234);
    expect(toMinor('12.345')).toBe(1235);
  });

  it('rejects malformed amounts', () => {
    expect(() => toMinor('12.3.4')).toThrow();
    expect(() => toMinor('abc')).toThrow();
  });
});

describe('minor-unit helpers', () => {
  it('formats and validates exact minor units', () => {
    expect(toDecimalString(-123456)).toBe('-1234.56');
    expect(toDecimalString(5)).toBe('0.05');
    expect(assertMinor(123, { min: 1 })).toBe(123);
    expect(() => assertMinor(1.5)).toThrow();
    expect(() => assertMinor(0, { min: 1 })).toThrow();
  });

  it('computes change and margin consistently', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
    expect(marginPercent(1000, 600)).toBeCloseTo(40);
    expect(marginPercent(0, 0)).toBe(0);
  });
});

describe('date ranges', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-08T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds a calendar-aligned month with a comparable previous window', () => {
    const range = buildRange({ period: 'month', tz: 0 });
    expect(range.start).toBe('2026-11-01');
    expect(range.end).toBe('2026-12-01');
    expect(range.endDateInclusive).toBe('2026-11-30');
    expect(range.granularity).toBe('day');
    expect(range.buckets).toHaveLength(30);
    // Month-to-date (1–8 Nov) is compared with the same days in October.
    expect(range.previous.start).toBe('2026-10-01');
    expect(range.previous.end).toBe('2026-10-09');
  });

  it('aligns weeks to Monday and years to January', () => {
    const week = buildRange({ period: 'week', tz: 0 });
    expect(week.start).toBe('2026-11-02');
    expect(week.end).toBe('2026-11-09');
    expect(week.buckets).toHaveLength(7);

    const year = buildRange({ period: 'year', tz: 0 });
    expect(year.start).toBe('2026-01-01');
    expect(year.end).toBe('2027-01-01');
    expect(year.granularity).toBe('month');
    expect(year.buckets).toHaveLength(12);
  });

  it('validates custom ranges and keeps the end date exclusive', () => {
    const custom = buildRange({ period: 'custom', from: '2026-10-01', to: '2026-10-31', tz: 0 });
    expect(custom.start).toBe('2026-10-01');
    expect(custom.end).toBe('2026-11-01');
    expect(custom.endDateInclusive).toBe('2026-10-31');
    expect(custom.buckets).toHaveLength(31);

    expect(() => buildRange({ period: 'custom', from: '2026-10-31', to: '2026-10-01', tz: 0 })).toThrow();
    expect(() => buildRange({ period: 'custom', from: 'nope', to: '2026-10-01', tz: 0 })).toThrow();
  });

  it('builds a trailing window that ends today', () => {
    const range = trailingRange(7, 0);
    expect(range.start).toBe('2026-11-02');
    expect(range.end).toBe('2026-11-09');
    expect(range.spanDays).toBe(7);
    expect(range.buckets).toHaveLength(7);
  });

  it('shifts UTC instants into the client timezone', () => {
    expect(localDateString(localNow(330))).toBe('2026-11-08');
    expect(localDateToUtcIso('2026-11-01', 330)).toBe('2026-10-31T18:30:00.000Z');
    expect(localDateToUtcIso('2026-11-01', -300)).toBe('2026-11-01T05:00:00.000Z');
  });
});

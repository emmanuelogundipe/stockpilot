import { describe, expect, it } from 'vitest';
import { compactMoney, formatDelta, formatMoney, minorToInput, parseAmountToMinor } from './money';

describe('parseAmountToMinor', () => {
  it('parses plain and formatted decimals exactly', () => {
    expect(parseAmountToMinor('0')).toBe(0);
    expect(parseAmountToMinor('12')).toBe(1200);
    expect(parseAmountToMinor('12.3')).toBe(1230);
    expect(parseAmountToMinor('1,234.56')).toBe(123456);
    expect(parseAmountToMinor('₦ 1 234.56')).toBe(123456);
  });

  it('rounds beyond two decimals half-up', () => {
    expect(parseAmountToMinor('0.005')).toBe(1);
    expect(parseAmountToMinor('12.344')).toBe(1234);
    expect(parseAmountToMinor('12.345')).toBe(1235);
  });

  it('handles shorthand, negative and empty input', () => {
    expect(parseAmountToMinor('.5')).toBe(50);
    expect(parseAmountToMinor('-5.25')).toBe(-525);
    expect(parseAmountToMinor('')).toBe(0);
    expect(parseAmountToMinor(null)).toBe(0);
    expect(parseAmountToMinor('not money')).toBe(0);
  });
});

describe('money formatting', () => {
  it('keeps exact two-decimal output', () => {
    expect(minorToInput(123456)).toBe('1234.56');
    expect(minorToInput(null)).toBe('0.00');
    expect(formatMoney(74048900)).toContain('740,489.00');
  });

  it('places the sign before the currency symbol in compact output', () => {
    expect(compactMoney(-6500000)).toBe('-₦65k');
    expect(compactMoney(117357000)).toBe('₦1.2M');
  });

  it('never renders a negative zero delta', () => {
    expect(formatDelta(-0.04)).toBe('0.0%');
    expect(formatDelta(0)).toBe('0.0%');
    expect(formatDelta(-7.31)).toBe('-7.3%');
    expect(formatDelta(2.5)).toBe('+2.5%');
    expect(formatDelta(null)).toBeNull();
  });
});

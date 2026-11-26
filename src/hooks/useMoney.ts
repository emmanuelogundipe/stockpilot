import { useCallback } from 'react';
import { useBusinessSettings } from '../context/AuthContext';
import { compactMoney, formatMoney } from '../lib/money';

export function useMoney() {
  const { currency } = useBusinessSettings();
  const money = useCallback((minor: number | null | undefined) => formatMoney(minor, currency), [currency]);
  const compact = useCallback((minor: number | null | undefined) => compactMoney(minor, currency), [currency]);
  return { money, compact, currency };
}

// Mock UI data; replace with backend API calls when implementing the finance module.

export const currencies = [
  { code: 'USD', symbol: '$', rateFromUsd: 1, decimals: 2 },
  { code: 'VND', symbol: '₫', rateFromUsd: 25400, decimals: 0 },
  { code: 'EUR', symbol: '€', rateFromUsd: 0.92, decimals: 2 },
] as const;

export type CurrencyCode = (typeof currencies)[number]['code'];

export type WalletKey = 'savings' | 'totalExpenses' | 'totalInvestments';

export const walletSummary = [
  { key: 'savings' as WalletKey, amountUsd: 17752, tone: 'savings' as const },
  { key: 'totalExpenses' as WalletKey, amountUsd: 11975, tone: 'expense' as const },
  { key: 'totalInvestments' as WalletKey, amountUsd: 4020, tone: 'investment' as const },
];

export type CategoryKey = 'shopping' | 'food' | 'sport' | 'electronics' | 'travel';

export const transactions: {
  id: number;
  recipient: string;
  category: CategoryKey;
  date: string;
  totalUsd: number;
}[] = [
  { id: 1, recipient: 'Tesco Market', category: 'shopping', date: '2026-12-01', totalUsd: 75.67 },
  { id: 2, recipient: 'ElectroMen Market', category: 'electronics', date: '2026-12-02', totalUsd: 250 },
  { id: 3, recipient: 'Giorgio Restaurant', category: 'food', date: '2026-12-03', totalUsd: 19.5 },
  { id: 4, recipient: 'John Matthew Kayne', category: 'sport', date: '2026-12-04', totalUsd: 350 },
  { id: 5, recipient: 'Ann Marlin', category: 'shopping', date: '2026-12-05', totalUsd: 430 },
];

export const weeklyDistribution = {
  values: [250, 245, 282, 262, 150, 180, 178, 272, 240, 168, 262],
  highlightIndex: 5,
};

export const categoryShares: {
  category: CategoryKey;
  percent: number;
  color: string;
}[] = [
  { category: 'shopping', percent: 52, color: '#fde6d6' },
  { category: 'electronics', percent: 21, color: '#dcf7e3' },
  { category: 'travel', percent: 74, color: '#e3eefc' },
];

export function formatCurrencyAmount(
  amountUsd: number,
  code: CurrencyCode,
  compact = false,
): string {
  const currency = currencies.find((c) => c.code === code) ?? currencies[0];
  const converted = amountUsd * currency.rateFromUsd;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: compact ? 0 : currency.decimals,
    maximumFractionDigits: compact ? 0 : currency.decimals,
  }).format(converted);

  return code === 'VND' ? `${formatted} ₫` : `${currency.symbol}${formatted}`;
}

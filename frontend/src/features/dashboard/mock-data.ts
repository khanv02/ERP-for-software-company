// Mock UI data for a software company ERP; replace with backend API calls in SPEC.md T15.

export const currencies = [
  { code: 'USD', symbol: '$', rateFromUsd: 1, decimals: 2 },
  { code: 'VND', symbol: '₫', rateFromUsd: 25400, decimals: 0 },
  { code: 'EUR', symbol: '€', rateFromUsd: 0.92, decimals: 2 },
] as const;

export type CurrencyCode = (typeof currencies)[number]['code'];

export type WalletKey = 'savings' | 'totalExpenses' | 'totalInvestments';

export const walletSummary = [
  { key: 'savings' as WalletKey, amountUsd: 68450, tone: 'savings' as const },
  { key: 'totalExpenses' as WalletKey, amountUsd: 24820, tone: 'expense' as const },
  { key: 'totalInvestments' as WalletKey, amountUsd: 14500, tone: 'investment' as const },
];

export type CategoryKey = 'shopping' | 'food' | 'sport' | 'electronics' | 'travel';

export const transactions: {
  id: number;
  recipient: string;
  category: CategoryKey;
  date: string;
  totalUsd: number;
}[] = [
  { id: 1, recipient: 'AWS Cloud Services', category: 'electronics', date: '2026-12-01', totalUsd: 1850.0 },
  { id: 2, recipient: 'Supabase Pro & Compute', category: 'electronics', date: '2026-12-02', totalUsd: 420.5 },
  { id: 3, recipient: 'GitHub Enterprise Team', category: 'shopping', date: '2026-12-03', totalUsd: 640.0 },
  { id: 4, recipient: 'Team Sprint Lunch', category: 'food', date: '2026-12-04', totalUsd: 185.75 },
  { id: 5, recipient: 'Client Onsite Flight (SG)', category: 'travel', date: '2026-12-05', totalUsd: 790.0 },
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
  { category: 'electronics', percent: 58, color: '#dcf7e3' },
  { category: 'shopping', percent: 24, color: '#fde6d6' },
  { category: 'travel', percent: 18, color: '#e3eefc' },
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

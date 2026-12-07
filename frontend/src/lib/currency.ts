export const currencies = [
  { code: 'USD', symbol: '$', rateFromUsd: 1, decimals: 2 },
  { code: 'VND', symbol: '₫', rateFromUsd: 25400, decimals: 0 },
  { code: 'EUR', symbol: '€', rateFromUsd: 0.92, decimals: 2 },
] as const;

export type CurrencyCode = (typeof currencies)[number]['code'];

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

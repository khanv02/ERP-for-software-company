// Display-only conversion rates (SPEC.md §C: USD is the single source of truth).
// Reference rates are used until the backend FX endpoint is implemented.
export const currencies = [
  { code: 'USD', symbol: '$', rateFromUsd: 1, decimals: 2 },
  { code: 'VND', symbol: '₫', rateFromUsd: 25400, decimals: 0 },
  { code: 'EUR', symbol: '€', rateFromUsd: 0.92, decimals: 2 },
] as const;

export type CurrencyCode = (typeof currencies)[number]['code'];
export type DisplayLocale = 'en' | 'vi';

const INTL_LOCALE: Record<DisplayLocale, string> = {
  en: 'en-US',
  vi: 'vi-VN',
};

export function formatCurrencyAmount(
  amountUsd: number,
  code: CurrencyCode,
  compact = false,
  locale: DisplayLocale = 'en',
): string {
  const currency = currencies.find((c) => c.code === code) ?? currencies[0];
  const converted = amountUsd * currency.rateFromUsd;
  const formatted = new Intl.NumberFormat(INTL_LOCALE[locale], {
    minimumFractionDigits: compact ? 0 : currency.decimals,
    maximumFractionDigits: compact ? 0 : currency.decimals,
  }).format(converted);

  return code === 'VND' ? `${formatted} ₫` : `${currency.symbol}${formatted}`;
}

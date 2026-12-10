// Display-only conversion rates (SPEC.md §C: USD is the single source of truth).
// Live spot rates are fetched via GET /api/v1/fx-rates (Coinbase / FXRatesAPI);
// these values serve only as an offline/SSR fallback.
export const currencies = [
  { code: 'USD', symbol: '$', rateFromUsd: 1, decimals: 2 },
  { code: 'VND', symbol: '₫', rateFromUsd: 25987.37, decimals: 0 },
  { code: 'EUR', symbol: '€', rateFromUsd: 0.9213, decimals: 2 },
] as const;

export type CurrencyCode = (typeof currencies)[number]['code'];
export type DisplayLocale = 'en' | 'vi';
export type FxRateMap = Readonly<Record<CurrencyCode, number>>;

const INTL_LOCALE: Record<DisplayLocale, string> = {
  en: 'en-US',
  vi: 'vi-VN',
};

export function formatCurrencyAmount(
  amountUsd: number,
  code: CurrencyCode,
  compact = false,
  locale: DisplayLocale = 'en',
  rates?: FxRateMap,
): string {
  const currency = currencies.find((c) => c.code === code) ?? currencies[0];
  const rate = rates?.[code] ?? currency.rateFromUsd;
  const raw = amountUsd * rate;
  const factor = 10 ** currency.decimals;
  const absRounded = Math.round(Math.abs(raw) * factor) / factor;
  const sign = raw < 0 && absRounded > 0 ? '-' : '';
  const fractionDigits = compact && Number.isInteger(absRounded) ? 0 : currency.decimals;

  const formatted = new Intl.NumberFormat(INTL_LOCALE[locale], {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(absRounded);

  return code === 'VND' ? `${sign}${formatted} ₫` : `${sign}${currency.symbol}${formatted}`;
}

export function formatCompactAxisTick(
  amountUsd: number,
  code: CurrencyCode,
  rates?: FxRateMap,
): string {
  const currency = currencies.find((c) => c.code === code) ?? currencies[0];
  const value = Math.round(amountUsd * (rates?.[code] ?? currency.rateFromUsd));
  if (value === 0) return '0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const fmt = (n: number, suffix: string) => `${sign}${Number(n.toFixed(1))}${suffix}`;
  if (abs >= 1_000_000_000) return fmt(abs / 1_000_000_000, 'B');
  if (abs >= 1_000_000) return fmt(abs / 1_000_000, 'M');
  if (abs >= 1_000) return fmt(abs / 1_000, 'k');
  return `${sign}${abs}`;
}

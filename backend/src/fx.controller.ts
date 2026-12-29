import { Controller, Get, Inject } from '@nestjs/common';
import { DEFAULT_FX_RATES, type FxRates } from '@erp/shared';
import { Public } from './common/security/decorators.js';
import { RedisService } from './common/infra/redis.service.js';

const REDIS_FX_KEY = 'fx:rates:usd';
const REDIS_FX_TTL_SEC = 600;
const L1_TTL_MS = 60 * 1000;

interface CacheEntry {
  data: FxRates;
  expiresAt: number;
}

function parsePositiveRate(raw: unknown): number | null {
  const num = typeof raw === 'string' || typeof raw === 'number' ? Number(raw) : NaN;
  return Number.isFinite(num) && num > 0 ? num : null;
}

async function fetchCoinbaseRates(): Promise<FxRates | null> {
  try {
    const res = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=USD', {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: { rates?: { VND?: string; EUR?: string } };
    };
    const vnd = parsePositiveRate(json?.data?.rates?.VND);
    const eur = parsePositiveRate(json?.data?.rates?.EUR);
    if (!vnd || !eur) return null;
    return {
      base: 'USD',
      rates: { USD: 1, VND: Number(vnd.toFixed(2)), EUR: Number(eur.toFixed(6)) },
      updatedAt: new Date().toISOString(),
      source: 'coinbase',
    };
  } catch {
    return null;
  }
}

async function fetchFxRatesApi(): Promise<FxRates | null> {
  try {
    const res = await fetch('https://api.fxratesapi.com/latest?base=USD&currencies=VND,EUR', {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      date?: string;
      rates?: { VND?: number; EUR?: number };
    };
    const vnd = parsePositiveRate(json?.rates?.VND);
    const eur = parsePositiveRate(json?.rates?.EUR);
    if (!vnd || !eur) return null;
    return {
      base: 'USD',
      rates: { USD: 1, VND: Number(vnd.toFixed(2)), EUR: Number(eur.toFixed(6)) },
      updatedAt: typeof json?.date === 'string' ? json.date : new Date().toISOString(),
      source: 'fxratesapi',
    };
  } catch {
    return null;
  }
}

@Controller('fx-rates')
export class FxController {
  private cache: CacheEntry | null = null;
  private inFlight: Promise<FxRates | null> | null = null;

  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  private async fetchLiveRates(): Promise<FxRates | null> {
    const live = (await fetchCoinbaseRates()) ?? (await fetchFxRatesApi());
    if (!live) return null;
    this.cache = { data: live, expiresAt: Date.now() + L1_TTL_MS };
    await this.redis.setJson(REDIS_FX_KEY, live, REDIS_FX_TTL_SEC);
    return live;
  }

  @Public()
  @Get()
  async getRates(): Promise<{ data: FxRates }> {
    const now = Date.now();
    if (this.cache && now < this.cache.expiresAt) {
      return { data: this.cache.data };
    }

    const fromRedis = await this.redis.getJson<FxRates>(REDIS_FX_KEY);
    if (fromRedis) {
      this.cache = { data: fromRedis, expiresAt: Date.now() + L1_TTL_MS };
      return { data: fromRedis };
    }

    if (!this.inFlight) {
      this.inFlight = this.fetchLiveRates().finally(() => {
        this.inFlight = null;
      });
    }

    const live = await this.inFlight;
    if (live) {
      return { data: live };
    }

    const fallback: FxRates = this.cache?.data ?? DEFAULT_FX_RATES;
    this.cache = { data: fallback, expiresAt: Date.now() + L1_TTL_MS };
    return { data: fallback };
  }
}

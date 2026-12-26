import { getServerEnv } from "@/lib/env";

export interface FinnhubQuote {
  symbol: string;
  price: number;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  asOf: string;
  currency: "USD";
  isDelayed: boolean;
  provider: "finnhub";
}

export interface FinnhubProfile {
  symbol: string;
  name: string | null;
  logoUrl: string | null;
  exchange: string | null;
  currency: "USD";
  finnhubIndustry: string | null;
}

export interface FinnhubQuoteResult {
  quote: FinnhubQuote | null;
  configured: boolean;
  rateLimited: boolean;
  error?: string;
}

interface FinnhubQuoteApiPayload {
  c?: number; // Current price
  d?: number | null; // Change
  dp?: number | null; // Percent change
  pc?: number; // Previous close
  t?: number; // Unix timestamp (seconds)
}

interface FinnhubProfileApiPayload {
  name?: string;
  logo?: string;
  exchange?: string;
  finnhubIndustry?: string;
  ticker?: string;
}

const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";
const REQUEST_TIMEOUT_MS = 8000;

export function isFinnhubConfigured(): boolean {
  try {
    const { FINNHUB_API_KEY } = getServerEnv();
    return Boolean(FINNHUB_API_KEY && FINNHUB_API_KEY.trim().length > 0);
  } catch {
    return false;
  }
}

export async function fetchFinnhubQuote(symbol: string): Promise<FinnhubQuoteResult> {
  let apiKey: string | undefined;
  try {
    apiKey = getServerEnv().FINNHUB_API_KEY;
  } catch {
    apiKey = undefined;
  }
  if (!apiKey) {
    return {
      quote: null,
      configured: false,
      rateLimited: false,
      error: "FINNHUB_API_KEY is not configured",
    };
  }

  const normalized = symbol.trim().toUpperCase();
  if (!normalized) {
    return { quote: null, configured: true, rateLimited: false, error: "Empty symbol" };
  }

  try {
    const url = `${FINNHUB_BASE_URL}/quote?symbol=${encodeURIComponent(normalized)}&token=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });

    if (response.status === 429) {
      return {
        quote: null,
        configured: true,
        rateLimited: true,
        error: "Finnhub rate limit exceeded (429)",
      };
    }

    if (!response.ok) {
      return {
        quote: null,
        configured: true,
        rateLimited: false,
        error: `Finnhub HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as FinnhubQuoteApiPayload;
    const price = typeof data.c === "number" && Number.isFinite(data.c) ? data.c : 0;
    if (price <= 0) {
      return {
        quote: null,
        configured: true,
        rateLimited: false,
        error: `No valid Finnhub quote for ${normalized}`,
      };
    }

    const previousClose =
      typeof data.pc === "number" && Number.isFinite(data.pc) && data.pc > 0 ? data.pc : null;
    const change =
      typeof data.d === "number" && Number.isFinite(data.d)
        ? data.d
        : previousClose !== null
          ? price - previousClose
          : null;
    const changePercent =
      typeof data.dp === "number" && Number.isFinite(data.dp)
        ? data.dp
        : previousClose !== null && previousClose > 0
          ? ((price - previousClose) / previousClose) * 100
          : null;

    const asOf =
      typeof data.t === "number" && Number.isFinite(data.t) && data.t > 0
        ? new Date(data.t * 1000).toISOString()
        : new Date().toISOString();

    return {
      quote: {
        symbol: normalized,
        price,
        previousClose,
        change,
        changePercent,
        asOf,
        currency: "USD",
        isDelayed: false,
        provider: "finnhub",
      },
      configured: true,
      rateLimited: false,
    };
  } catch (err) {
    return {
      quote: null,
      configured: true,
      rateLimited: false,
      error: err instanceof Error ? err.message : "Finnhub request failed",
    };
  }
}

export async function fetchFinnhubProfile(symbol: string): Promise<FinnhubProfile | null> {
  const { FINNHUB_API_KEY } = getServerEnv();
  if (!FINNHUB_API_KEY) {
    return null;
  }

  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;

  try {
    const url = `${FINNHUB_BASE_URL}/stock/profile2?symbol=${encodeURIComponent(normalized)}&token=${encodeURIComponent(FINNHUB_API_KEY)}`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as FinnhubProfileApiPayload;
    if (!data || (!data.name && !data.logo && !data.ticker)) {
      return null;
    }

    return {
      symbol: normalized,
      name: data.name?.trim() || null,
      logoUrl: data.logo?.trim() || null,
      exchange: data.exchange?.trim() || null,
      currency: "USD",
      finnhubIndustry: data.finnhubIndustry?.trim() || null,
    };
  } catch {
    return null;
  }
}

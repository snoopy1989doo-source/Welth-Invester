import type { CurrencyCode, PriceProvider } from "@/types/database";

export type Timeframe = "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";

export const VALID_TIMEFRAMES: readonly Timeframe[] = [
  "1W",
  "1M",
  "3M",
  "6M",
  "1Y",
  "ALL",
] as const;

export interface YahooQuote {
  symbol: string;
  price: number;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  currency: CurrencyCode;
  asOf: string;
  isDelayed: boolean;
  provider: "yahoo";
  shortName?: string | null;
  exchange?: string | null;
}

export interface HistoryBar {
  time: string; // YYYY-MM-DD
  open: number | null;
  high: number | null;
  low: number | null;
  close: number;
  currency: CurrencyCode;
  provider: Exclude<PriceProvider, "manual">;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        currency?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketTime?: number;
        exchangeName?: string;
        shortName?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
        }>;
      };
    }>;
    error?: { code?: string; description?: string } | null;
  };
}

const YAHOO_HOSTS = [
  "https://query1.finance.yahoo.com",
  "https://query2.finance.yahoo.com",
] as const;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const REQUEST_TIMEOUT_MS = 10000;

function inferCurrency(symbol: string, rawCurrency?: string): CurrencyCode {
  const upperSymbol = symbol.trim().toUpperCase();
  if (upperSymbol === "USDTHB=X" || upperSymbol.endsWith(".BK")) {
    return "THB";
  }
  if (rawCurrency?.toUpperCase() === "THB") {
    return "THB";
  }
  return "USD";
}

async function fetchYahooChartJson(
  symbol: string,
  range: string,
  interval: string
): Promise<YahooChartResponse | null> {
  const encoded = encodeURIComponent(symbol.trim());

  for (const host of YAHOO_HOSTS) {
    try {
      const url = `${host}/v8/finance/chart/${encoded}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&includePrePost=false`;
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        continue;
      }

      const payload = (await response.json()) as YahooChartResponse;
      if (payload.chart?.result && payload.chart.result.length > 0) {
        return payload;
      }
    } catch {
      // Try next Yahoo host
    }
  }

  return null;
}

async function fetchFallbackUsdThbQuote(): Promise<YahooQuote | null> {
  try {
    const response = await fetch("https://open.er-api.com/v6/latest/USD", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      rates?: { THB?: number };
      time_last_update_unix?: number;
    };
    const rate = data.rates?.THB;
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      return null;
    }
    const asOf =
      typeof data.time_last_update_unix === "number" && data.time_last_update_unix > 0
        ? new Date(data.time_last_update_unix * 1000).toISOString()
        : new Date().toISOString();

    return {
      symbol: "USDTHB=X",
      price: rate,
      previousClose: null,
      change: null,
      changePercent: null,
      currency: "THB",
      asOf,
      isDelayed: true,
      provider: "yahoo",
      shortName: "USD/THB",
      exchange: "FX",
    };
  } catch {
    return null;
  }
}

export async function fetchYahooQuote(symbol: string): Promise<YahooQuote | null> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;

  const payload = await fetchYahooChartJson(normalized, "5d", "1d");
  const result = payload?.chart?.result?.[0];
  const meta = result?.meta;
  if (!meta) {
    if (normalized === "USDTHB=X") {
      return fetchFallbackUsdThbQuote();
    }
    return null;
  }

  let price =
    typeof meta.regularMarketPrice === "number" && Number.isFinite(meta.regularMarketPrice)
      ? meta.regularMarketPrice
      : null;

  const closes = result.indicators?.quote?.[0]?.close ?? [];
  if (price === null || price <= 0) {
    for (let i = closes.length - 1; i >= 0; i -= 1) {
      const candidate = closes[i];
      if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
        price = candidate;
        break;
      }
    }
  }

  if (price === null || price <= 0) {
    return null;
  }

  const previousCloseRaw = meta.chartPreviousClose ?? meta.previousClose ?? null;
  const previousClose =
    typeof previousCloseRaw === "number" &&
    Number.isFinite(previousCloseRaw) &&
    previousCloseRaw > 0
      ? previousCloseRaw
      : null;

  const change = previousClose !== null ? price - previousClose : null;
  const changePercent =
    previousClose !== null && previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : null;

  const asOf =
    typeof meta.regularMarketTime === "number" &&
    Number.isFinite(meta.regularMarketTime) &&
    meta.regularMarketTime > 0
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString();

  return {
    symbol: normalized,
    price,
    previousClose,
    change,
    changePercent,
    currency: inferCurrency(normalized, meta.currency),
    asOf,
    isDelayed: true,
    provider: "yahoo",
    shortName: meta.shortName ?? null,
    exchange: meta.exchangeName ?? null,
  };
}

function timeframeToYahooRange(timeframe: Timeframe): string {
  switch (timeframe) {
    case "1W":
      return "1mo"; // Fetch 1mo then slice to last 7 calendar days so weekends/holidays still have bars
    case "1M":
      return "1mo";
    case "3M":
      return "3mo";
    case "6M":
      return "6mo";
    case "1Y":
      return "1y";
    case "ALL":
      return "max";
  }
}

export function getTimeframeStartDate(timeframe: Timeframe, now = new Date()): string | null {
  const date = new Date(now);
  switch (timeframe) {
    case "1W":
      date.setUTCDate(date.getUTCDate() - 7);
      return date.toISOString().slice(0, 10);
    case "1M":
      date.setUTCMonth(date.getUTCMonth() - 1);
      return date.toISOString().slice(0, 10);
    case "3M":
      date.setUTCMonth(date.getUTCMonth() - 3);
      return date.toISOString().slice(0, 10);
    case "6M":
      date.setUTCMonth(date.getUTCMonth() - 6);
      return date.toISOString().slice(0, 10);
    case "1Y":
      date.setUTCFullYear(date.getUTCFullYear() - 1);
      return date.toISOString().slice(0, 10);
    case "ALL":
      return null;
  }
}

export async function fetchYahooHistory(
  symbol: string,
  timeframe: Timeframe
): Promise<HistoryBar[]> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return [];

  const range = timeframeToYahooRange(timeframe);
  let payload = await fetchYahooChartJson(normalized, range, "1d");

  if (!payload && timeframe === "ALL") {
    payload = await fetchYahooChartJson(normalized, "5y", "1d");
  }

  const result = payload?.chart?.result?.[0];
  if (!result?.timestamp || !result.indicators?.quote?.[0]) {
    return [];
  }

  const currency = inferCurrency(normalized, result.meta?.currency);
  const timestamps = result.timestamp;
  const quoteSeries = result.indicators.quote[0];
  const opens = quoteSeries.open ?? [];
  const highs = quoteSeries.high ?? [];
  const lows = quoteSeries.low ?? [];
  const closes = quoteSeries.close ?? [];

  const deduped = new Map<string, HistoryBar>();

  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = timestamps[i];
    const close = closes[i];
    if (
      typeof ts !== "number" ||
      !Number.isFinite(ts) ||
      typeof close !== "number" ||
      !Number.isFinite(close) ||
      close <= 0
    ) {
      continue;
    }

    const time = new Date(ts * 1000).toISOString().slice(0, 10);
    const open =
      typeof opens[i] === "number" && Number.isFinite(opens[i]) && (opens[i] as number) > 0
        ? (opens[i] as number)
        : null;
    const high =
      typeof highs[i] === "number" && Number.isFinite(highs[i]) && (highs[i] as number) > 0
        ? (highs[i] as number)
        : null;
    const low =
      typeof lows[i] === "number" && Number.isFinite(lows[i]) && (lows[i] as number) > 0
        ? (lows[i] as number)
        : null;

    deduped.set(time, {
      time,
      open,
      high,
      low,
      close,
      currency,
      provider: "yahoo",
    });
  }

  let bars = Array.from(deduped.values()).sort((a, b) => a.time.localeCompare(b.time));

  if (timeframe === "1W" && bars.length > 0) {
    const startDate = getTimeframeStartDate("1W");
    if (startDate) {
      const filtered = bars.filter((bar) => bar.time >= startDate);
      bars = filtered.length >= 2 ? filtered : bars.slice(-5);
    }
  }

  return bars;
}

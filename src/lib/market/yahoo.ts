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

const REQUEST_TIMEOUT_MS = 4500;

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

function parseLooseNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[,+%$]/g, "").trim();
  if (!cleaned || cleaned === "N/D" || cleaned === "N/A") return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function toCnbcSymbol(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  if (upper === "^GSPC") return ".SPX";
  if (upper === "^IXIC") return ".IXIC";
  if (upper === "USDTHB=X") return "THB=";
  return upper;
}

function toStooqSymbol(symbol: string): string {
  const lower = symbol.trim().toLowerCase();
  if (lower === "^gspc") return "^spx";
  if (lower === "^ixic") return "^ndq";
  if (lower === "usdthb=x") return "usdthb";
  if (lower.includes(".") || lower.startsWith("^")) return lower;
  return `${lower}.us`;
}

export async function fetchCnbcQuote(symbol: string): Promise<YahooQuote | null> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized || normalized.endsWith(".BK")) return null;

  const cnbcSym = toCnbcSymbol(normalized);
  try {
    const url = `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(cnbcSym)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      FormattedQuoteResult?: {
        FormattedQuote?: Array<{
          last?: string;
          previous_day_closing?: string;
          change?: string;
          change_pct?: string;
          last_time?: string;
          shortName?: string;
          name?: string;
          exchange?: string;
          currencyCode?: string;
        }>;
      };
    };

    const q = payload.FormattedQuoteResult?.FormattedQuote?.[0];
    if (!q) return null;

    const price = parseLooseNumber(q.last);
    if (price === null || price <= 0) return null;

    const previousClose = parseLooseNumber(q.previous_day_closing);
    const parsedChange = parseLooseNumber(q.change);
    const parsedChangePct = parseLooseNumber(q.change_pct);

    const change =
      parsedChange !== null
        ? parsedChange
        : previousClose !== null && previousClose > 0
          ? price - previousClose
          : null;
    const changePercent =
      parsedChangePct !== null
        ? parsedChangePct
        : previousClose !== null && previousClose > 0
          ? ((price - previousClose) / previousClose) * 100
          : null;

    let asOf = new Date().toISOString();
    if (q.last_time) {
      const parsedDate = new Date(q.last_time);
      if (!Number.isNaN(parsedDate.getTime())) {
        asOf = parsedDate.toISOString();
      }
    }

    return {
      symbol: normalized,
      price,
      previousClose: previousClose !== null && previousClose > 0 ? previousClose : null,
      change,
      changePercent,
      currency: inferCurrency(normalized, q.currencyCode),
      asOf,
      isDelayed: true,
      provider: "yahoo",
      shortName: q.shortName ?? q.name ?? null,
      exchange: q.exchange ?? null,
    };
  } catch {
    return null;
  }
}

export async function fetchStooqQuote(symbol: string): Promise<YahooQuote | null> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized || normalized.endsWith(".BK")) return null;

  const stooqSym = toStooqSymbol(normalized);
  try {
    const url = `https://stooq.com/q/l/?s=${encodeURIComponent(stooqSym)}&f=sd2t2ohlcv&h&e=csv`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/csv,text/plain,*/*",
      },
    });
    if (!response.ok) return null;

    const text = (await response.text()).trim();
    if (!text || text.startsWith("<")) return null;

    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return null;

    // Header: Symbol,Date,Time,Open,High,Low,Close,Volume
    const cols = lines[1].split(",");
    if (cols.length < 7) return null;

    const dateStr = cols[1]?.trim();
    const open = parseLooseNumber(cols[3]);
    const close = parseLooseNumber(cols[6]);
    if (close === null || close <= 0) return null;

    const asOf =
      dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
        ? new Date(`${dateStr}T21:00:00Z`).toISOString()
        : new Date().toISOString();

    return {
      symbol: normalized,
      price: close,
      previousClose: open !== null && open > 0 ? open : null,
      change: open !== null && open > 0 ? close - open : null,
      changePercent: open !== null && open > 0 ? ((close - open) / open) * 100 : null,
      currency: inferCurrency(normalized),
      asOf,
      isDelayed: true,
      provider: "yahoo",
    };
  } catch {
    return null;
  }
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
      return (await fetchFallbackUsdThbQuote()) ?? (await fetchCnbcQuote(normalized));
    }
    return (await fetchCnbcQuote(normalized)) ?? (await fetchStooqQuote(normalized));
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
    if (normalized === "USDTHB=X") {
      return (await fetchFallbackUsdThbQuote()) ?? (await fetchCnbcQuote(normalized));
    }
    return (await fetchCnbcQuote(normalized)) ?? (await fetchStooqQuote(normalized));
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

function formatCnbcTimestamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}000000`;
}

export async function fetchCnbcHistory(
  symbol: string,
  timeframe: Timeframe
): Promise<HistoryBar[]> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized || normalized.endsWith(".BK")) return [];

  const now = new Date();
  const startDateStr = getTimeframeStartDate(timeframe, now);
  const startDate = startDateStr
    ? new Date(`${startDateStr}T00:00:00Z`)
    : new Date(Date.UTC(now.getUTCFullYear() - 5, now.getUTCMonth(), now.getUTCDate()));
  // Pad 14 days earlier for 1W so weekends/holidays still yield enough bars
  if (timeframe === "1W") {
    startDate.setUTCDate(startDate.getUTCDate() - 14);
  }

  const cnbcSym = toCnbcSymbol(normalized);
  const startStamp = formatCnbcTimestamp(startDate);
  const endStamp = formatCnbcTimestamp(new Date(now.getTime() + 24 * 60 * 60 * 1000));

  try {
    const url = `https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(cnbcSym)}/1D/${startStamp}/${endStamp}/adjusted/EST5EDT.json`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!response.ok) return [];

    const payload = (await response.json()) as {
      barData?: {
        priceBars?: Array<{
          open?: string | number;
          high?: string | number;
          low?: string | number;
          close?: string | number;
          tradeTime?: string;
        }>;
      };
    };

    const rawBars = payload.barData?.priceBars ?? [];
    if (rawBars.length === 0) return [];

    const currency = inferCurrency(normalized);
    const deduped = new Map<string, HistoryBar>();

    for (const item of rawBars) {
      const close = parseLooseNumber(item.close);
      if (close === null || close <= 0 || !item.tradeTime || item.tradeTime.length < 8) {
        continue;
      }
      const time = `${item.tradeTime.slice(0, 4)}-${item.tradeTime.slice(4, 6)}-${item.tradeTime.slice(6, 8)}`;
      const open = parseLooseNumber(item.open);
      const high = parseLooseNumber(item.high);
      const low = parseLooseNumber(item.low);

      deduped.set(time, {
        time,
        open: open !== null && open > 0 ? open : null,
        high: high !== null && high > 0 ? high : null,
        low: low !== null && low > 0 ? low : null,
        close,
        currency,
        provider: "yahoo",
      });
    }

    let bars = Array.from(deduped.values()).sort((a, b) => a.time.localeCompare(b.time));
    if (timeframe === "1W" && bars.length > 0 && startDateStr) {
      const filtered = bars.filter((bar) => bar.time >= startDateStr);
      bars = filtered.length >= 2 ? filtered : bars.slice(-5);
    }
    return bars;
  } catch {
    return [];
  }
}

export async function fetchStooqHistory(
  symbol: string,
  timeframe: Timeframe
): Promise<HistoryBar[]> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized || normalized.endsWith(".BK")) return [];

  const stooqSym = toStooqSymbol(normalized);
  try {
    const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(stooqSym)}&i=d`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/csv,text/plain,*/*",
      },
    });
    if (!response.ok) return [];

    const text = (await response.text()).trim();
    if (!text || text.startsWith("<")) return [];

    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return [];

    const startDateStr = getTimeframeStartDate(timeframe);
    const currency = inferCurrency(normalized);
    const deduped = new Map<string, HistoryBar>();

    // Header: Date,Open,High,Low,Close,Volume
    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i].split(",");
      if (cols.length < 5) continue;
      const time = cols[0]?.trim();
      if (!time || !/^\d{4}-\d{2}-\d{2}$/.test(time)) continue;
      const close = parseLooseNumber(cols[4]);
      if (close === null || close <= 0) continue;

      const open = parseLooseNumber(cols[1]);
      const high = parseLooseNumber(cols[2]);
      const low = parseLooseNumber(cols[3]);

      deduped.set(time, {
        time,
        open: open !== null && open > 0 ? open : null,
        high: high !== null && high > 0 ? high : null,
        low: low !== null && low > 0 ? low : null,
        close,
        currency,
        provider: "yahoo",
      });
    }

    let bars = Array.from(deduped.values()).sort((a, b) => a.time.localeCompare(b.time));
    if (startDateStr && bars.length > 0) {
      const filtered = bars.filter((bar) => bar.time >= startDateStr);
      bars = filtered.length >= 2 ? filtered : bars.slice(-5);
    }
    return bars;
  } catch {
    return [];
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
    const cnbcBars = await fetchCnbcHistory(normalized, timeframe);
    if (cnbcBars.length > 0) return cnbcBars;
    return fetchStooqHistory(normalized, timeframe);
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

  if (bars.length === 0) {
    const cnbcBars = await fetchCnbcHistory(normalized, timeframe);
    if (cnbcBars.length > 0) return cnbcBars;
    return fetchStooqHistory(normalized, timeframe);
  }

  return bars;
}

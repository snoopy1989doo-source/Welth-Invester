import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv, getServerEnv, isSupabaseConfigured } from "@/lib/env";
import type { CurrencyCode, Database, PriceProvider } from "@/types/database";
import {
  fetchFinnhubProfile,
  fetchFinnhubQuote,
  isFinnhubConfigured,
  type FinnhubProfile,
} from "./finnhub";
import {
  fetchGtaGoldPrices,
  GTA_BAR_BUY_SYMBOL,
  GTA_ORNAMENT_BUY_SYMBOL,
} from "./gta-gold";
import {
  fetchYahooHistory,
  fetchYahooQuote,
  getTimeframeStartDate,
  type HistoryBar,
  type Timeframe,
} from "./yahoo";

export type MarketProvider = Exclude<PriceProvider, "manual">;

export interface MarketQuoteDTO {
  symbol: string;
  provider: MarketProvider;
  price: number;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  currency: CurrencyCode;
  asOf: string;
  fetchedAt: string;
  isDelayed: boolean;
  status: "ok" | "stale" | "error";
  errorMessage: string | null;
  logoUrl?: string | null;
}

export interface ProviderStatusDTO {
  provider: MarketProvider;
  configured: boolean;
  status: "ok" | "degraded" | "stale" | "error" | "unconfigured";
  lastFetchedAt: string | null;
  message?: string;
}

export interface MarketHistoryDTO {
  symbol: string;
  timeframe: Timeframe;
  currency: CurrencyCode;
  provider: MarketProvider;
  bars: Array<{
    time: string;
    open: number | null;
    high: number | null;
    low: number | null;
    close: number;
  }>;
  fromCache: boolean;
  fetchedAt: string;
}

export const CORE_MARKET_SYMBOLS = [
  "USDTHB=X",
  "^GSPC",
  "^IXIC",
  GTA_BAR_BUY_SYMBOL,
  GTA_ORNAMENT_BUY_SYMBOL,
] as const;

const YAHOO_ONLY_SYMBOLS = new Set([
  "USDTHB=X",
  "^GSPC",
  "^IXIC",
  "GC=F",
  "SI=F",
]);

const GTA_SYMBOLS = new Set([GTA_BAR_BUY_SYMBOL, GTA_ORNAMENT_BUY_SYMBOL]);

export type MarketPriceRow = Database["public"]["Tables"]["market_prices"]["Row"];

const MEMORY_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const DB_FRESH_TTL_MS = 15 * 60 * 1000; // 15 minutes

const memoryPriceCache = new Map<string, { row: MarketPriceRow; expiresAt: number }>();
const inFlightPriceFetches = new Map<string, Promise<MarketPriceRow | null>>();
let inFlightGtaFetch: Promise<Awaited<ReturnType<typeof fetchGtaGoldPrices>>> | null = null;

function quoteDTOToRow(dto: MarketQuoteDTO): MarketPriceRow {
  return {
    id: `mem:${dto.symbol}:${dto.provider}`,
    symbol: dto.symbol,
    provider: dto.provider,
    price: dto.price.toFixed(8),
    previous_close: dto.previousClose !== null ? dto.previousClose.toFixed(8) : null,
    currency: dto.currency,
    as_of: dto.asOf,
    fetched_at: dto.fetchedAt,
    is_delayed: dto.isDelayed,
    status: dto.status,
    error_message: dto.errorMessage,
  };
}

function setMemoryCachedRow(row: MarketPriceRow, ttlMs = MEMORY_CACHE_TTL_MS): void {
  const sym = row.symbol.trim().toUpperCase();
  memoryPriceCache.set(sym, {
    row: { ...row, symbol: sym },
    expiresAt: Date.now() + ttlMs,
  });
}

function getMemoryCachedRow(symbol: string, now = Date.now()): MarketPriceRow | null {
  const entry = memoryPriceCache.get(symbol.trim().toUpperCase());
  if (!entry) return null;
  if (entry.expiresAt <= now) return null;
  return entry.row;
}

function getGtaGoldDeduplicated(): Promise<Awaited<ReturnType<typeof fetchGtaGoldPrices>>> {
  if (!inFlightGtaFetch) {
    inFlightGtaFetch = fetchGtaGoldPrices().finally(() => {
      inFlightGtaFetch = null;
    });
  }
  return inFlightGtaFetch;
}

export function createSupabaseAdminClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured()) return null;
  try {
    const { SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();
    if (!SUPABASE_SERVICE_ROLE_KEY) return null;
    const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();

    return createClient<Database>(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch {
    return null;
  }
}

function rowToQuoteDTO(row: MarketPriceRow): MarketQuoteDTO {
  const price = Number(row.price);
  const previousClose = row.previous_close !== null ? Number(row.previous_close) : null;
  const change =
    previousClose !== null && Number.isFinite(previousClose) ? price - previousClose : null;
  const changePercent =
    previousClose !== null && Number.isFinite(previousClose) && previousClose > 0
      ? ((price - previousClose) / previousClose) * 100
      : null;

  return {
    symbol: row.symbol,
    provider: row.provider,
    price,
    previousClose,
    change,
    changePercent,
    currency: row.currency,
    asOf: row.as_of,
    fetchedAt: row.fetched_at,
    isDelayed: row.is_delayed,
    status: row.status,
    errorMessage: row.error_message,
  };
}

function pickBestCachedRow(rows: MarketPriceRow[]): Map<string, MarketPriceRow> {
  const bySymbol = new Map<string, MarketPriceRow>();
  for (const row of rows) {
    const existing = bySymbol.get(row.symbol);
    if (!existing) {
      bySymbol.set(row.symbol, row);
      continue;
    }
    // Prefer "ok" over "stale"/"error", then prefer more recently fetched
    const existingScore = existing.status === "ok" ? 2 : existing.status === "stale" ? 1 : 0;
    const candidateScore = row.status === "ok" ? 2 : row.status === "stale" ? 1 : 0;
    if (
      candidateScore > existingScore ||
      (candidateScore === existingScore &&
        new Date(row.fetched_at).getTime() > new Date(existing.fetched_at).getTime())
    ) {
      bySymbol.set(row.symbol, row);
    }
  }
  return bySymbol;
}

export async function getCachedPrices(
  symbols?: string[],
  readClient?: SupabaseClient<Database>
): Promise<{ quotes: Record<string, MarketQuoteDTO>; rawRows: MarketPriceRow[] }> {
  const client = readClient ?? createSupabaseAdminClient();
  if (!client) {
    return { quotes: {}, rawRows: [] };
  }

  let query = client.from("market_prices").select("*");
  if (symbols && symbols.length > 0) {
    const normalized = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
    if (normalized.length > 0) {
      query = query.in("symbol", normalized);
    }
  }

  const { data, error } = await query;
  if (error || !data) {
    return { quotes: {}, rawRows: [] };
  }

  const best = pickBestCachedRow(data);
  const quotes: Record<string, MarketQuoteDTO> = {};
  for (const [symbol, row] of best.entries()) {
    quotes[symbol] = rowToQuoteDTO(row);
  }

  return { quotes, rawRows: data };
}

async function upsertMarketPrice(
  admin: SupabaseClient<Database> | null,
  quote: MarketQuoteDTO
): Promise<void> {
  if (!admin) return;
  try {
    await admin.from("market_prices").upsert(
      {
        symbol: quote.symbol,
        provider: quote.provider,
        price: quote.price.toFixed(8),
        previous_close: quote.previousClose !== null ? quote.previousClose.toFixed(8) : null,
        currency: quote.currency,
        as_of: quote.asOf,
        is_delayed: quote.isDelayed,
        status: quote.status,
        error_message: quote.errorMessage,
      },
      { onConflict: "symbol,provider" }
    );
  } catch {
    // Gracefully skip DB cache write if service-role write fails; live quote is still returned in JSON
  }
}

async function markCachedRowStale(
  admin: SupabaseClient<Database> | null,
  cached: MarketPriceRow,
  errorMessage: string
): Promise<MarketQuoteDTO> {
  const nowIso = new Date().toISOString();
  if (admin) {
    await admin
      .from("market_prices")
      .update({
        status: "stale",
        error_message: errorMessage,
      })
      .eq("id", cached.id);
  }

  const dto = rowToQuoteDTO(cached);
  return {
    ...dto,
    status: "stale",
    errorMessage,
    fetchedAt: nowIso,
  };
}

export function computeProviderStatuses(
  rows: MarketPriceRow[],
  finnhubRateLimited = false
): ProviderStatusDTO[] {
  const providers: MarketProvider[] = ["finnhub", "yahoo", "gta_th"];
  const finnhubConfigured = isFinnhubConfigured();

  return providers.map((provider) => {
    const providerRows = rows.filter((r) => r.provider === provider);
    const latest = providerRows.reduce<string | null>((acc, r) => {
      if (!acc) return r.fetched_at;
      return new Date(r.fetched_at).getTime() > new Date(acc).getTime() ? r.fetched_at : acc;
    }, null);

    if (provider === "finnhub" && !finnhubConfigured) {
      return {
        provider,
        configured: false,
        status: "unconfigured",
        lastFetchedAt: latest,
        message: "FINNHUB_API_KEY not set — falling back to Yahoo Finance",
      };
    }

    if (provider === "finnhub" && finnhubRateLimited) {
      return {
        provider,
        configured: true,
        status: "degraded",
        lastFetchedAt: latest,
        message: "Rate limited — using Yahoo Finance fallback",
      };
    }

    if (providerRows.length === 0) {
      return {
        provider,
        configured: true,
        status: "ok",
        lastFetchedAt: null,
        message: "Ready",
      };
    }

    const hasOk = providerRows.some((r) => r.status === "ok");
    const hasStale = providerRows.some((r) => r.status === "stale");
    const hasError = providerRows.some((r) => r.status === "error");

    if (hasOk && !hasStale && !hasError) {
      return { provider, configured: true, status: "ok", lastFetchedAt: latest };
    }
    if (hasOk && (hasStale || hasError)) {
      return {
        provider,
        configured: true,
        status: "degraded",
        lastFetchedAt: latest,
        message: "Some symbols using cached fallback",
      };
    }
    if (hasStale) {
      return {
        provider,
        configured: true,
        status: "stale",
        lastFetchedAt: latest,
        message: providerRows.find((r) => r.error_message)?.error_message ?? "Using stale cache",
      };
    }
    return {
      provider,
      configured: true,
      status: "error",
      lastFetchedAt: latest,
      message: providerRows.find((r) => r.error_message)?.error_message ?? "Upstream unavailable",
    };
  });
}

export async function refreshMarketPrices(options: {
  symbols: string[];
  force?: boolean;
  ttlMinutes?: number;
  readClient?: SupabaseClient<Database>;
}): Promise<{
  quotes: Record<string, MarketQuoteDTO>;
  list: MarketQuoteDTO[];
  providers: ProviderStatusDTO[];
  fetchedAt: string;
}> {
  const uniqueSymbols = Array.from(
    new Set(options.symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  const ttlMs = Math.max(1, options.ttlMinutes ?? 5) * 60 * 1000;
  const minCooldownMs = 30 * 1000; // Protect upstream APIs from accidental rapid-fire loops
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const admin = createSupabaseAdminClient();
  const { rawRows } = await getCachedPrices(uniqueSymbols, options.readClient ?? admin ?? undefined);
  const cachedBySymbol = pickBestCachedRow(rawRows);

  const resultQuotes: Record<string, MarketQuoteDTO> = {};
  const symbolsToFetch: string[] = [];

  for (const symbol of uniqueSymbols) {
    const memCached = getMemoryCachedRow(symbol, now);
    const dbCached = cachedBySymbol.get(symbol);
    const cached = memCached ?? dbCached;
    if (cached) {
      const ageMs = now - new Date(cached.fetched_at).getTime();
      const withinTtl = !options.force && cached.status === "ok" && ageMs < ttlMs;
      const withinCooldown = options.force && cached.status === "ok" && ageMs < minCooldownMs;
      if (withinTtl || withinCooldown) {
        resultQuotes[symbol] = rowToQuoteDTO(cached);
        continue;
      }
    }
    symbolsToFetch.push(symbol);
  }

  let finnhubRateLimited = false;

  // 1. Batch Thai Gold Association (GTA) symbols in one upstream fetch
  const gtaRequested = symbolsToFetch.filter((s) => GTA_SYMBOLS.has(s));
  if (gtaRequested.length > 0) {
    const gta = await fetchGtaGoldPrices();
    for (const sym of gtaRequested) {
      const cached = cachedBySymbol.get(sym);
      const price = sym === GTA_BAR_BUY_SYMBOL ? gta.barBuy : gta.ornamentBuy;
      if (gta.ok && price !== null) {
        const previousClose = cached ? Number(cached.price) : null;
        const change = previousClose !== null ? price - previousClose : null;
        const changePercent =
          previousClose !== null && previousClose > 0
            ? ((price - previousClose) / previousClose) * 100
            : null;
        const dto: MarketQuoteDTO = {
          symbol: sym,
          provider: "gta_th",
          price,
          previousClose,
          change,
          changePercent,
          currency: "THB",
          asOf: gta.asOf,
          fetchedAt: nowIso,
          isDelayed: false,
          status: "ok",
          errorMessage: null,
        };
        resultQuotes[sym] = dto;
        setMemoryCachedRow(quoteDTOToRow(dto));
        await upsertMarketPrice(admin, dto);
      } else if (cached) {
        resultQuotes[sym] = await markCachedRowStale(
          admin,
          cached,
          gta.error ?? "GTA feed unavailable"
        );
      }
    }
  }

  // 2. Fetch non-GTA symbols concurrently (with gentle batching)
  const equityAndFxSymbols = symbolsToFetch.filter((s) => !GTA_SYMBOLS.has(s));
  const finnhubEnabled = isFinnhubConfigured();

  await Promise.all(
    equityAndFxSymbols.map(async (symbol) => {
      const cached = cachedBySymbol.get(symbol);
      const isYahooOnly =
        YAHOO_ONLY_SYMBOLS.has(symbol) ||
        symbol.startsWith("^") ||
        symbol.includes("=") ||
        symbol.endsWith(".BK");

      // Try Finnhub first for US stocks/ETFs when configured & not rate-limited
      if (!isYahooOnly && finnhubEnabled && !finnhubRateLimited) {
        const fh = await fetchFinnhubQuote(symbol);
        if (fh.rateLimited) {
          finnhubRateLimited = true;
        }
        if (fh.quote) {
          const dto: MarketQuoteDTO = {
            symbol,
            provider: "finnhub",
            price: fh.quote.price,
            previousClose: fh.quote.previousClose,
            change: fh.quote.change,
            changePercent: fh.quote.changePercent,
            currency: "USD",
            asOf: fh.quote.asOf,
            fetchedAt: nowIso,
            isDelayed: fh.quote.isDelayed,
            status: "ok",
            errorMessage: null,
          };
          resultQuotes[symbol] = dto;
          setMemoryCachedRow(quoteDTOToRow(dto));
          await upsertMarketPrice(admin, dto);
          return;
        }
      }

      // Fallback (or primary for FX / Indices / Spot Gold-Silver) -> Yahoo Finance
      const yahoo = await fetchYahooQuote(symbol);
      if (yahoo) {
        const dto: MarketQuoteDTO = {
          symbol,
          provider: "yahoo",
          price: yahoo.price,
          previousClose: yahoo.previousClose,
          change: yahoo.change,
          changePercent: yahoo.changePercent,
          currency: yahoo.currency,
          asOf: yahoo.asOf,
          fetchedAt: nowIso,
          isDelayed: yahoo.isDelayed,
          status: "ok",
          errorMessage: null,
        };
        resultQuotes[symbol] = dto;
        setMemoryCachedRow(quoteDTOToRow(dto));
        await upsertMarketPrice(admin, dto);
        return;
      }

      // Both upstreams failed -> preserve last known cached price as stale
      if (cached) {
        resultQuotes[symbol] = await markCachedRowStale(
          admin,
          cached,
          "Market data providers unreachable; showing last cached price"
        );
      }
    })
  );

  // Re-read provider statuses from refreshed cache (or synthesize from in-memory results)
  const synthesizedRows: MarketPriceRow[] = Object.values(resultQuotes).map((q) => ({
    id: q.symbol,
    symbol: q.symbol,
    provider: q.provider,
    price: String(q.price),
    previous_close: q.previousClose !== null ? String(q.previousClose) : null,
    currency: q.currency,
    as_of: q.asOf,
    fetched_at: q.fetchedAt,
    is_delayed: q.isDelayed,
    status: q.status,
    error_message: q.errorMessage,
  }));

  const providers = computeProviderStatuses(
    synthesizedRows.length > 0 ? synthesizedRows : rawRows,
    finnhubRateLimited
  );

  return {
    quotes: resultQuotes,
    list: Object.values(resultQuotes),
    providers,
    fetchedAt: nowIso,
  };
}

async function fetchLiveRowDeduplicated(
  symbol: string,
  admin: SupabaseClient<Database> | null,
  previousRow?: MarketPriceRow
): Promise<MarketPriceRow | null> {
  const normalized = symbol.trim().toUpperCase();
  const existingPromise = inFlightPriceFetches.get(normalized);
  if (existingPromise) {
    return existingPromise;
  }

  const fetchPromise = (async (): Promise<MarketPriceRow | null> => {
    const nowIso = new Date().toISOString();

    if (GTA_SYMBOLS.has(normalized)) {
      const gta = await getGtaGoldDeduplicated();
      const price = normalized === GTA_BAR_BUY_SYMBOL ? gta.barBuy : gta.ornamentBuy;
      if (gta.ok && price !== null) {
        const previousClose = previousRow ? Number(previousRow.price) : null;
        const dto: MarketQuoteDTO = {
          symbol: normalized,
          provider: "gta_th",
          price,
          previousClose,
          change: previousClose !== null ? price - previousClose : null,
          changePercent:
            previousClose !== null && previousClose > 0
              ? ((price - previousClose) / previousClose) * 100
              : null,
          currency: "THB",
          asOf: gta.asOf,
          fetchedAt: nowIso,
          isDelayed: false,
          status: "ok",
          errorMessage: null,
        };
        const row = quoteDTOToRow(dto);
        setMemoryCachedRow(row);
        void upsertMarketPrice(admin, dto);
        return row;
      }
      return null;
    }

    const isYahooOnly =
      YAHOO_ONLY_SYMBOLS.has(normalized) ||
      normalized.startsWith("^") ||
      normalized.includes("=") ||
      normalized.endsWith(".BK");

    if (!isYahooOnly && isFinnhubConfigured()) {
      const fh = await fetchFinnhubQuote(normalized);
      if (fh.quote) {
        const dto: MarketQuoteDTO = {
          symbol: normalized,
          provider: "finnhub",
          price: fh.quote.price,
          previousClose: fh.quote.previousClose,
          change: fh.quote.change,
          changePercent: fh.quote.changePercent,
          currency: "USD",
          asOf: fh.quote.asOf,
          fetchedAt: nowIso,
          isDelayed: fh.quote.isDelayed,
          status: "ok",
          errorMessage: null,
        };
        const row = quoteDTOToRow(dto);
        setMemoryCachedRow(row);
        void upsertMarketPrice(admin, dto);
        return row;
      }
    }

    const yahoo = await fetchYahooQuote(normalized);
    if (yahoo) {
      const dto: MarketQuoteDTO = {
        symbol: normalized,
        provider: "yahoo",
        price: yahoo.price,
        previousClose: yahoo.previousClose,
        change: yahoo.change,
        changePercent: yahoo.changePercent,
        currency: yahoo.currency,
        asOf: yahoo.asOf,
        fetchedAt: nowIso,
        isDelayed: yahoo.isDelayed,
        status: "ok",
        errorMessage: null,
      };
      const row = quoteDTOToRow(dto);
      setMemoryCachedRow(row);
      void upsertMarketPrice(admin, dto);
      return row;
    }

    return null;
  })().finally(() => {
    inFlightPriceFetches.delete(normalized);
  });

  inFlightPriceFetches.set(normalized, fetchPromise);
  return fetchPromise;
}

/**
 * Server Component helper: resolves live market prices for `symbols` (always including `USDTHB=X`).
 * Uses 5-minute in-memory TTL cache + fresh DB rows (<15 min) + in-flight request deduplication.
 * Works cleanly even when `SUPABASE_SERVICE_ROLE_KEY` is not set (never falls back to cost_fallback
 * when upstream providers are reachable).
 */
export async function resolveLiveMarketPrices(
  symbols: string[],
  dbRows: MarketPriceRow[] = []
): Promise<MarketPriceRow[]> {
  const uniqueSymbols = Array.from(
    new Set(["USDTHB=X", ...symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)])
  );

  const now = Date.now();
  const dbBySymbol = pickBestCachedRow(dbRows);
  const resolved = new Map<string, MarketPriceRow>();

  // Preserve any extra rows from dbRows that weren't explicitly requested
  for (const [sym, row] of dbBySymbol.entries()) {
    resolved.set(sym, row);
  }

  const symbolsToFetch: string[] = [];

  for (const symbol of uniqueSymbols) {
    // 1. Check 5-minute server-side in-memory cache first (<1ms)
    const memRow = getMemoryCachedRow(symbol, now);
    if (memRow && memRow.status === "ok") {
      resolved.set(symbol, memRow);
      continue;
    }

    // 2. Check DB cache if fresh within 15 minutes
    const dbRow = dbBySymbol.get(symbol);
    if (
      dbRow &&
      dbRow.status === "ok" &&
      now - new Date(dbRow.fetched_at).getTime() < DB_FRESH_TTL_MS
    ) {
      setMemoryCachedRow(dbRow);
      resolved.set(symbol, dbRow);
      continue;
    }

    symbolsToFetch.push(symbol);
  }

  if (symbolsToFetch.length > 0) {
    const admin = createSupabaseAdminClient();
    const settled = await Promise.allSettled(
      symbolsToFetch.map((symbol) =>
        fetchLiveRowDeduplicated(symbol, admin, dbBySymbol.get(symbol))
      )
    );

    settled.forEach((result, idx) => {
      const symbol = symbolsToFetch[idx];
      if (result.status === "fulfilled" && result.value) {
        resolved.set(symbol, result.value);
      } else {
        // Preserve any stale memory/DB row rather than dropping last known price
        const staleMem = memoryPriceCache.get(symbol)?.row;
        const staleDb = dbBySymbol.get(symbol);
        const fallback = staleMem ?? staleDb;
        if (fallback) {
          resolved.set(symbol, { ...fallback, status: "stale" });
        }
      }
    });
  }

  return Array.from(resolved.values());
}

export async function getMarketHistory(
  symbol: string,
  timeframe: Timeframe,
  options?: { force?: boolean; readClient?: SupabaseClient<Database> }
): Promise<MarketHistoryDTO> {
  const normalized = symbol.trim().toUpperCase();
  const nowIso = new Date().toISOString();
  const startDate = getTimeframeStartDate(timeframe);
  const admin = createSupabaseAdminClient();
  const reader = options?.readClient ?? admin;

  // 1. Check cached daily bars in market_price_history
  let cachedBars: HistoryBar[] = [];
  if (reader) {
    let query = reader
      .from("market_price_history")
      .select("*")
      .eq("symbol", normalized)
      .order("price_date", { ascending: true });

    if (startDate) {
      query = query.gte("price_date", startDate);
    }

    const { data } = await query;
    if (data && data.length > 0) {
      cachedBars = data.map((row) => ({
        time: row.price_date,
        open: row.open_price !== null ? Number(row.open_price) : null,
        high: row.high_price !== null ? Number(row.high_price) : null,
        low: row.low_price !== null ? Number(row.low_price) : null,
        close: Number(row.close_price),
        currency: row.currency,
        provider: row.provider,
      }));
    }
  }

  // Decide if cache is fresh enough (latest bar within 3 calendar days to account for weekends)
  const latestCachedTime = cachedBars.length > 0 ? cachedBars[cachedBars.length - 1].time : null;
  const daysSinceLatest = latestCachedTime
    ? (Date.now() - new Date(`${latestCachedTime}T00:00:00Z`).getTime()) / (1000 * 60 * 60 * 24)
    : Infinity;

  const minBarsExpected = timeframe === "1W" ? 3 : timeframe === "1M" ? 14 : 30;
  const cacheSufficient =
    !options?.force && cachedBars.length >= minBarsExpected && daysSinceLatest <= 3.5;

  if (cacheSufficient) {
    return {
      symbol: normalized,
      timeframe,
      currency: cachedBars[0].currency,
      provider: cachedBars[0].provider,
      bars: cachedBars.map(({ time, open, high, low, close }) => ({
        time,
        open,
        high,
        low,
        close,
      })),
      fromCache: true,
      fetchedAt: nowIso,
    };
  }

  // 2. Fetch fresh daily series from Yahoo Finance
  const freshBars = await fetchYahooHistory(normalized, timeframe);
  if (freshBars.length > 0) {
    // Upsert into market_price_history in chunks to stay well under payload limits
    if (admin) {
      const chunkSize = 250;
      for (let i = 0; i < freshBars.length; i += chunkSize) {
        const chunk = freshBars.slice(i, i + chunkSize).map((bar) => ({
          symbol: normalized,
          price_date: bar.time,
          open_price: bar.open !== null ? bar.open.toFixed(8) : null,
          high_price: bar.high !== null ? bar.high.toFixed(8) : null,
          low_price: bar.low !== null ? bar.low.toFixed(8) : null,
          close_price: bar.close.toFixed(8),
          currency: bar.currency,
          provider: bar.provider,
        }));
        await admin
          .from("market_price_history")
          .upsert(chunk, { onConflict: "symbol,price_date" });
      }
    }

    return {
      symbol: normalized,
      timeframe,
      currency: freshBars[0].currency,
      provider: freshBars[0].provider,
      bars: freshBars.map(({ time, open, high, low, close }) => ({
        time,
        open,
        high,
        low,
        close,
      })),
      fromCache: false,
      fetchedAt: nowIso,
    };
  }

  // 3. Fallback to whatever cached bars exist even if stale
  const fallbackCurrency: CurrencyCode =
    cachedBars[0]?.currency ?? (normalized === "USDTHB=X" ? "THB" : "USD");
  return {
    symbol: normalized,
    timeframe,
    currency: fallbackCurrency,
    provider: cachedBars[0]?.provider ?? "yahoo",
    bars: cachedBars.map(({ time, open, high, low, close }) => ({
      time,
      open,
      high,
      low,
      close,
    })),
    fromCache: true,
    fetchedAt: nowIso,
  };
}

export async function getCompanyProfile(symbol: string): Promise<FinnhubProfile | null> {
  return fetchFinnhubProfile(symbol);
}

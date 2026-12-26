import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getServerEnv, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  createSupabaseAdminClient,
  getCachedPrices,
  getMarketHistory,
  refreshMarketPrices,
} from "@/lib/market/price-service";
import type { CurrencyCode, Database, Json } from "@/types/database";

const PERIOD_KEY_REGEX = /^\d{4}-Q[1-4]$/;

const postBodySchema = z.object({
  periodKey: z.string().regex(PERIOD_KEY_REGEX).optional(),
  source: z.enum(["cron", "catchup", "manual"]).optional(),
  force: z.boolean().optional(),
});

function getQuarterBounds(periodKey: string): { startDate: string; endDate: string } {
  const [yearStr, qStr] = periodKey.split("-Q");
  const year = Number(yearStr);
  const quarter = Number(qStr);
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = quarter * 3;
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();

  return {
    startDate: `${year}-${String(startMonth).padStart(2, "0")}-01`,
    endDate: `${year}-${String(endMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
  };
}

function getBangkokDateParts(now = new Date()): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
} {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value ?? now.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? now.getUTCDate());
  const isoDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, isoDate };
}

function getDefaultPeriodKey(isCron: boolean, now = new Date()): string {
  const { year, month, day } = getBangkokDateParts(now);

  // When Vercel Cron fires at 17:00 UTC on quarter-end (00:00–00:59 Asia/Bangkok on day 1 of the new quarter),
  // or during the first 3 days of a new quarter, snapshot the quarter that just closed.
  if (isCron && day <= 3 && (month === 1 || month === 4 || month === 7 || month === 10)) {
    if (month === 1) return `${year - 1}-Q4`;
    const prevQ = Math.floor((month - 1) / 3);
    return `${year}-Q${prevQ}`;
  }

  const currentQ = Math.floor((month - 1) / 3) + 1;
  return `${year}-Q${currentQ}`;
}

function isCronRequestAuthorized(request: Request): boolean {
  const { CRON_SECRET } = getServerEnv();
  if (!CRON_SECRET) return false;

  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${CRON_SECRET}`) {
    return true;
  }

  const headerSecret = request.headers.get("x-cron-secret");
  if (headerSecret === CRON_SECRET) {
    return true;
  }

  return false;
}

function convertToBase(
  amount: number,
  currency: CurrencyCode,
  baseCurrency: CurrencyCode,
  fxUsdThb: number
): number {
  if (currency === baseCurrency) return amount;
  if (currency === "USD" && baseCurrency === "THB") return amount * fxUsdThb;
  if (currency === "THB" && baseCurrency === "USD") return amount / fxUsdThb;
  return amount;
}

async function computeBenchmarkReturn(
  symbol: string,
  startDate: string,
  endDate: string,
  client: SupabaseClient<Database>
): Promise<number | null> {
  try {
    const history = await getMarketHistory(symbol, "1Y", { readClient: client });
    const inRange = history.bars.filter((b) => b.time >= startDate && b.time <= endDate);
    if (inRange.length < 2) return null;
    const first = inRange[0].close;
    const last = inRange[inRange.length - 1].close;
    if (first <= 0) return null;
    return ((last - first) / first) * 100;
  } catch {
    return null;
  }
}

function formatNum(value: number, decimals = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function buildQInvestmentMarkdown(params: {
  periodKey: string;
  snapshotDate: string;
  baseCurrency: CurrencyCode;
  fxUsdThb: number;
  totalAssetsValue: number;
  netInvestedCapital: number;
  realizedPl: number;
  unrealizedPl: number;
  netDividends: number;
  fxPl: number;
  totalCashBase: number;
  sp500Return: number | null;
  nasdaqReturn: number | null;
  portfolioSummaries: Array<{
    name: string;
    portfolioType: string;
    totalValue: number;
    cashValue: number;
    holdingsValue: number;
    manualValue: number;
  }>;
  holdings: Array<{
    symbol: string;
    name: string;
    quantity: number;
    avgCostBase: number;
    marketValueBase: number;
    unrealizedPlBase: number;
  }>;
}): string {
  const totalReturn = params.realizedPl + params.unrealizedPl + params.netDividends;
  const simpleReturnPct =
    params.netInvestedCapital > 0 ? (totalReturn / params.netInvestedCapital) * 100 : 0;

  const lines: string[] = [
    "---",
    "type: wealth_report",
    `period: "${params.periodKey}"`,
    `snapshot_date: "${params.snapshotDate}"`,
    `base_currency: ${params.baseCurrency}`,
    `fx_usd_thb: ${params.fxUsdThb.toFixed(4)}`,
    "tags: [finance, investment, wealth, quarterly-report]",
    "---",
    "",
    `# Quarterly Investment Report — ${params.periodKey}`,
    "",
    `> Generated on ${params.snapshotDate} | Base Currency: **${params.baseCurrency}** | FX USD/THB: **${params.fxUsdThb.toFixed(4)}**`,
    "",
    "## Executive Summary",
    "",
    "| Metric | Value |",
    "|---|---:|",
    `| Total Assets Value | ${formatNum(params.totalAssetsValue)} ${params.baseCurrency} |`,
    `| Net Invested Capital | ${formatNum(params.netInvestedCapital)} ${params.baseCurrency} |`,
    `| Cash Balance | ${formatNum(params.totalCashBase)} ${params.baseCurrency} |`,
    `| Realized P/L | ${formatNum(params.realizedPl)} ${params.baseCurrency} |`,
    `| Unrealized P/L | ${formatNum(params.unrealizedPl)} ${params.baseCurrency} |`,
    `| Net Dividends | ${formatNum(params.netDividends)} ${params.baseCurrency} |`,
    `| FX P/L | ${formatNum(params.fxPl)} ${params.baseCurrency} |`,
    `| Simple Return (%) | ${simpleReturnPct >= 0 ? "+" : ""}${simpleReturnPct.toFixed(2)}% |`,
    `| S&P 500 (${params.periodKey}) | ${params.sp500Return !== null ? `${params.sp500Return >= 0 ? "+" : ""}${params.sp500Return.toFixed(2)}%` : "N/A"} |`,
    `| Nasdaq (${params.periodKey}) | ${params.nasdaqReturn !== null ? `${params.nasdaqReturn >= 0 ? "+" : ""}${params.nasdaqReturn.toFixed(2)}%` : "N/A"} |`,
    "",
    "## Portfolios Breakdown",
    "",
    "| Portfolio | Type | Holdings | Cash | Manual | Total Value |",
    "|---|---|---:|---:|---:|---:|",
    ...params.portfolioSummaries.map(
      (p) =>
        `| ${p.name} | ${p.portfolioType} | ${formatNum(p.holdingsValue)} | ${formatNum(p.cashValue)} | ${formatNum(p.manualValue)} | **${formatNum(p.totalValue)}** |`
    ),
    "",
    "## Holdings Summary",
    "",
  ];

  if (params.holdings.length === 0) {
    lines.push("_No active holdings recorded for this period._");
  } else {
    lines.push(
      "| Symbol | Name | Quantity | Avg Cost | Market Value | Unrealized P/L |",
      "|---|---|---:|---:|---:|---:|",
      ...params.holdings.map(
        (h) =>
          `| ${h.symbol} | ${h.name} | ${h.quantity.toFixed(6)} | ${formatNum(h.avgCostBase)} | ${formatNum(h.marketValueBase)} | ${h.unrealizedPlBase >= 0 ? "+" : ""}${formatNum(h.unrealizedPlBase)} |`
      )
    );
  }

  lines.push("", "---", "_Generated by Wealth Investor (Idempotent Quarterly Snapshot)_", "");
  return lines.join("\n");
}

async function computeAndStoreSnapshotForUser(params: {
  client: SupabaseClient<Database>;
  userId: string;
  periodKey: string;
  source: "cron" | "catchup" | "manual";
  force: boolean;
}) {
  const { client, userId, periodKey, source, force } = params;

  // Idempotency check: if already exists and not forced, return existing snapshot immediately
  const { data: existing } = await client
    .from("quarterly_snapshots")
    .select("*")
    .eq("user_id", userId)
    .eq("period_key", periodKey)
    .maybeSingle();

  if (existing && !force) {
    return existing;
  }

  const { startDate, endDate } = getQuarterBounds(periodKey);
  const today = getBangkokDateParts().isoDate;
  const snapshotDate = today < endDate ? today : endDate;

  const [profileRes, portfoliosRes, cashRes, assetsRes, txRes, manualRes] = await Promise.all([
    client.from("profiles").select("*").eq("id", userId).maybeSingle(),
    client
      .from("portfolios")
      .select("*")
      .eq("user_id", userId)
      .eq("is_archived", false)
      .eq("include_in_quarterly_snapshot", true),
    client
      .from("cash_accounts")
      .select("*")
      .eq("user_id", userId)
      .eq("is_archived", false),
    client.from("assets").select("*").eq("user_id", userId).eq("is_archived", false),
    client
      .from("transactions")
      .select("*")
      .eq("user_id", userId)
      .eq("is_deleted", false)
      .lte("trade_date", snapshotDate)
      .order("trade_date", { ascending: true }),
    client
      .from("manual_valuations")
      .select("*")
      .eq("user_id", userId)
      .lte("valuation_date", snapshotDate)
      .order("valuation_date", { ascending: false }),
  ]);

  const baseCurrency: CurrencyCode = profileRes.data?.base_currency ?? "THB";
  const portfolios = portfoliosRes.data ?? [];
  const includedPortfolioIds = new Set(portfolios.map((p) => p.id));
  const cashAccounts = (cashRes.data ?? []).filter((c) => includedPortfolioIds.has(c.portfolio_id));
  const assets = assetsRes.data ?? [];
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const transactions = (txRes.data ?? []).filter((t) => includedPortfolioIds.has(t.portfolio_id));
  const manualValuations = (manualRes.data ?? []).filter((m) =>
    includedPortfolioIds.has(m.portfolio_id)
  );

  // Fetch cached prices + ensure USDTHB=X is available
  const assetSymbols = assets
    .filter((a) => a.price_provider !== "manual")
    .map((a) => a.symbol.toUpperCase());
  const allSymbols = Array.from(new Set(["USDTHB=X", ...assetSymbols]));
  let { quotes } = await getCachedPrices(allSymbols, client);
  if (!quotes["USDTHB=X"]) {
    const refreshed = await refreshMarketPrices({
      symbols: ["USDTHB=X"],
      force: false,
      readClient: client,
    });
    quotes = { ...quotes, ...refreshed.quotes };
  }

  const fxUsdThb = quotes["USDTHB=X"]?.price && quotes["USDTHB=X"].price > 0
    ? quotes["USDTHB=X"].price
    : 34.0;

  // Compute Net Invested Capital, WAC Holdings, Realized P/L, Net Dividends
  let netInvestedCapital = 0;
  let realizedPl = 0;
  let netDividends = 0;
  let fxPl = 0;

  interface PositionState {
    portfolioId: string;
    assetId: string;
    quantity: number;
    costBasisBase: number;
    costBasisOrig: number;
    currency: CurrencyCode;
  }

  const positions = new Map<string, PositionState>();

  for (const tx of transactions) {
    const txFx = tx.fx_rate_to_base ? Number(tx.fx_rate_to_base) : fxUsdThb;
    const toBase = (amt: number, curr: CurrencyCode) =>
      convertToBase(amt, curr, baseCurrency, txFx);

    if (tx.tx_type === "deposit") {
      netInvestedCapital += toBase(Number(tx.net_amount || tx.gross_amount), tx.currency);
    } else if (tx.tx_type === "withdrawal") {
      netInvestedCapital -= toBase(Number(tx.net_amount || tx.gross_amount), tx.currency);
    } else if (tx.tx_type === "dividend") {
      const netDiv = Number(tx.net_amount || Number(tx.gross_amount) - Number(tx.withholding_tax));
      netDividends += toBase(netDiv, tx.currency);
    } else if (tx.tx_type === "buy" && tx.asset_id) {
      const qty = Number(tx.quantity ?? 0);
      if (qty <= 0) continue;
      const totalCostOrig =
        Number(tx.gross_amount) +
        Number(tx.commission) +
        Number(tx.vat_tax) +
        Number(tx.other_fees) +
        Number(tx.making_charge);
      const key = `${tx.portfolio_id}:${tx.asset_id}`;
      const pos = positions.get(key) ?? {
        portfolioId: tx.portfolio_id,
        assetId: tx.asset_id,
        quantity: 0,
        costBasisBase: 0,
        costBasisOrig: 0,
        currency: tx.currency,
      };
      pos.quantity += qty;
      pos.costBasisOrig += totalCostOrig;
      pos.costBasisBase += toBase(totalCostOrig, tx.currency);
      positions.set(key, pos);
    } else if (tx.tx_type === "sell" && tx.asset_id) {
      const qty = Number(tx.quantity ?? 0);
      if (qty <= 0) continue;
      const key = `${tx.portfolio_id}:${tx.asset_id}`;
      const pos = positions.get(key);
      if (pos && pos.quantity > 0) {
        const sellRatio = Math.min(1, qty / pos.quantity);
        const costRemovedBase = pos.costBasisBase * sellRatio;
        const costRemovedOrig = pos.costBasisOrig * sellRatio;
        const proceedsOrig =
          Number(tx.gross_amount) -
          Number(tx.commission) -
          Number(tx.vat_tax) -
          Number(tx.other_fees);
        const proceedsBase = toBase(proceedsOrig, tx.currency);
        realizedPl += proceedsBase - costRemovedBase;
        pos.quantity = Math.max(0, pos.quantity - qty);
        pos.costBasisBase = Math.max(0, pos.costBasisBase - costRemovedBase);
        pos.costBasisOrig = Math.max(0, pos.costBasisOrig - costRemovedOrig);
      }
    } else if (tx.tx_type === "stock_split" && tx.asset_id) {
      const ratio = Number(tx.split_ratio ?? 1);
      const key = `${tx.portfolio_id}:${tx.asset_id}`;
      const pos = positions.get(key);
      if (pos && ratio > 0) {
        pos.quantity *= ratio;
      }
    } else if (tx.tx_type === "stock_bonus" && tx.asset_id) {
      const bonusQty = Number(tx.quantity ?? 0);
      const key = `${tx.portfolio_id}:${tx.asset_id}`;
      const pos = positions.get(key);
      if (pos && bonusQty > 0) {
        pos.quantity += bonusQty;
      }
    }
  }

  // Value active holdings at latest market price
  let totalHoldingsBase = 0;
  let unrealizedPl = 0;
  const holdingsByPortfolio = new Map<string, number>();
  const holdingsReport: Array<{
    symbol: string;
    name: string;
    quantity: number;
    avgCostBase: number;
    marketValueBase: number;
    unrealizedPlBase: number;
  }> = [];

  for (const pos of positions.values()) {
    if (pos.quantity <= 1e-8) continue;
    const asset = assetById.get(pos.assetId);
    if (!asset) continue;

    const quote = quotes[asset.symbol.toUpperCase()];
    const marketPriceOrig =
      quote && quote.price > 0
        ? quote.price
        : pos.quantity > 0
          ? pos.costBasisOrig / pos.quantity
          : 0;
    const marketValueOrig = pos.quantity * marketPriceOrig;
    const marketValueBase = convertToBase(marketValueOrig, asset.currency, baseCurrency, fxUsdThb);
    const positionUnrealized = marketValueBase - pos.costBasisBase;

    if (asset.currency !== baseCurrency) {
      const costAtCurrentFx = convertToBase(
        pos.costBasisOrig,
        asset.currency,
        baseCurrency,
        fxUsdThb
      );
      fxPl += costAtCurrentFx - pos.costBasisBase;
    }

    totalHoldingsBase += marketValueBase;
    unrealizedPl += positionUnrealized;
    holdingsByPortfolio.set(
      pos.portfolioId,
      (holdingsByPortfolio.get(pos.portfolioId) ?? 0) + marketValueBase
    );

    holdingsReport.push({
      symbol: asset.symbol,
      name: asset.name,
      quantity: pos.quantity,
      avgCostBase: pos.quantity > 0 ? pos.costBasisBase / pos.quantity : 0,
      marketValueBase,
      unrealizedPlBase: positionUnrealized,
    });
  }

  // Latest manual valuation per (portfolio_id, asset_id)
  const latestManualByKey = new Map<string, (typeof manualValuations)[number]>();
  for (const mv of manualValuations) {
    const key = `${mv.portfolio_id}:${mv.asset_id ?? "portfolio"}`;
    if (!latestManualByKey.has(key)) {
      latestManualByKey.set(key, mv);
    }
  }

  let totalManualBase = 0;
  const manualByPortfolio = new Map<string, number>();
  for (const mv of latestManualByKey.values()) {
    const rate = mv.fx_rate_to_base ? Number(mv.fx_rate_to_base) : fxUsdThb;
    const valBase = convertToBase(Number(mv.valuation_amount), mv.currency, baseCurrency, rate);
    totalManualBase += valBase;
    manualByPortfolio.set(mv.portfolio_id, (manualByPortfolio.get(mv.portfolio_id) ?? 0) + valBase);
  }

  // Cash balances
  let totalCashBase = 0;
  const cashByPortfolio = new Map<string, number>();
  for (const acct of cashAccounts) {
    const balBase = convertToBase(Number(acct.current_balance), acct.currency, baseCurrency, fxUsdThb);
    totalCashBase += balBase;
    cashByPortfolio.set(acct.portfolio_id, (cashByPortfolio.get(acct.portfolio_id) ?? 0) + balBase);
  }

  const totalAssetsValue = totalHoldingsBase + totalManualBase + totalCashBase;

  const portfolioSummaries = portfolios.map((p) => {
    const holdingsValue = holdingsByPortfolio.get(p.id) ?? 0;
    const cashValue = cashByPortfolio.get(p.id) ?? 0;
    const manualValue = manualByPortfolio.get(p.id) ?? 0;
    return {
      id: p.id,
      name: p.name,
      portfolioType: p.portfolio_type,
      holdingsValue,
      cashValue,
      manualValue,
      totalValue: holdingsValue + cashValue + manualValue,
    };
  });

  const [sp500Return, nasdaqReturn] = await Promise.all([
    computeBenchmarkReturn("^GSPC", startDate, snapshotDate, client),
    computeBenchmarkReturn("^IXIC", startDate, snapshotDate, client),
  ]);

  const markdownReport = buildQInvestmentMarkdown({
    periodKey,
    snapshotDate,
    baseCurrency,
    fxUsdThb,
    totalAssetsValue,
    netInvestedCapital,
    realizedPl,
    unrealizedPl,
    netDividends,
    fxPl,
    totalCashBase,
    sp500Return,
    nasdaqReturn,
    portfolioSummaries,
    holdings: holdingsReport,
  });

  const payloadJson: Json = {
    periodKey,
    snapshotDate,
    baseCurrency,
    fxUsdThb,
    totals: {
      totalAssetsValue,
      netInvestedCapital,
      totalCashBase,
      totalHoldingsBase,
      totalManualBase,
      realizedPl,
      unrealizedPl,
      netDividends,
      fxPl,
    },
    benchmarks: {
      sp500ReturnPercent: sp500Return,
      nasdaqReturnPercent: nasdaqReturn,
    },
    portfolios: portfolioSummaries,
    holdings: holdingsReport,
  };

  const { data: saved, error } = await client
    .from("quarterly_snapshots")
    .upsert(
      {
        user_id: userId,
        period_key: periodKey,
        snapshot_date: snapshotDate,
        base_currency: baseCurrency,
        fx_usd_thb: fxUsdThb.toFixed(8),
        total_assets_value: totalAssetsValue.toFixed(2),
        net_invested_capital: netInvestedCapital.toFixed(2),
        realized_pl: realizedPl.toFixed(2),
        unrealized_pl: unrealizedPl.toFixed(2),
        net_dividends: netDividends.toFixed(2),
        fx_pl: fxPl.toFixed(2),
        sp500_return_percent: sp500Return !== null ? sp500Return.toFixed(6) : null,
        nasdaq_return_percent: nasdaqReturn !== null ? nasdaqReturn.toFixed(6) : null,
        payload_json: payloadJson,
        markdown_report: markdownReport,
        source,
      },
      { onConflict: "user_id,period_key" }
    )
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to store quarterly snapshot: ${error.message}`);
  }

  return saved;
}

async function handleSnapshotRequest(request: Request, isPost: boolean) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured" },
      { status: 503 }
    );
  }

  const cronAuthorized = isCronRequestAuthorized(request);
  const { searchParams } = new URL(request.url);

  let body: z.infer<typeof postBodySchema> = {};
  if (isPost) {
    try {
      const raw = await request.text();
      if (raw.trim().length > 0) {
        const parsed = postBodySchema.safeParse(JSON.parse(raw));
        if (!parsed.success) {
          return NextResponse.json(
            { error: "Invalid request body", details: parsed.error.flatten() },
            { status: 400 }
          );
        }
        body = parsed.data;
      }
    } catch {
      return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
    }
  }

  const queryPeriodKey = searchParams.get("periodKey") ?? undefined;
  if (queryPeriodKey && !PERIOD_KEY_REGEX.test(queryPeriodKey)) {
    return NextResponse.json(
      { error: "Invalid periodKey format. Expected YYYY-Q[1-4]" },
      { status: 400 }
    );
  }

  const periodKey = body.periodKey ?? queryPeriodKey ?? getDefaultPeriodKey(cronAuthorized);
  const force = body.force ?? searchParams.get("force") === "1";

  // 1. Cron mode (Vercel Cron with CRON_SECRET)
  if (cronAuthorized) {
    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY is required for cron execution" },
        { status: 500 }
      );
    }

    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id");

    if (profilesError) {
      return NextResponse.json(
        { error: `Failed to load profiles: ${profilesError.message}` },
        { status: 500 }
      );
    }

    const snapshots = [];
    for (const profile of profiles ?? []) {
      const snap = await computeAndStoreSnapshotForUser({
        client: admin,
        userId: profile.id,
        periodKey,
        source: body.source ?? "cron",
        force,
      });
      snapshots.push(snap);
    }

    return NextResponse.json({
      ok: true,
      mode: "cron",
      periodKey,
      snapshots,
    });
  }

  // 2. Authenticated user mode (manual / catch-up)
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const snapshot = await computeAndStoreSnapshotForUser({
      client: supabase,
      userId: user.id,
      periodKey,
      source: body.source ?? "manual",
      force,
    });

    return NextResponse.json({
      ok: true,
      mode: "user",
      periodKey,
      snapshots: [snapshot],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to compute snapshot" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleSnapshotRequest(request, false);
}

export async function POST(request: Request) {
  return handleSnapshotRequest(request, true);
}

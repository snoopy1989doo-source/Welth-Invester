"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import {
  buildMarketPriceMap,
  computeWealthSummary,
  toFixedString,
  toNum,
} from "@/lib/finance";
import { buildQInvestmentMarkdown } from "@/components/quarterly/qinvestment-markdown";
import type { CurrencyCode, Json } from "@/types/database";

const createSnapshotSchema = z.object({
  periodKey: z
    .string()
    .regex(/^\d{4}-Q[1-4]$/, "รูปแบบไตรมาสต้องเป็น YYYY-Q1 ถึง YYYY-Q4"),
  source: z.enum(["manual", "catchup"]).default("manual"),
});

export interface QuarterlyActionResult {
  ok: boolean;
  message: string;
  periodKey?: string;
}

export async function createQuarterlySnapshotAction(
  payload: z.input<typeof createSnapshotSchema>
): Promise<QuarterlyActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local) จึงยังไม่สามารถบันทึก Snapshot ได้",
    };
  }

  const parsed = createSnapshotSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "ข้อมูลไตรมาสไม่ถูกต้อง",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง" };
  }

  const [
    profileRes,
    portfoliosRes,
    cashRes,
    assetsRes,
    txRes,
    valuationsRes,
    pricesRes,
    existingSnapshotsRes,
  ] = await Promise.all([
    supabase.from("profiles").select("base_currency").eq("id", user.id).maybeSingle(),
    supabase.from("portfolios").select("*").eq("user_id", user.id),
    supabase.from("cash_accounts").select("*").eq("user_id", user.id),
    supabase.from("assets").select("*").eq("user_id", user.id),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_deleted", false),
    supabase.from("manual_valuations").select("*").eq("user_id", user.id),
    supabase.from("market_prices").select("*"),
    supabase
      .from("quarterly_snapshots")
      .select("period_key, total_assets_value")
      .eq("user_id", user.id)
      .order("period_key", { ascending: true }),
  ]);

  const baseCurrency: CurrencyCode = profileRes.data?.base_currency ?? "THB";
  const portfolios = portfoliosRes.data ?? [];
  const assets = assetsRes.data ?? [];
  const requestedSymbols = Array.from(
    new Set([
      ...assets
        .filter((a) => !a.is_archived && a.asset_class !== "manual_asset")
        .map((a) => a.symbol),
      "USDTHB=X",
      "^GSPC",
      "^IXIC",
      "GTA_BAR_BUY",
      "GTA_ORNAMENT_BUY",
    ])
  );
  const livePrices = await resolveLiveMarketPrices(requestedSymbols, pricesRes.data ?? []);
  const priceMap = buildMarketPriceMap(livePrices);
  const usdToThb = priceMap["USDTHB=X"]?.price && priceMap["USDTHB=X"].price > 0
    ? priceMap["USDTHB=X"].price
    : 34.5;

  const wealth = computeWealthSummary({
    portfolios,
    cashAccounts: cashRes.data ?? [],
    assets,
    transactions: txRes.data ?? [],
    manualValuations: valuationsRes.data ?? [],
    marketPrices: priceMap,
    baseCurrency,
    usdToThb,
    respectQuarterlyToggle: true,
  });

  const excludedOptionsCount = portfolios.filter(
    (p) => !p.is_archived && !p.include_in_quarterly_snapshot
  ).length;

  const snapshotDate = new Date().toISOString().slice(0, 10);

  // Compute Q/Q and Y/Y relative to prior stored snapshots
  const prevSnapshots = (existingSnapshotsRes.data ?? []).filter(
    (s) => s.period_key < parsed.data.periodKey
  );
  const prevQuarter = prevSnapshots[prevSnapshots.length - 1];
  const [yearStr, qStr] = parsed.data.periodKey.split("-");
  const yoyPeriodKey = `${Number(yearStr) - 1}-${qStr}`;
  const yoyQuarter = (existingSnapshotsRes.data ?? []).find(
    (s) => s.period_key === yoyPeriodKey
  );

  const qoqGrowthPercent =
    prevQuarter && toNum(prevQuarter.total_assets_value, 0) > 0
      ? ((wealth.totalAssetsValue - toNum(prevQuarter.total_assets_value, 0)) /
          toNum(prevQuarter.total_assets_value, 0)) *
        100
      : null;

  const yoyGrowthPercent =
    yoyQuarter && toNum(yoyQuarter.total_assets_value, 0) > 0
      ? ((wealth.totalAssetsValue - toNum(yoyQuarter.total_assets_value, 0)) /
          toNum(yoyQuarter.total_assets_value, 0)) *
        100
      : null;

  const portfolioNameById = new Map(portfolios.map((p) => [p.id, p.name]));

  const markdownReport = buildQInvestmentMarkdown({
    periodKey: parsed.data.periodKey,
    snapshotDate,
    baseCurrency,
    fxUsdThb: usdToThb,
    totalAssetsValue: wealth.totalAssetsValue,
    netInvestedCapital: wealth.netInvestedCapital,
    realizedPl: wealth.realizedPlBase,
    unrealizedPl: wealth.unrealizedPlBase,
    netDividends: wealth.netDividendsBase,
    fxPl: wealth.fxPlBase,
    simpleReturnPercent: wealth.simpleReturnPercent ?? 0,
    twrPercent: wealth.simpleReturnPercent,
    sp500ReturnPercent: null,
    nasdaqReturnPercent: null,
    qoqGrowthPercent,
    yoyGrowthPercent,
    portfolios: wealth.portfolios.map((p) => ({
      name: p.name,
      portfolioType: p.portfolioType,
      totalValueBase: p.totalAssetsValue,
      netInvestedBase: p.netInvestedCapital,
      cashBalanceBase: p.cashValueBase,
      totalPlBase: p.totalProfitBase,
      returnPercent: p.simpleReturnPercent ?? 0,
    })),
    holdings: wealth.allPositions
      .filter((pos) => pos.quantity > 0)
      .map((pos) => ({
        symbol: pos.symbol,
        name: pos.name,
        portfolioName: portfolioNameById.get(pos.portfolioId) ?? "-",
        quantity: pos.quantity,
        averageCost: pos.avgCostNative,
        marketPrice: pos.marketPriceNative,
        currency: pos.currency,
        marketValueBase: pos.marketValueBase,
        unrealizedPlBase: pos.unrealizedPlBase,
        unrealizedPlPercent: pos.unrealizedPlPercent ?? 0,
      })),
    excludedOptionsCount,
  });

  const payloadJson: Json = {
    portfolios: wealth.portfolios.map((p) => ({
      portfolioId: p.portfolioId,
      name: p.name,
      portfolioType: p.portfolioType,
      totalAssetsValue: p.totalAssetsValue,
      netInvestedCapital: p.netInvestedCapital,
      cashValueBase: p.cashValueBase,
      totalProfitBase: p.totalProfitBase,
      simpleReturnPercent: p.simpleReturnPercent,
    })),
    holdingsCount: wealth.allPositions.filter((p) => p.quantity > 0).length,
    excludedOptionsCount,
  };

  // Idempotent upsert by unique (user_id, period_key)
  const { error } = await supabase.from("quarterly_snapshots").upsert(
    {
      user_id: user.id,
      period_key: parsed.data.periodKey,
      snapshot_date: snapshotDate,
      base_currency: baseCurrency,
      fx_usd_thb: toFixedString(usdToThb, 6),
      total_assets_value: toFixedString(wealth.totalAssetsValue, 2),
      net_invested_capital: toFixedString(wealth.netInvestedCapital, 2),
      realized_pl: toFixedString(wealth.realizedPlBase, 2),
      unrealized_pl: toFixedString(wealth.unrealizedPlBase, 2),
      net_dividends: toFixedString(wealth.netDividendsBase, 2),
      fx_pl: toFixedString(wealth.fxPlBase, 2),
      twr_percent:
        wealth.simpleReturnPercent !== null
          ? toFixedString(wealth.simpleReturnPercent, 4)
          : null,
      payload_json: payloadJson,
      markdown_report: markdownReport,
      source: parsed.data.source,
    },
    { onConflict: "user_id,period_key" }
  );

  if (error) {
    return {
      ok: false,
      message: "ไม่สามารถบันทึก Quarterly Snapshot ได้ กรุณาลองใหม่อีกครั้ง",
    };
  }

  revalidatePath("/quarterly");
  return {
    ok: true,
    periodKey: parsed.data.periodKey,
    message: `บันทึก Snapshot ไตรมาส ${parsed.data.periodKey} เรียบร้อยแล้ว (Idempotent)`,
  };
}

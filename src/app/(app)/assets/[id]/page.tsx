import { notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildMarketPriceMap,
  computeAssetPosition,
  evaluatePosition,
  resolveAssetMarketPrice,
  toNum,
} from "@/lib/finance";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import { AssetDetailClient } from "@/components/assets/AssetDetailClient";
import { EmptyState } from "@/components/ui/StateViews";

interface AssetDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function AssetDetailPage({ params }: AssetDetailPageProps) {
  const { id } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <EmptyState
        title="ยังไม่ได้เชื่อมต่อ Supabase"
        description="ตั้งค่า .env.local เพื่อดูรายละเอียดสินทรัพย์"
      />
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const [
    { data: profile },
    { data: asset },
    { data: transactions },
    { data: manualValuations },
    { data: portfolios },
    { data: marketPrices },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("base_currency, timezone")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("assets")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("asset_id", id)
      .eq("is_deleted", false)
      .order("trade_date", { ascending: false })
      .order("executed_at", { ascending: false }),
    supabase
      .from("manual_valuations")
      .select("*")
      .eq("user_id", user.id)
      .eq("asset_id", id)
      .order("valuation_date", { ascending: false }),
    supabase
      .from("portfolios")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_archived", false)
      .order("sort_order", { ascending: true }),
    supabase.from("market_prices").select("*"),
  ]);

  if (!asset) notFound();

  const baseCurrency = profile?.base_currency ?? "THB";
  const timezone = profile?.timezone ?? "Asia/Bangkok";
  const symbolsToResolve = new Set<string>(["USDTHB=X"]);
  if (asset.price_provider !== "manual") symbolsToResolve.add(asset.symbol);
  if (asset.asset_class === "gold_bar") symbolsToResolve.add("GTA_BAR_BUY");
  if (asset.asset_class === "gold_ornament") symbolsToResolve.add("GTA_ORNAMENT_BUY");
  if (asset.asset_class === "silver") symbolsToResolve.add("SI=F");
  const liveMarketRows = await resolveLiveMarketPrices(
    Array.from(symbolsToResolve),
    marketPrices ?? []
  );
  const priceMap = buildMarketPriceMap(liveMarketRows);
  const usdToThb =
    priceMap["USDTHB=X"]?.price ??
    priceMap["USD/THB"]?.price ??
    toNum(priceMap["THB=X"]?.price, 35);

  const historySymbol =
    asset.asset_class === "gold_bar"
      ? "GC=F"
      : asset.asset_class === "silver"
        ? "SI=F"
        : asset.symbol;

  const { data: historyRows } =
    asset.asset_class !== "manual_asset"
      ? await supabase
          .from("market_price_history")
          .select("price_date, close_price")
          .in("symbol", Array.from(new Set([asset.symbol, historySymbol])))
          .order("price_date", { ascending: true })
          .limit(1000)
      : { data: [] };

  const priceHistory = (historyRows ?? [])
    .map((row) => ({
      date: row.price_date,
      close: toNum(row.close_price, 0),
    }))
    .filter((pt) => pt.close > 0);

  const ledger = computeAssetPosition(
    transactions ?? [],
    asset.currency,
    baseCurrency,
    usdToThb > 0 ? usdToThb : 35,
    asset.id,
    "all"
  );

  const position = evaluatePosition({
    ledger,
    asset,
    marketPrice: resolveAssetMarketPrice(asset, priceMap),
    latestManualValuation: manualValuations?.[0] ?? null,
    baseCurrency,
    usdToThb: usdToThb > 0 ? usdToThb : 35,
  });

  return (
    <AssetDetailClient
      asset={asset}
      position={position}
      transactions={transactions ?? []}
      manualValuations={manualValuations ?? []}
      portfolios={portfolios ?? []}
      priceHistory={priceHistory}
      baseCurrency={baseCurrency}
      usdToThb={usdToThb > 0 ? usdToThb : 35}
      timezone={timezone}
    />
  );
}

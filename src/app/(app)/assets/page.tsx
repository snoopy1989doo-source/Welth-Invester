import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildMarketPriceMap,
  computeAssetPosition,
  evaluatePosition,
  formatSupabaseActionError,
  resolveAssetMarketPrice,
  toNum,
  type PositionSummary,
} from "@/lib/finance";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import { AssetsClient } from "@/components/assets/AssetsClient";
import { ErrorState } from "@/components/ui/StateViews";

export default async function AssetsPage() {
  if (!isSupabaseConfigured()) {
    return (
      <AssetsClient
        assets={[]}
        positionsByAsset={{}}
        baseCurrency="THB"
        isConfigured={false}
      />
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <AssetsClient
        assets={[]}
        positionsByAsset={{}}
        baseCurrency="THB"
        isConfigured={true}
      />
    );
  }

  const [
    { data: profile },
    { data: assets, error: assetsErr },
    { data: transactions },
    { data: manualValuations },
    { data: marketPrices },
  ] = await Promise.all([
    supabase.from("profiles").select("base_currency").eq("id", user.id).maybeSingle(),
    supabase
      .from("assets")
      .select("*")
      .eq("user_id", user.id)
      .order("symbol", { ascending: true }),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_deleted", false),
    supabase
      .from("manual_valuations")
      .select("*")
      .eq("user_id", user.id)
      .order("valuation_date", { ascending: false }),
    supabase.from("market_prices").select("*"),
  ]);

  if (assetsErr) {
    return (
      <ErrorState
        title="ไม่สามารถโหลดข้อมูลสินทรัพย์ได้"
        description={formatSupabaseActionError(
          assetsErr,
          "เกิดข้อผิดพลาดในการเชื่อมต่อตาราง assets"
        )}
      />
    );
  }

  const baseCurrency = profile?.base_currency ?? "THB";
  const symbolsToResolve = new Set<string>(["USDTHB=X"]);
  for (const a of assets ?? []) {
    if (a.price_provider !== "manual") symbolsToResolve.add(a.symbol);
    if (a.asset_class === "gold_bar") symbolsToResolve.add("GTA_BAR_BUY");
    if (a.asset_class === "gold_ornament") symbolsToResolve.add("GTA_ORNAMENT_BUY");
    if (a.asset_class === "silver") symbolsToResolve.add("SI=F");
  }
  const liveMarketRows = await resolveLiveMarketPrices(
    Array.from(symbolsToResolve),
    marketPrices ?? []
  );
  const priceMap = buildMarketPriceMap(liveMarketRows);
  const usdToThb =
    priceMap["USDTHB=X"]?.price ??
    priceMap["USD/THB"]?.price ??
    toNum(priceMap["THB=X"]?.price, 35);

  const positionsByAsset: Record<string, PositionSummary> = {};
  for (const asset of assets ?? []) {
    const assetTxs = (transactions ?? []).filter((t) => t.asset_id === asset.id);
    const latestManual =
      (manualValuations ?? []).find((v) => v.asset_id === asset.id) ?? null;
    const ledger = computeAssetPosition(
      assetTxs,
      asset.currency,
      baseCurrency,
      usdToThb > 0 ? usdToThb : 35,
      asset.id,
      "all"
    );
    positionsByAsset[asset.id] = evaluatePosition({
      ledger,
      asset,
      marketPrice: resolveAssetMarketPrice(asset, priceMap),
      latestManualValuation: latestManual,
      baseCurrency,
      usdToThb: usdToThb > 0 ? usdToThb : 35,
    });
  }

  return (
    <AssetsClient
      assets={assets ?? []}
      positionsByAsset={positionsByAsset}
      baseCurrency={baseCurrency}
      isConfigured={true}
    />
  );
}

import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildMarketPriceMap,
  computeAssetPosition,
  evaluatePosition,
  resolveAssetMarketPrice,
  toNum,
  type PositionSummary,
} from "@/lib/finance";
import { AssetsClient } from "@/components/assets/AssetsClient";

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
    { data: assets },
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

  const baseCurrency = profile?.base_currency ?? "THB";
  const priceMap = buildMarketPriceMap(marketPrices ?? []);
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

import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import { buildMarketPriceMap, computeWealthSummary } from "@/lib/finance";
import { DividendsClient } from "@/components/dividends/DividendsClient";
import type { CurrencyCode } from "@/types/database";

export default async function DividendsPage() {
  const configured = isSupabaseConfigured();
  let baseCurrency: CurrencyCode = "THB";
  let usdToThb = 34.5;
  let dividends: Awaited<
    ReturnType<
      Awaited<ReturnType<typeof createSupabaseServerClient>>["from"]
    >
  > extends never
    ? never
    : Parameters<typeof DividendsClient>[0]["dividends"] = [];
  let assets: Parameters<typeof DividendsClient>[0]["assets"] = [];
  let portfolios: Parameters<typeof DividendsClient>[0]["portfolios"] = [];
  let currentHoldingsValueBase = 0;

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const [profileRes, portfoliosRes, cashRes, assetsRes, txRes, valuationsRes, pricesRes] =
        await Promise.all([
          supabase.from("profiles").select("base_currency").eq("id", user.id).maybeSingle(),
          supabase.from("portfolios").select("*").eq("user_id", user.id),
          supabase.from("cash_accounts").select("*").eq("user_id", user.id),
          supabase.from("assets").select("*").eq("user_id", user.id),
          supabase
            .from("transactions")
            .select("*")
            .eq("user_id", user.id)
            .eq("is_deleted", false)
            .order("trade_date", { ascending: false }),
          supabase.from("manual_valuations").select("*").eq("user_id", user.id),
          supabase.from("market_prices").select("*"),
        ]);

      if (profileRes.data) {
        baseCurrency = profileRes.data.base_currency;
      }

      portfolios = portfoliosRes.data ?? [];
      assets = assetsRes.data ?? [];
      const allTxs = txRes.data ?? [];
      dividends = allTxs.filter((t) => t.tx_type === "dividend");

      const requestedSymbols = Array.from(
        new Set([
          ...assets
            .filter((a) => !a.is_archived && a.asset_class !== "manual_asset")
            .map((a) => a.symbol),
          "USDTHB=X",
          "GTA_BAR_BUY",
          "GTA_ORNAMENT_BUY",
        ])
      );
      const livePrices = await resolveLiveMarketPrices(requestedSymbols, pricesRes.data ?? []);
      const priceMap = buildMarketPriceMap(livePrices);
      if (priceMap["USDTHB=X"]?.price) {
        usdToThb = priceMap["USDTHB=X"].price;
      }

      const wealth = computeWealthSummary({
        portfolios,
        cashAccounts: cashRes.data ?? [],
        assets,
        transactions: allTxs,
        manualValuations: valuationsRes.data ?? [],
        marketPrices: priceMap,
        baseCurrency,
        usdToThb,
        respectDashboardToggle: true,
      });

      currentHoldingsValueBase = wealth.holdingsValueBase;
    }
  }

  return (
    <DividendsClient
      baseCurrency={baseCurrency}
      usdToThb={usdToThb}
      dividends={dividends}
      assets={assets}
      portfolios={portfolios}
      currentHoldingsValueBase={currentHoldingsValueBase}
    />
  );
}

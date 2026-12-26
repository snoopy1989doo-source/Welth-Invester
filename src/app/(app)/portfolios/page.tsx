import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildMarketPriceMap,
  computePortfolioSummary,
  formatSupabaseActionError,
  toNum,
  type PortfolioSummary,
} from "@/lib/finance";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import { PortfoliosClient } from "@/components/portfolios/PortfoliosClient";
import { ErrorState } from "@/components/ui/StateViews";

export default async function PortfoliosPage() {
  if (!isSupabaseConfigured()) {
    return (
      <PortfoliosClient
        portfolios={[]}
        summaries={{}}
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
      <PortfoliosClient
        portfolios={[]}
        summaries={{}}
        baseCurrency="THB"
        isConfigured={true}
      />
    );
  }

  const [
    { data: profile },
    { data: portfolios, error: portfoliosErr },
    { data: cashAccounts },
    { data: assets },
    { data: transactions },
    { data: manualValuations },
    { data: marketPrices },
  ] = await Promise.all([
    supabase.from("profiles").select("base_currency").eq("id", user.id).maybeSingle(),
    supabase
      .from("portfolios")
      .select("*")
      .eq("user_id", user.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.from("cash_accounts").select("*").eq("user_id", user.id),
    supabase.from("assets").select("*").eq("user_id", user.id),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_deleted", false),
    supabase.from("manual_valuations").select("*").eq("user_id", user.id),
    supabase.from("market_prices").select("*"),
  ]);

  if (portfoliosErr) {
    return (
      <ErrorState
        title="ไม่สามารถโหลดข้อมูลพอร์ตจากฐานข้อมูลได้"
        description={formatSupabaseActionError(
          portfoliosErr,
          "เกิดข้อผิดพลาดในการเชื่อมต่อตาราง portfolios"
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

  const summaries: Record<string, PortfolioSummary> = {};
  for (const p of portfolios ?? []) {
    summaries[p.id] = computePortfolioSummary(p, {
      cashAccounts: cashAccounts ?? [],
      assets: assets ?? [],
      transactions: transactions ?? [],
      manualValuations: manualValuations ?? [],
      marketPrices: priceMap,
      baseCurrency,
      usdToThb: usdToThb > 0 ? usdToThb : 35,
      includeArchived: true,
    });
  }

  return (
    <PortfoliosClient
      portfolios={portfolios ?? []}
      summaries={summaries}
      baseCurrency={baseCurrency}
      isConfigured={true}
    />
  );
}

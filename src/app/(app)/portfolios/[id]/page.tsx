import { notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildMarketPriceMap,
  computePortfolioSummary,
  toNum,
} from "@/lib/finance";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import { PortfolioDetailClient } from "@/components/portfolios/PortfolioDetailClient";
import { EmptyState } from "@/components/ui/StateViews";

interface PortfolioDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function PortfolioDetailPage({ params }: PortfolioDetailPageProps) {
  const { id } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <EmptyState
        title="ยังไม่ได้เชื่อมต่อ Supabase"
        description="ตั้งค่า .env.local เพื่อดูรายละเอียดพอร์ต"
      />
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    notFound();
  }

  const [
    { data: profile },
    { data: portfolio },
    { data: cashAccounts },
    { data: assets },
    { data: transactions },
    { data: manualValuations },
    { data: marketPrices },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("base_currency, timezone")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("portfolios")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("cash_accounts")
      .select("*")
      .eq("user_id", user.id)
      .eq("portfolio_id", id)
      .eq("is_archived", false)
      .order("created_at", { ascending: true }),
    supabase.from("assets").select("*").eq("user_id", user.id),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("portfolio_id", id)
      .eq("is_deleted", false)
      .order("trade_date", { ascending: false })
      .order("executed_at", { ascending: false }),
    supabase
      .from("manual_valuations")
      .select("*")
      .eq("user_id", user.id)
      .eq("portfolio_id", id)
      .order("valuation_date", { ascending: false }),
    supabase.from("market_prices").select("*"),
  ]);

  if (!portfolio) {
    notFound();
  }

  const baseCurrency = profile?.base_currency ?? "THB";
  const timezone = profile?.timezone ?? "Asia/Bangkok";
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

  const summary = computePortfolioSummary(portfolio, {
    cashAccounts: cashAccounts ?? [],
    assets: assets ?? [],
    transactions: transactions ?? [],
    manualValuations: manualValuations ?? [],
    marketPrices: priceMap,
    baseCurrency,
    usdToThb: usdToThb > 0 ? usdToThb : 35,
  });

  const portfolioOnlyValuations = (manualValuations ?? []).filter((v) => v.asset_id === null);

  return (
    <PortfolioDetailClient
      portfolio={portfolio}
      summary={summary}
      wallets={cashAccounts ?? []}
      valuations={portfolioOnlyValuations}
      recentTransactions={transactions ?? []}
      baseCurrency={baseCurrency}
      usdToThb={usdToThb > 0 ? usdToThb : 35}
      timezone={timezone}
    />
  );
}

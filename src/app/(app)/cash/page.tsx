import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildMarketPriceMap, formatSupabaseActionError, toNum } from "@/lib/finance";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import { CashClient } from "@/components/cash/CashClient";
import { ErrorState } from "@/components/ui/StateViews";

interface CashPageProps {
  searchParams: Promise<{ portfolio?: string }>;
}

export default async function CashPage({ searchParams }: CashPageProps) {
  const { portfolio } = await searchParams;

  if (!isSupabaseConfigured()) {
    return (
      <CashClient
        portfolios={[]}
        wallets={[]}
        cashTransactions={[]}
        baseCurrency="THB"
        usdToThb={35}
        timezone="Asia/Bangkok"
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
      <CashClient
        portfolios={[]}
        wallets={[]}
        cashTransactions={[]}
        baseCurrency="THB"
        usdToThb={35}
        timezone="Asia/Bangkok"
        isConfigured={true}
      />
    );
  }

  const [
    { data: profile },
    { data: portfolios, error: portfoliosErr },
    { data: wallets, error: walletsErr },
    { data: cashTxs },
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
      .eq("user_id", user.id)
      .eq("is_archived", false)
      .order("sort_order", { ascending: true }),
    supabase
      .from("cash_accounts")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_deleted", false)
      .in("tx_type", ["deposit", "withdrawal", "internal_transfer", "fx_exchange"])
      .order("trade_date", { ascending: false })
      .order("executed_at", { ascending: false })
      .limit(50),
    supabase.from("market_prices").select("*"),
  ]);

  if (portfoliosErr || walletsErr) {
    return (
      <ErrorState
        title="ไม่สามารถโหลดข้อมูลกระเป๋าเงินสดได้"
        description={formatSupabaseActionError(
          portfoliosErr ?? walletsErr,
          "เกิดข้อผิดพลาดในการเชื่อมต่อตาราง cash_accounts"
        )}
      />
    );
  }

  const baseCurrency = profile?.base_currency ?? "THB";
  const timezone = profile?.timezone ?? "Asia/Bangkok";
  const liveMarketRows = await resolveLiveMarketPrices(["USDTHB=X"], marketPrices ?? []);
  const priceMap = buildMarketPriceMap(liveMarketRows);
  const usdToThb =
    priceMap["USDTHB=X"]?.price ??
    priceMap["USD/THB"]?.price ??
    toNum(priceMap["THB=X"]?.price, 35);

  return (
    <CashClient
      portfolios={portfolios ?? []}
      wallets={wallets ?? []}
      cashTransactions={cashTxs ?? []}
      baseCurrency={baseCurrency}
      usdToThb={usdToThb > 0 ? usdToThb : 35}
      timezone={timezone}
      initialPortfolioFilter={portfolio ?? ""}
      isConfigured={true}
    />
  );
}

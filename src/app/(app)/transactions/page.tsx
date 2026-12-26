import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildMarketPriceMap, formatSupabaseActionError, toNum } from "@/lib/finance";
import { TransactionsClient } from "@/components/transactions/TransactionsClient";
import { ErrorState } from "@/components/ui/StateViews";

interface TransactionsPageProps {
  searchParams: Promise<{ portfolio?: string; asset?: string }>;
}

export default async function TransactionsPage({ searchParams }: TransactionsPageProps) {
  const { portfolio, asset } = await searchParams;

  if (!isSupabaseConfigured()) {
    return (
      <TransactionsClient
        portfolios={[]}
        wallets={[]}
        assets={[]}
        transactions={[]}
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
      <TransactionsClient
        portfolios={[]}
        wallets={[]}
        assets={[]}
        transactions={[]}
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
    { data: wallets },
    { data: assets },
    { data: transactions, error: txErr },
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
      .from("assets")
      .select("*")
      .eq("user_id", user.id)
      .order("symbol", { ascending: true }),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_deleted", false)
      .order("trade_date", { ascending: false })
      .order("executed_at", { ascending: false })
      .limit(200),
    supabase.from("market_prices").select("*"),
  ]);

  if (portfoliosErr || txErr) {
    return (
      <ErrorState
        title="ไม่สามารถโหลดข้อมูลธุรกรรมได้"
        description={formatSupabaseActionError(
          portfoliosErr ?? txErr,
          "เกิดข้อผิดพลาดในการเชื่อมต่อตาราง transactions"
        )}
      />
    );
  }

  const baseCurrency = profile?.base_currency ?? "THB";
  const timezone = profile?.timezone ?? "Asia/Bangkok";
  const priceMap = buildMarketPriceMap(marketPrices ?? []);
  const usdToThb =
    priceMap["USDTHB=X"]?.price ??
    priceMap["USD/THB"]?.price ??
    toNum(priceMap["THB=X"]?.price, 35);

  return (
    <TransactionsClient
      portfolios={portfolios ?? []}
      wallets={wallets ?? []}
      assets={assets ?? []}
      transactions={transactions ?? []}
      baseCurrency={baseCurrency}
      usdToThb={usdToThb > 0 ? usdToThb : 35}
      timezone={timezone}
      initialPortfolioId={portfolio ?? ""}
      initialAssetId={asset ?? ""}
      isConfigured={true}
    />
  );
}

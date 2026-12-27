import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import {
  DashboardClient,
  type DashboardInitialData,
} from "@/components/dashboard/DashboardClient";
import type { CurrencyCode } from "@/types/database";

export default async function DashboardPage() {
  const configured = isSupabaseConfigured();

  const initialData: DashboardInitialData = {
    profile: {
      display_name: "เจ้าของพอร์ต",
      base_currency: "THB" as CurrencyCode,
      timezone: "Asia/Bangkok",
      price_refresh_minutes: 15,
      annual_investment_goal: null,
      annual_wealth_goal: null,
      show_goal_card: true,
    },
    portfolios: [],
    cashAccounts: [],
    assets: [],
    transactions: [],
    manualValuations: [],
    marketPrices: [],
    supabaseConfigured: configured,
  };

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const [
        profileRes,
        portfoliosRes,
        cashRes,
        assetsRes,
        txRes,
        valuationsRes,
        pricesRes,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "display_name, base_currency, timezone, price_refresh_minutes, annual_investment_goal, annual_wealth_goal, show_goal_card"
          )
          .eq("id", user.id)
          .maybeSingle(),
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
          .eq("is_deleted", false)
          .order("trade_date", { ascending: false }),
        supabase
          .from("manual_valuations")
          .select("*")
          .eq("user_id", user.id)
          .order("valuation_date", { ascending: false }),
        supabase.from("market_prices").select("*"),
      ]);

      if (profileRes.data) {
        initialData.profile = {
          display_name:
            profileRes.data.display_name ?? user.email?.split("@")[0] ?? "เจ้าของพอร์ต",
          base_currency: profileRes.data.base_currency,
          timezone: profileRes.data.timezone,
          price_refresh_minutes: profileRes.data.price_refresh_minutes,
          annual_investment_goal: profileRes.data.annual_investment_goal
            ? Number(profileRes.data.annual_investment_goal)
            : null,
          annual_wealth_goal: profileRes.data.annual_wealth_goal
            ? Number(profileRes.data.annual_wealth_goal)
            : null,
          show_goal_card: profileRes.data.show_goal_card,
        };
      }

      initialData.portfolios = portfoliosRes.data ?? [];
      initialData.cashAccounts = cashRes.data ?? [];
      initialData.assets = assetsRes.data ?? [];
      initialData.transactions = txRes.data ?? [];
      initialData.manualValuations = valuationsRes.data ?? [];

      const assetSymbols = initialData.assets
        .filter((a) => !a.is_archived && a.asset_class !== "manual_asset")
        .map((a) => a.symbol);
      const requestedSymbols = Array.from(
        new Set([
          ...assetSymbols,
          "USDTHB=X",
          "^GSPC",
          "^IXIC",
          "GTA_BAR_BUY",
          "GTA_ORNAMENT_BUY",
        ])
      );

      initialData.marketPrices = await resolveLiveMarketPrices(
        requestedSymbols,
        pricesRes.data ?? []
      );
    }
  }

  return <DashboardClient initialData={initialData} />;
}

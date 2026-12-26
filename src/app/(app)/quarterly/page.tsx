import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveLiveMarketPrices } from "@/lib/market/price-service";
import { QuarterlyClient } from "@/components/quarterly/QuarterlyClient";
import type { CurrencyCode, Database } from "@/types/database";

type SnapshotRow = Database["public"]["Tables"]["quarterly_snapshots"]["Row"];

export default async function QuarterlyPage() {
  const configured = isSupabaseConfigured();
  let baseCurrency: CurrencyCode = "THB";
  let snapshots: SnapshotRow[] = [];
  let excludedOptionsCount = 0;

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const [profileRes, snapshotsRes, portfoliosRes, assetsRes, pricesRes] = await Promise.all([
        supabase.from("profiles").select("base_currency").eq("id", user.id).maybeSingle(),
        supabase
          .from("quarterly_snapshots")
          .select("*")
          .eq("user_id", user.id)
          .order("period_key", { ascending: false }),
        supabase
          .from("portfolios")
          .select("id, include_in_quarterly_snapshot, is_archived")
          .eq("user_id", user.id),
        supabase
          .from("assets")
          .select("symbol, asset_class, is_archived")
          .eq("user_id", user.id),
        supabase.from("market_prices").select("*"),
      ]);

      if (profileRes.data) {
        baseCurrency = profileRes.data.base_currency;
      }
      snapshots = snapshotsRes.data ?? [];
      excludedOptionsCount = (portfoliosRes.data ?? []).filter(
        (p) => !p.is_archived && !p.include_in_quarterly_snapshot
      ).length;

      // Warm live market price cache for snapshot creation & benchmark readiness
      const symbols = Array.from(
        new Set([
          ...(assetsRes.data ?? [])
            .filter((a) => !a.is_archived && a.asset_class !== "manual_asset")
            .map((a) => a.symbol),
          "USDTHB=X",
          "^GSPC",
          "^IXIC",
          "GTA_BAR_BUY",
          "GTA_ORNAMENT_BUY",
        ])
      );
      await resolveLiveMarketPrices(symbols, pricesRes.data ?? []);
    }
  }

  return (
    <QuarterlyClient
      snapshots={snapshots}
      baseCurrency={baseCurrency}
      supabaseConfigured={configured}
      excludedOptionsCount={excludedOptionsCount}
    />
  );
}

import { SettingsForm } from "@/components/settings/SettingsForm";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CurrencyCode, Database } from "@/types/database";

type AuditLogRow = Database["public"]["Tables"]["audit_logs"]["Row"];
type MarketPriceRow = Database["public"]["Tables"]["market_prices"]["Row"];

export default async function SettingsPage() {
  const configured = isSupabaseConfigured();
  let userEmail: string | null = null;
  let initialValues = {
    display_name: "เจ้าของพอร์ต",
    avatar_url: null as string | null,
    base_currency: "THB" as CurrencyCode,
    timezone: "Asia/Bangkok",
    price_refresh_minutes: 15 as 5 | 15 | 60,
    annual_investment_goal: "",
    annual_wealth_goal: "",
    show_goal_card: true,
    version: 1,
  };
  let auditLogs: AuditLogRow[] = [];
  let cachedPrices: MarketPriceRow[] = [];

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userEmail = user.email ?? null;
      const [profileRes, auditRes, pricesRes] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "display_name, avatar_url, base_currency, timezone, price_refresh_minutes, annual_investment_goal, annual_wealth_goal, show_goal_card, version"
          )
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("audit_logs")
          .select("*")
          .eq("user_id", user.id)
          .order("changed_at", { ascending: false })
          .limit(30),
        supabase
          .from("market_prices")
          .select("*")
          .order("fetched_at", { ascending: false })
          .limit(50),
      ]);

      if (profileRes.error?.code === "42703") {
        const { data: legacyProfile } = await supabase
          .from("profiles")
          .select(
            "display_name, base_currency, timezone, price_refresh_minutes, annual_investment_goal, annual_wealth_goal, show_goal_card, version"
          )
          .eq("id", user.id)
          .maybeSingle();
        if (legacyProfile) {
          initialValues = {
            display_name:
              legacyProfile.display_name ?? user.email?.split("@")[0] ?? "เจ้าของพอร์ต",
            avatar_url: null,
            base_currency: legacyProfile.base_currency,
            timezone: legacyProfile.timezone,
            price_refresh_minutes: legacyProfile.price_refresh_minutes,
            annual_investment_goal: legacyProfile.annual_investment_goal ?? "",
            annual_wealth_goal: legacyProfile.annual_wealth_goal ?? "",
            show_goal_card: legacyProfile.show_goal_card,
            version: legacyProfile.version,
          };
        }
      } else if (profileRes.data) {
        const profile = profileRes.data;
        initialValues = {
          display_name: profile.display_name ?? user.email?.split("@")[0] ?? "เจ้าของพอร์ต",
          avatar_url: profile.avatar_url ?? null,
          base_currency: profile.base_currency,
          timezone: profile.timezone,
          price_refresh_minutes: profile.price_refresh_minutes,
          annual_investment_goal: profile.annual_investment_goal ?? "",
          annual_wealth_goal: profile.annual_wealth_goal ?? "",
          show_goal_card: profile.show_goal_card,
          version: profile.version,
        };
      }

      auditLogs = auditRes.data ?? [];
      cachedPrices = pricesRes.data ?? [];
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-ink-primary">ตั้งค่าและข้อมูล</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          จัดการสกุลเงินฐาน เป้าหมายการลงทุนรายปี สถานะผู้ให้บริการราคาตลาด สำรองข้อมูล CSV/JSON และประวัติการแก้ไข (Audit Log)
        </p>
      </div>

      <SettingsForm
        initialValues={initialValues}
        userEmail={userEmail}
        supabaseConfigured={configured}
        auditLogs={auditLogs}
        cachedPrices={cachedPrices}
      />
    </div>
  );
}

import { SettingsForm } from "@/components/settings/SettingsForm";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CurrencyCode } from "@/types/database";

export default async function SettingsPage() {
  const configured = isSupabaseConfigured();
  let userEmail: string | null = null;
  let initialValues = {
    display_name: "เจ้าของพอร์ต",
    base_currency: "THB" as CurrencyCode,
    timezone: "Asia/Bangkok",
    price_refresh_minutes: 15 as 5 | 15 | 60,
    show_goal_card: true,
    version: 1,
  };

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userEmail = user.email ?? null;
      const { data: profile } = await supabase
        .from("profiles")
        .select(
          "display_name, base_currency, timezone, price_refresh_minutes, show_goal_card, version"
        )
        .eq("id", user.id)
        .maybeSingle();

      if (profile) {
        initialValues = {
          display_name: profile.display_name ?? user.email?.split("@")[0] ?? "เจ้าของพอร์ต",
          base_currency: profile.base_currency,
          timezone: profile.timezone,
          price_refresh_minutes: profile.price_refresh_minutes,
          show_goal_card: profile.show_goal_card,
          version: profile.version,
        };
      }
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-ink-primary">ตั้งค่าและข้อมูล</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          จัดการสกุลเงินฐาน เขตเวลา ความถี่การดึงราคาตลาด และความปลอดภัยของบัญชี
        </p>
      </div>

      <SettingsForm
        initialValues={initialValues}
        userEmail={userEmail}
        supabaseConfigured={configured}
      />
    </div>
  );
}

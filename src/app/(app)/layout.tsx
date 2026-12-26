import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const configured = isSupabaseConfigured();
  let userEmail: string | null = null;
  let displayName: string | null = null;
  let avatarUrl: string | null = null;
  let baseCurrency = "THB";

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userEmail = user.email ?? null;
      const { data: profile, error: profileErr } = await supabase
        .from("profiles")
        .select("display_name, avatar_url, base_currency")
        .eq("id", user.id)
        .maybeSingle();

      if (profileErr?.code === "42703") {
        const { data: legacyProfile } = await supabase
          .from("profiles")
          .select("display_name, base_currency")
          .eq("id", user.id)
          .maybeSingle();
        displayName = legacyProfile?.display_name ?? null;
        baseCurrency = legacyProfile?.base_currency ?? "THB";
      } else {
        displayName = profile?.display_name ?? null;
        avatarUrl = profile?.avatar_url ?? null;
        baseCurrency = profile?.base_currency ?? "THB";
      }
    }
  }

  return (
    <AppShell
      userEmail={userEmail}
      displayName={displayName}
      avatarUrl={avatarUrl}
      baseCurrency={baseCurrency}
      supabaseConfigured={configured}
    >
      {children}
    </AppShell>
  );
}

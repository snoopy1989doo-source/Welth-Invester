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
  let baseCurrency = "THB";

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userEmail = user.email ?? null;
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, base_currency")
        .eq("id", user.id)
        .maybeSingle();

      displayName = profile?.display_name ?? null;
      baseCurrency = profile?.base_currency ?? "THB";
    }
  }

  return (
    <AppShell
      userEmail={userEmail}
      displayName={displayName}
      baseCurrency={baseCurrency}
      supabaseConfigured={configured}
    >
      {children}
    </AppShell>
  );
}

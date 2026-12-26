import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  computeProviderStatuses,
  CORE_MARKET_SYMBOLS,
  getCachedPrices,
  getCompanyProfile,
  refreshMarketPrices,
  type MarketQuoteDTO,
} from "@/lib/market/price-service";
import type { FinnhubProfile } from "@/lib/market/finnhub";

const postBodySchema = z.object({
  symbols: z.array(z.string().trim().min(1).max(32)).max(100).optional(),
  force: z.boolean().optional(),
  includeProfile: z.boolean().optional(),
});

async function resolveTargetSymbols(
  requested: string[] | undefined,
  userId: string,
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
): Promise<string[]> {
  if (requested && requested.length > 0) {
    return Array.from(new Set(requested.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  }

  const { data: assets } = await supabase
    .from("assets")
    .select("symbol, price_provider")
    .eq("user_id", userId)
    .eq("is_archived", false);

  const assetSymbols = (assets ?? [])
    .filter((a) => a.price_provider !== "manual")
    .map((a) => a.symbol.trim().toUpperCase());

  return Array.from(new Set([...CORE_MARKET_SYMBOLS, ...assetSymbols]));
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured" },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const symbolsParam = searchParams.get("symbols");
  const requestedSymbols = symbolsParam
    ? symbolsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  const shouldRefresh =
    searchParams.get("refresh") === "1" || searchParams.get("refresh") === "true";
  const force =
    searchParams.get("force") === "1" || searchParams.get("force") === "true";

  const symbols = await resolveTargetSymbols(requestedSymbols, user.id, supabase);

  if (shouldRefresh) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("price_refresh_minutes")
      .eq("id", user.id)
      .maybeSingle();

    const ttlMinutes = profile?.price_refresh_minutes ?? 15;
    const result = await refreshMarketPrices({
      symbols,
      force,
      ttlMinutes,
      readClient: supabase,
    });

    return NextResponse.json(result);
  }

  const { quotes, rawRows } = await getCachedPrices(symbols, supabase);
  const providers = computeProviderStatuses(rawRows);
  return NextResponse.json({
    quotes,
    list: Object.values(quotes),
    providers,
    fetchedAt: new Date().toISOString(),
  });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured" },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: z.infer<typeof postBodySchema> = {};
  try {
    const raw = await request.text();
    if (raw.trim().length > 0) {
      const parsed = postBodySchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid request body", details: parsed.error.flatten() },
          { status: 400 }
        );
      }
      body = parsed.data;
    }
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("price_refresh_minutes")
    .eq("id", user.id)
    .maybeSingle();

  const symbols = await resolveTargetSymbols(body.symbols, user.id, supabase);
  const result = await refreshMarketPrices({
    symbols,
    force: body.force ?? false,
    ttlMinutes: profile?.price_refresh_minutes ?? 15,
    readClient: supabase,
  });

  if (body.includeProfile) {
    const equitySymbols = symbols
      .filter((s) => !s.startsWith("^") && !s.includes("=") && !s.startsWith("GTA_"))
      .slice(0, 10);

    const profiles: Record<string, FinnhubProfile | null> = {};
    await Promise.all(
      equitySymbols.map(async (sym) => {
        const prof = await getCompanyProfile(sym);
        profiles[sym] = prof;
        if (prof?.logoUrl && result.quotes[sym]) {
          (result.quotes[sym] as MarketQuoteDTO).logoUrl = prof.logoUrl;
        }
      })
    );

    return NextResponse.json({
      ...result,
      list: Object.values(result.quotes),
      profiles,
    });
  }

  return NextResponse.json(result);
}

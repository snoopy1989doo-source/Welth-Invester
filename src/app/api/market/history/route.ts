import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMarketHistory } from "@/lib/market/price-service";
import { VALID_TIMEFRAMES, type Timeframe } from "@/lib/market/yahoo";

function parseTimeframe(raw: string | null): Timeframe | null {
  if (!raw) return "1Y";
  const upper = raw.trim().toUpperCase();
  return (VALID_TIMEFRAMES as readonly string[]).includes(upper)
    ? (upper as Timeframe)
    : null;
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
  const symbol = searchParams.get("symbol")?.trim().toUpperCase();
  if (!symbol || symbol.length > 32) {
    return NextResponse.json(
      { error: "Missing or invalid `symbol` query parameter" },
      { status: 400 }
    );
  }

  const timeframe = parseTimeframe(searchParams.get("timeframe"));
  if (!timeframe) {
    return NextResponse.json(
      { error: `Invalid timeframe. Must be one of: ${VALID_TIMEFRAMES.join(", ")}` },
      { status: 400 }
    );
  }

  const force =
    searchParams.get("force") === "1" || searchParams.get("force") === "true";

  const history = await getMarketHistory(symbol, timeframe, {
    force,
    readClient: supabase,
  });

  return NextResponse.json(history);
}

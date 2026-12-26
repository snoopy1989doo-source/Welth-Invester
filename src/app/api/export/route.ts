import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ExportEntity =
  | "all"
  | "transactions"
  | "portfolios"
  | "cash_accounts"
  | "assets"
  | "manual_valuations"
  | "quarterly_snapshots";

const VALID_ENTITIES: readonly ExportEntity[] = [
  "all",
  "transactions",
  "portfolios",
  "cash_accounts",
  "assets",
  "manual_valuations",
  "quarterly_snapshots",
] as const;

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => escapeCsvCell(row[header])).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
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
  const format = (searchParams.get("format") ?? "json").toLowerCase();
  if (format !== "json" && format !== "csv") {
    return NextResponse.json(
      { error: "Invalid format. Supported values: json, csv" },
      { status: 400 }
    );
  }

  const entityRaw = (searchParams.get("entity") ?? "all").toLowerCase();
  if (!(VALID_ENTITIES as readonly string[]).includes(entityRaw)) {
    return NextResponse.json(
      { error: `Invalid entity. Supported values: ${VALID_ENTITIES.join(", ")}` },
      { status: 400 }
    );
  }
  const entity = entityRaw as ExportEntity;

  const [
    profileRes,
    portfoliosRes,
    cashAccountsRes,
    assetsRes,
    transactionsRes,
    manualValuationsRes,
    snapshotsRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("portfolios")
      .select("*")
      .eq("user_id", user.id)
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
      .order("trade_date", { ascending: false }),
    supabase
      .from("manual_valuations")
      .select("*")
      .eq("user_id", user.id)
      .order("valuation_date", { ascending: false }),
    supabase
      .from("quarterly_snapshots")
      .select("*")
      .eq("user_id", user.id)
      .order("period_key", { ascending: false }),
  ]);

  const portfolios = portfoliosRes.data ?? [];
  const cashAccounts = cashAccountsRes.data ?? [];
  const assets = assetsRes.data ?? [];
  const transactions = transactionsRes.data ?? [];
  const manualValuations = manualValuationsRes.data ?? [];
  const quarterlySnapshots = snapshotsRes.data ?? [];

  const today = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    const payload = {
      exportedAt: new Date().toISOString(),
      schemaVersion: "1.0",
      userId: user.id,
      profile: profileRes.data ?? null,
      portfolios,
      cashAccounts,
      assets,
      transactions,
      manualValuations,
      quarterlySnapshots,
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="wealth-investor-backup-${today}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // CSV Export
  let csv = "";

  if (entity === "transactions") {
    csv = rowsToCsv(
      [
        "id",
        "trade_date",
        "tx_type",
        "portfolio_id",
        "cash_account_id",
        "counter_cash_account_id",
        "asset_id",
        "quantity",
        "unit_price",
        "gross_amount",
        "commission",
        "vat_tax",
        "other_fees",
        "withholding_tax",
        "making_charge",
        "net_amount",
        "currency",
        "fx_rate_to_base",
        "counter_amount",
        "counter_currency",
        "split_ratio",
        "notes",
        "is_deleted",
        "created_at",
      ],
      transactions
    );
  } else if (entity === "portfolios") {
    csv = rowsToCsv(
      [
        "id",
        "name",
        "portfolio_type",
        "default_currency",
        "include_in_dashboard",
        "include_in_quarterly_snapshot",
        "description",
        "sort_order",
        "is_archived",
        "created_at",
      ],
      portfolios
    );
  } else if (entity === "cash_accounts") {
    csv = rowsToCsv(
      [
        "id",
        "portfolio_id",
        "name",
        "wallet_role",
        "currency",
        "current_balance",
        "is_archived",
        "created_at",
      ],
      cashAccounts
    );
  } else if (entity === "assets") {
    csv = rowsToCsv(
      [
        "id",
        "symbol",
        "name",
        "asset_class",
        "exchange",
        "currency",
        "purity",
        "weight_unit",
        "price_provider",
        "is_archived",
        "created_at",
      ],
      assets
    );
  } else if (entity === "manual_valuations") {
    csv = rowsToCsv(
      [
        "id",
        "portfolio_id",
        "asset_id",
        "valuation_date",
        "valuation_amount",
        "currency",
        "fx_rate_to_base",
        "notes",
        "created_at",
      ],
      manualValuations
    );
  } else if (entity === "quarterly_snapshots") {
    csv = rowsToCsv(
      [
        "id",
        "period_key",
        "snapshot_date",
        "base_currency",
        "fx_usd_thb",
        "total_assets_value",
        "net_invested_capital",
        "realized_pl",
        "unrealized_pl",
        "net_dividends",
        "fx_pl",
        "twr_percent",
        "sp500_return_percent",
        "nasdaq_return_percent",
        "source",
        "created_at",
      ],
      quarterlySnapshots
    );
  } else {
    // Unified "all" CSV combining all user records with a clear record_type discriminator
    const portfolioNameById = new Map(portfolios.map((p) => [p.id, p.name]));
    const assetSymbolById = new Map(assets.map((a) => [a.id, a.symbol]));

    const unifiedRows: Array<Record<string, unknown>> = [
      ...portfolios.map((p) => ({
        record_type: "portfolio",
        id: p.id,
        date: p.created_at.slice(0, 10),
        portfolio: p.name,
        symbol_or_name: p.portfolio_type,
        action_or_role: p.include_in_dashboard ? "dashboard_on" : "dashboard_off",
        quantity: "",
        unit_price: "",
        gross_amount: "",
        fees_and_taxes: "",
        net_amount: "",
        currency: p.default_currency,
        fx_rate: "",
        notes: p.description ?? "",
      })),
      ...cashAccounts.map((c) => ({
        record_type: "cash_account",
        id: c.id,
        date: c.updated_at.slice(0, 10),
        portfolio: portfolioNameById.get(c.portfolio_id) ?? c.portfolio_id,
        symbol_or_name: c.name,
        action_or_role: c.wallet_role,
        quantity: "",
        unit_price: "",
        gross_amount: "",
        fees_and_taxes: "",
        net_amount: c.current_balance,
        currency: c.currency,
        fx_rate: "",
        notes: c.is_archived ? "archived" : "active",
      })),
      ...assets.map((a) => ({
        record_type: "asset",
        id: a.id,
        date: a.created_at.slice(0, 10),
        portfolio: "",
        symbol_or_name: `${a.symbol} (${a.name})`,
        action_or_role: a.asset_class,
        quantity: "",
        unit_price: "",
        gross_amount: "",
        fees_and_taxes: "",
        net_amount: "",
        currency: a.currency,
        fx_rate: "",
        notes: `provider=${a.price_provider}`,
      })),
      ...transactions.map((t) => {
        const totalFees =
          Number(t.commission) +
          Number(t.vat_tax) +
          Number(t.other_fees) +
          Number(t.withholding_tax) +
          Number(t.making_charge);
        return {
          record_type: "transaction",
          id: t.id,
          date: t.trade_date,
          portfolio: portfolioNameById.get(t.portfolio_id) ?? t.portfolio_id,
          symbol_or_name: t.asset_id ? (assetSymbolById.get(t.asset_id) ?? t.asset_id) : "",
          action_or_role: t.is_deleted ? `${t.tx_type} (deleted)` : t.tx_type,
          quantity: t.quantity ?? "",
          unit_price: t.unit_price ?? "",
          gross_amount: t.gross_amount,
          fees_and_taxes: totalFees > 0 ? totalFees.toFixed(8) : "0",
          net_amount: t.net_amount,
          currency: t.currency,
          fx_rate: t.fx_rate_to_base ?? "",
          notes: t.notes ?? "",
        };
      }),
      ...manualValuations.map((m) => ({
        record_type: "manual_valuation",
        id: m.id,
        date: m.valuation_date,
        portfolio: portfolioNameById.get(m.portfolio_id) ?? m.portfolio_id,
        symbol_or_name: m.asset_id ? (assetSymbolById.get(m.asset_id) ?? m.asset_id) : "manual",
        action_or_role: "valuation",
        quantity: "",
        unit_price: "",
        gross_amount: m.valuation_amount,
        fees_and_taxes: "0",
        net_amount: m.valuation_amount,
        currency: m.currency,
        fx_rate: m.fx_rate_to_base ?? "",
        notes: m.notes ?? "",
      })),
      ...quarterlySnapshots.map((s) => ({
        record_type: "quarterly_snapshot",
        id: s.id,
        date: s.snapshot_date,
        portfolio: s.period_key,
        symbol_or_name: s.source,
        action_or_role: "snapshot",
        quantity: "",
        unit_price: "",
        gross_amount: s.net_invested_capital,
        fees_and_taxes: "0",
        net_amount: s.total_assets_value,
        currency: s.base_currency,
        fx_rate: s.fx_usd_thb,
        notes: `realized=${s.realized_pl}; unrealized=${s.unrealized_pl}; div=${s.net_dividends}`,
      })),
    ];

    csv = rowsToCsv(
      [
        "record_type",
        "id",
        "date",
        "portfolio",
        "symbol_or_name",
        "action_or_role",
        "quantity",
        "unit_price",
        "gross_amount",
        "fees_and_taxes",
        "net_amount",
        "currency",
        "fx_rate",
        "notes",
      ],
      unifiedRows
    );
  }

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="wealth-investor-${entity}-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

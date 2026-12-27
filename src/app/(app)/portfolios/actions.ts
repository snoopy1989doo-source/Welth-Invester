"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  formatSupabaseActionError,
  roundTo,
  toFixedString,
  toNum,
  validateCashSufficiency,
} from "@/lib/finance";
import type { AssetClass, PriceProvider } from "@/types/database";

const createPortfolioSchema = z.object({
  name: z.string().trim().min(1, "กรุณาระบุชื่อพอร์ต").max(80, "ชื่อพอร์ตยาวเกินไป"),
  icon: z.string().trim().max(120).optional().nullable(),
  portfolio_type: z.enum([
    "investment",
    "gold_precious",
    "manual_savings",
    "options_lightweight",
  ]),
  default_currency: z.enum(["THB", "USD"]),
  include_in_dashboard: z.boolean(),
  include_in_quarterly_snapshot: z.boolean(),
  description: z.string().trim().max(300).optional().nullable(),
  create_default_wallet: z.boolean().optional().default(true),
});

const updatePortfolioSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, "กรุณาระบุชื่อพอร์ต").max(80, "ชื่อพอร์ตยาวเกินไป"),
  icon: z.string().trim().max(120).optional().nullable(),
  portfolio_type: z.enum([
    "investment",
    "gold_precious",
    "manual_savings",
    "options_lightweight",
  ]),
  default_currency: z.enum(["THB", "USD"]),
  include_in_dashboard: z.boolean(),
  include_in_quarterly_snapshot: z.boolean(),
  description: z.string().trim().max(300).optional().nullable(),
  is_archived: z.boolean().optional(),
  version: z.coerce.number().int().positive(),
});

const recordValuationSchema = z.object({
  portfolio_id: z.string().uuid(),
  asset_id: z.string().uuid().optional().nullable(),
  valuation_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  valuation_amount: z.coerce.number().min(0, "มูลค่าประเมินต้องไม่ติดลบ"),
  currency: z.enum(["THB", "USD"]),
  fx_rate_to_base: z.coerce.number().positive().optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export interface ActionResult<T = undefined> {
  ok: boolean;
  message: string;
  conflict?: boolean;
  data?: T;
}

export async function createPortfolioAction(
  payload: z.input<typeof createPortfolioSchema>
): Promise<ActionResult<{ id: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = createPortfolioSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };
  }

  // Place newly created portfolio at the end of the user's current sort order
  const { data: existingLast } = await supabase
    .from("portfolios")
    .select("sort_order")
    .eq("user_id", user.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextSortOrder = existingLast ? existingLast.sort_order + 1 : 0;

  const { data: portfolio, error } = await supabase
    .from("portfolios")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      icon: parsed.data.icon || null,
      portfolio_type: parsed.data.portfolio_type,
      default_currency: parsed.data.default_currency,
      include_in_dashboard: parsed.data.include_in_dashboard,
      include_in_quarterly_snapshot: parsed.data.include_in_quarterly_snapshot,
      description: parsed.data.description || null,
      sort_order: nextSortOrder,
    })
    .select("id")
    .single();

  if (error || !portfolio) {
    console.error("[createPortfolioAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(
        error,
        "ไม่สามารถสร้างพอร์ตได้",
        "มีชื่อพอร์ตนี้อยู่แล้ว กรุณาใช้ชื่ออื่น"
      ),
    };
  }

  let walletWarning = "";
  if (parsed.data.create_default_wallet) {
    const { error: walletErr } = await supabase.from("cash_accounts").insert({
      user_id: user.id,
      portfolio_id: portfolio.id,
      name: `เงินสดหลัก (${parsed.data.default_currency})`,
      wallet_role: "main",
      currency: parsed.data.default_currency,
      current_balance: "0.00000000",
    });
    if (walletErr) {
      console.error("[createPortfolioAction:defaultWallet]", walletErr);
      walletWarning = ` (แต่สร้างกระเป๋าเงินสดเริ่มต้นไม่สำเร็จ: ${formatSupabaseActionError(walletErr, "กรุณาสร้างกระเป๋าในหน้าเงินสด")})`;
    }
  }

  revalidatePath("/portfolios");
  revalidatePath("/cash");
  revalidatePath("/");

  return {
    ok: true,
    message: `สร้างพอร์ต "${parsed.data.name}" เรียบร้อยแล้ว${walletWarning}`,
    data: { id: portfolio.id },
  };
}

export async function updatePortfolioAction(
  payload: z.input<typeof updatePortfolioSchema>
): Promise<ActionResult<{ version: number }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = updatePortfolioSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };
  }

  const { data, error } = await supabase
    .from("portfolios")
    .update({
      name: parsed.data.name,
      icon: parsed.data.icon ?? null,
      portfolio_type: parsed.data.portfolio_type,
      default_currency: parsed.data.default_currency,
      include_in_dashboard: parsed.data.include_in_dashboard,
      include_in_quarterly_snapshot: parsed.data.include_in_quarterly_snapshot,
      description: parsed.data.description || null,
      ...(parsed.data.is_archived !== undefined ? { is_archived: parsed.data.is_archived } : {}),
    })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .eq("version", parsed.data.version)
    .select("version")
    .maybeSingle();

  if (error) {
    console.error("[updatePortfolioAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(
        error,
        "ไม่สามารถบันทึกการแก้ไขพอร์ตได้",
        "มีชื่อพอร์ตนี้อยู่แล้ว กรุณาใช้ชื่ออื่น"
      ),
    };
  }

  if (!data) {
    return {
      ok: false,
      conflict: true,
      message:
        "ตรวจพบการแก้ไขพอร์ตจากอุปกรณ์อื่น กรุณารีเฟรชหน้าเพื่อดึงข้อมูลล่าสุดก่อนบันทึกใหม่",
    };
  }

  revalidatePath("/portfolios");
  revalidatePath(`/portfolios/${parsed.data.id}`);
  revalidatePath("/");

  return {
    ok: true,
    message: "บันทึกการตั้งค่าพอร์ตเรียบร้อยแล้ว",
    data: { version: data.version },
  };
}

const reorderPortfoliosSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1),
});

export async function reorderPortfoliosAction(
  orderedIds: string[]
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = reorderPortfoliosSchema.safeParse({ orderedIds });
  if (!parsed.success) {
    return { ok: false, message: "ลำดับพอร์ตไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };
  }

  const results = await Promise.all(
    parsed.data.orderedIds.map((id, index) =>
      supabase
        .from("portfolios")
        .update({ sort_order: index })
        .eq("id", id)
        .eq("user_id", user.id)
    )
  );

  const firstError = results.find((r) => r.error)?.error;
  if (firstError) {
    console.error("[reorderPortfoliosAction]", firstError);
    return {
      ok: false,
      message: formatSupabaseActionError(firstError, "ไม่สามารถบันทึกลำดับพอร์ตได้"),
    };
  }

  revalidatePath("/portfolios");
  revalidatePath("/");
  revalidatePath("/cash");
  revalidatePath("/transactions");

  return {
    ok: true,
    message: "บันทึกลำดับการจัดวางพอร์ตเรียบร้อยแล้ว",
  };
}

const addHoldingSchema = z.object({
  portfolio_id: z.string().uuid("กรุณาเลือกพอร์ต"),
  symbol: z
    .string()
    .trim()
    .min(1, "กรุณาระบุสัญลักษณ์สินทรัพย์ เช่น WMT, AAPL")
    .max(30)
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().max(120).optional().nullable(),
  asset_class: z.enum([
    "us_stock",
    "us_etf",
    "gold_bar",
    "gold_ornament",
    "silver",
    "manual_asset",
  ]),
  quantity: z.coerce.number().positive("จำนวนสินทรัพย์ต้องมากกว่า 0"),
  avg_cost: z.coerce.number().min(0, "ต้นทุนต่อหน่วยต้องไม่ติดลบ"),
  total_cost: z.coerce.number().positive("ต้นทุนรวมต้องมากกว่า 0"),
  currency: z.enum(["USD", "THB"]),
  fx_rate_to_base: z.coerce.number().positive().optional().nullable(),
  trade_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  making_charge: z.coerce.number().min(0).optional().default(0),
  mode: z.enum(["opening_balance", "buy_from_cash"]).default("opening_balance"),
  cash_account_id: z.string().uuid().optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

function getDefaultPriceProvider(assetClass: AssetClass): PriceProvider {
  switch (assetClass) {
    case "us_stock":
    case "us_etf":
      return "finnhub";
    case "gold_bar":
    case "gold_ornament":
      return "gta_th";
    case "silver":
      return "yahoo";
    case "manual_asset":
      return "manual";
  }
}

export async function addHoldingToPortfolioAction(
  payload: z.input<typeof addHoldingSchema>
): Promise<ActionResult<{ assetId: string; symbol: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = addHoldingSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลสินทรัพย์ไม่ถูกต้อง" };
  }

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };
  }

  // 1. Find or create the asset in public.assets
  const { data: existingAsset, error: findAssetErr } = await supabase
    .from("assets")
    .select("id, symbol")
    .eq("user_id", user.id)
    .eq("symbol", d.symbol)
    .eq("asset_class", d.asset_class)
    .maybeSingle();

  if (findAssetErr) {
    console.error("[addHoldingToPortfolioAction:findAsset]", findAssetErr);
    return {
      ok: false,
      message: formatSupabaseActionError(findAssetErr, "ไม่สามารถตรวจสอบข้อมูลสินทรัพย์ได้"),
    };
  }

  let assetId = existingAsset?.id ?? "";
  if (!assetId) {
    const isPrecious =
      d.asset_class === "gold_bar" ||
      d.asset_class === "gold_ornament" ||
      d.asset_class === "silver";

    const { data: createdAsset, error: createAssetErr } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        symbol: d.symbol,
        name: d.name && d.name.length > 0 ? d.name : d.symbol,
        asset_class: d.asset_class,
        exchange:
          d.asset_class === "us_stock" || d.asset_class === "us_etf"
            ? "US"
            : d.asset_class === "gold_bar" || d.asset_class === "gold_ornament"
              ? "GTA"
              : null,
        currency: d.currency,
        logo_url:
          d.asset_class === "us_stock" || d.asset_class === "us_etf"
            ? `https://assets.parqet.com/logos/symbol/${encodeURIComponent(d.symbol)}?format=png`
            : null,
        purity:
          d.asset_class === "gold_bar" || d.asset_class === "gold_ornament"
            ? "0.9650"
            : d.asset_class === "silver"
              ? "0.9990"
              : null,
        weight_unit: isPrecious
          ? d.asset_class === "silver"
            ? "troy_oz"
            : "baht_gold"
          : null,
        price_provider: getDefaultPriceProvider(d.asset_class),
      })
      .select("id")
      .single();

    if (createAssetErr || !createdAsset) {
      console.error("[addHoldingToPortfolioAction:createAsset]", createAssetErr);
      return {
        ok: false,
        message: formatSupabaseActionError(createAssetErr, "ไม่สามารถสร้างสินทรัพย์ใหม่ได้"),
      };
    }
    assetId = createdAsset.id;
  }

  const totalCost = roundTo(d.total_cost, 8);
  const makingCharge = roundTo(d.making_charge, 8);
  const grossBuy = roundTo(Math.max(0, totalCost - makingCharge), 8);
  const unitPrice = d.avg_cost > 0 ? roundTo(d.avg_cost, 8) : roundTo(grossBuy / d.quantity, 8);
  const fxStr = d.fx_rate_to_base ? toFixedString(d.fx_rate_to_base, 8) : null;

  if (d.mode === "opening_balance") {
    // 2A. Find or create a matching currency wallet in this portfolio
    const { data: matchingWallets } = await supabase
      .from("cash_accounts")
      .select("*")
      .eq("user_id", user.id)
      .eq("portfolio_id", d.portfolio_id)
      .eq("currency", d.currency)
      .eq("is_archived", false)
      .order("created_at", { ascending: true });

    let walletId =
      matchingWallets?.find((w) => w.wallet_role === "main")?.id ??
      matchingWallets?.[0]?.id ??
      "";

    if (!walletId) {
      const { data: createdWallet, error: walletErr } = await supabase
        .from("cash_accounts")
        .insert({
          user_id: user.id,
          portfolio_id: d.portfolio_id,
          name: `เงินสดหลัก (${d.currency})`,
          wallet_role: "main",
          currency: d.currency,
          current_balance: "0.00000000",
        })
        .select("id")
        .single();

      if (walletErr || !createdWallet) {
        console.error("[addHoldingToPortfolioAction:createWallet]", walletErr);
        return {
          ok: false,
          message: formatSupabaseActionError(
            walletErr,
            "ไม่สามารถสร้างกระเป๋าเงินสดรองรับการยกยอดได้"
          ),
        };
      }
      walletId = createdWallet.id;
    }

    // Insert paired deposit (increases Net Invested Capital, net cash delta = 0 with buy)
    const { data: depositTx, error: depErr } = await supabase
      .from("transactions")
      .insert({
        user_id: user.id,
        portfolio_id: d.portfolio_id,
        cash_account_id: walletId,
        tx_type: "deposit",
        trade_date: d.trade_date,
        gross_amount: toFixedString(totalCost, 8),
        net_amount: toFixedString(totalCost, 8),
        currency: d.currency,
        fx_rate_to_base: fxStr,
        notes: `ยกยอดต้นทุนสินทรัพย์: ${d.symbol}`,
      })
      .select("id")
      .single();

    if (depErr || !depositTx) {
      console.error("[addHoldingToPortfolioAction:deposit]", depErr);
      return {
        ok: false,
        message: formatSupabaseActionError(depErr, "ไม่สามารถบันทึกเงินต้นสำหรับยกยอดได้"),
      };
    }

    // Insert buy leg
    const { error: buyErr } = await supabase.from("transactions").insert({
      user_id: user.id,
      portfolio_id: d.portfolio_id,
      cash_account_id: walletId,
      asset_id: assetId,
      tx_type: "buy",
      trade_date: d.trade_date,
      quantity: toFixedString(d.quantity, 8),
      unit_price: toFixedString(unitPrice, 8),
      gross_amount: toFixedString(grossBuy, 8),
      making_charge: toFixedString(makingCharge, 8),
      net_amount: toFixedString(totalCost, 8),
      currency: d.currency,
      fx_rate_to_base: fxStr,
      notes: d.notes || `ยกยอดสินทรัพย์ ${d.symbol}`,
    });

    if (buyErr) {
      console.error("[addHoldingToPortfolioAction:buy]", buyErr);
      // Rollback paired deposit so ledger stays balanced
      await supabase
        .from("transactions")
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq("id", depositTx.id)
        .eq("user_id", user.id);
      return {
        ok: false,
        message: formatSupabaseActionError(buyErr, "ไม่สามารถบันทึกรายการถือครองสินทรัพย์ได้"),
      };
    }
  } else {
    // 2B. Buy directly from existing cash wallet (strict non-negative cash check)
    if (!d.cash_account_id) {
      return { ok: false, message: "กรุณาเลือกกระเป๋าเงินสดที่จะตัดยอดซื้อ" };
    }

    const { data: wallet, error: walletFetchErr } = await supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", d.cash_account_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (walletFetchErr || !wallet) {
      return {
        ok: false,
        message: formatSupabaseActionError(walletFetchErr, "ไม่พบกระเป๋าเงินสดที่เลือก"),
      };
    }

    if (wallet.currency !== d.currency) {
      return {
        ok: false,
        message: `สกุลเงินของกระเป๋า (${wallet.currency}) ไม่ตรงกับสกุลเงินสินทรัพย์ (${d.currency})`,
      };
    }

    const check = validateCashSufficiency(wallet.current_balance, totalCost);
    if (!check.sufficient) {
      return {
        ok: false,
        message: `ยอดเงินสดใน "${wallet.name}" ไม่เพียงพอ (คงเหลือ ${check.currentBalance.toFixed(2)} ขาดอีก ${check.shortfall.toFixed(2)} ${wallet.currency}) — สามารถติ๊ก "ยกยอดสินทรัพย์ที่ถืออยู่แล้ว" หรือไปเติมเงินในหน้าเงินสด`,
      };
    }

    const nextBalance = roundTo(check.currentBalance - totalCost, 8);
    const { data: updatedWallet, error: updWalletErr } = await supabase
      .from("cash_accounts")
      .update({ current_balance: toFixedString(nextBalance, 8) })
      .eq("id", wallet.id)
      .eq("user_id", user.id)
      .eq("version", wallet.version)
      .select("id")
      .maybeSingle();

    if (updWalletErr || !updatedWallet) {
      return {
        ok: false,
        conflict: !updWalletErr,
        message: updWalletErr
          ? formatSupabaseActionError(updWalletErr, "ไม่สามารถตัดยอดกระเป๋าเงินสดได้")
          : "ยอดเงินสดเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชแล้วลองใหม่",
      };
    }

    const { error: buyErr } = await supabase.from("transactions").insert({
      user_id: user.id,
      portfolio_id: d.portfolio_id,
      cash_account_id: wallet.id,
      asset_id: assetId,
      tx_type: "buy",
      trade_date: d.trade_date,
      quantity: toFixedString(d.quantity, 8),
      unit_price: toFixedString(unitPrice, 8),
      gross_amount: toFixedString(grossBuy, 8),
      making_charge: toFixedString(makingCharge, 8),
      net_amount: toFixedString(totalCost, 8),
      currency: d.currency,
      fx_rate_to_base: fxStr,
      notes: d.notes || null,
    });

    if (buyErr) {
      console.error("[addHoldingToPortfolioAction:buyFromCash]", buyErr);
      await supabase
        .from("cash_accounts")
        .update({ current_balance: wallet.current_balance })
        .eq("id", wallet.id)
        .eq("user_id", user.id);
      return {
        ok: false,
        message: formatSupabaseActionError(buyErr, "ไม่สามารถบันทึกรายการซื้อได้"),
      };
    }
  }

  revalidatePath(`/portfolios/${d.portfolio_id}`);
  revalidatePath("/portfolios");
  revalidatePath("/cash");
  revalidatePath("/assets");
  revalidatePath("/transactions");
  revalidatePath("/");

  return {
    ok: true,
    message: `เพิ่ม ${d.symbol} เข้าพอร์ตเรียบร้อยแล้ว`,
    data: { assetId, symbol: d.symbol },
  };
}

export async function recordManualValuationAction(
  payload: z.input<typeof recordValuationSchema>
): Promise<ActionResult<{ id: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = recordValuationSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };
  }

  const { data, error } = await supabase
    .from("manual_valuations")
    .insert({
      user_id: user.id,
      portfolio_id: parsed.data.portfolio_id,
      asset_id: parsed.data.asset_id ?? null,
      valuation_date: parsed.data.valuation_date,
      valuation_amount: toFixedString(parsed.data.valuation_amount, 8),
      currency: parsed.data.currency,
      fx_rate_to_base: parsed.data.fx_rate_to_base
        ? toFixedString(parsed.data.fx_rate_to_base, 8)
        : null,
      notes: parsed.data.notes || null,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[recordManualValuationAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(error, "ไม่สามารถบันทึกมูลค่าประเมินได้"),
    };
  }

  revalidatePath(`/portfolios/${parsed.data.portfolio_id}`);
  revalidatePath("/portfolios");
  if (parsed.data.asset_id) {
    revalidatePath(`/assets/${parsed.data.asset_id}`);
  }
  revalidatePath("/assets");
  revalidatePath("/");

  return {
    ok: true,
    message: "บันทึกจุดประเมินมูลค่าเรียบร้อยแล้ว (เก็บประวัติย้อนหลังครบทุกงวด)",
    data: { id: data.id },
  };
}

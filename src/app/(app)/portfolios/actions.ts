"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatSupabaseActionError, toFixedString } from "@/lib/finance";

const createPortfolioSchema = z.object({
  name: z.string().trim().min(1, "กรุณาระบุชื่อพอร์ต").max(80, "ชื่อพอร์ตยาวเกินไป"),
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

  const { data: portfolio, error } = await supabase
    .from("portfolios")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      portfolio_type: parsed.data.portfolio_type,
      default_currency: parsed.data.default_currency,
      include_in_dashboard: parsed.data.include_in_dashboard,
      include_in_quarterly_snapshot: parsed.data.include_in_quarterly_snapshot,
      description: parsed.data.description || null,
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

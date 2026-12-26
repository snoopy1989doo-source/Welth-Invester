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
import type { CurrencyCode } from "@/types/database";

export interface InsufficientCashInfo {
  walletId: string;
  walletName: string;
  currency: CurrencyCode;
  currentBalance: number;
  requiredAmount: number;
  shortfall: number;
}

export interface CashActionResult<T = undefined> {
  ok: boolean;
  message: string;
  conflict?: boolean;
  insufficientCash?: InsufficientCashInfo;
  data?: T;
}

const createWalletSchema = z.object({
  portfolio_id: z.string().uuid("กรุณาเลือกพอร์ต"),
  name: z.string().trim().min(1, "กรุณาระบุชื่อกระเป๋า").max(80),
  wallet_role: z.enum(["main", "dip_reserve", "dividend_pool", "other"]),
  currency: z.enum(["THB", "USD"]),
});

const updateWalletSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, "กรุณาระบุชื่อกระเป๋า").max(80),
  wallet_role: z.enum(["main", "dip_reserve", "dividend_pool", "other"]),
  is_archived: z.boolean().optional(),
  version: z.coerce.number().int().positive(),
});

const deleteWalletSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

const depositWithdrawSchema = z.object({
  wallet_id: z.string().uuid("กรุณาเลือกกระเป๋าเงินสด"),
  trade_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  amount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0"),
  fee: z.coerce.number().min(0).optional().default(0),
  fx_rate_to_base: z.coerce.number().positive().optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

const internalTransferSchema = z.object({
  source_wallet_id: z.string().uuid("กรุณาเลือกกระเป๋าต้นทาง"),
  dest_wallet_id: z.string().uuid("กรุณาเลือกกระเป๋าปลายทาง"),
  trade_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  amount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0"),
  fee: z.coerce.number().min(0).optional().default(0),
  notes: z.string().trim().max(300).optional().nullable(),
});

const fxExchangeSchema = z.object({
  source_wallet_id: z.string().uuid("กรุณาเลือกกระเป๋าต้นทาง"),
  dest_wallet_id: z.string().uuid("กรุณาเลือกกระเป๋าปลายทาง"),
  trade_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  source_amount: z.coerce.number().positive("ยอดเงินต้นทางต้องมากกว่า 0"),
  dest_amount: z.coerce.number().positive("ยอดเงินปลายทางต้องมากกว่า 0"),
  fx_rate_usd_thb: z.coerce.number().positive("อัตราแลกเปลี่ยนต้องมากกว่า 0"),
  fee: z.coerce.number().min(0).optional().default(0),
  notes: z.string().trim().max(300).optional().nullable(),
});

function revalidateCashRoutes(portfolioIds: string[]) {
  revalidatePath("/cash");
  revalidatePath("/portfolios");
  revalidatePath("/transactions");
  revalidatePath("/");
  for (const id of new Set(portfolioIds)) {
    revalidatePath(`/portfolios/${id}`);
  }
}

export async function createCashAccountAction(
  payload: z.input<typeof createWalletSchema>
): Promise<CashActionResult<{ id: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = createWalletSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data, error } = await supabase
    .from("cash_accounts")
    .insert({
      user_id: user.id,
      portfolio_id: parsed.data.portfolio_id,
      name: parsed.data.name,
      wallet_role: parsed.data.wallet_role,
      currency: parsed.data.currency,
      current_balance: "0.00000000",
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[createCashAccountAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(
        error,
        "ไม่สามารถสร้างกระเป๋าเงินสดได้",
        "มีกระเป๋าชื่อนี้ในพอร์ตแล้ว กรุณาใช้ชื่ออื่น"
      ),
    };
  }

  revalidateCashRoutes([parsed.data.portfolio_id]);
  return {
    ok: true,
    message: `สร้างกระเป๋า "${parsed.data.name}" (${parsed.data.currency}) เรียบร้อยแล้ว`,
    data: { id: data.id },
  };
}

export async function updateCashAccountAction(
  payload: z.input<typeof updateWalletSchema>
): Promise<CashActionResult<{ version: number }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = updateWalletSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data, error } = await supabase
    .from("cash_accounts")
    .update({
      name: parsed.data.name,
      wallet_role: parsed.data.wallet_role,
      ...(parsed.data.is_archived !== undefined ? { is_archived: parsed.data.is_archived } : {}),
    })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .eq("version", parsed.data.version)
    .select("version, portfolio_id")
    .maybeSingle();

  if (error) {
    console.error("[updateCashAccountAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(error, "ไม่สามารถแก้ไขกระเป๋าเงินสดได้"),
    };
  }
  if (!data) {
    return {
      ok: false,
      conflict: true,
      message: "ตรวจพบการแก้ไขกระเป๋าเงินสดจากอุปกรณ์อื่น กรุณารีเฟรชหน้าก่อนบันทึกใหม่",
    };
  }

  revalidateCashRoutes([data.portfolio_id]);
  return {
    ok: true,
    message: "บันทึกการแก้ไขกระเป๋าเงินสดเรียบร้อยแล้ว",
    data: { version: data.version },
  };
}

export async function deleteCashAccountAction(
  payload: z.input<typeof deleteWalletSchema>
): Promise<CashActionResult<{ mode: "deleted" | "archived" }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = deleteWalletSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data: wallet, error: fetchErr } = await supabase
    .from("cash_accounts")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchErr) {
    console.error("[deleteCashAccountAction:fetch]", fetchErr);
    return {
      ok: false,
      message: formatSupabaseActionError(fetchErr, "ไม่สามารถตรวจสอบกระเป๋าเงินสดได้"),
    };
  }
  if (!wallet) {
    return { ok: false, message: "ไม่พบกระเป๋าเงินสดนี้" };
  }
  if (wallet.version !== parsed.data.version) {
    return {
      ok: false,
      conflict: true,
      message: "กระเป๋าเงินสดถูกแก้ไขจากอุปกรณ์อื่น กรุณารีเฟรชหน้าแล้วลองใหม่",
    };
  }

  if (toNum(wallet.current_balance, 0) > 0.0000001) {
    return {
      ok: false,
      message: `ไม่สามารถลบกระเป๋า "${wallet.name}" ได้ เนื่องจากยังมียอดคงเหลือ ${toNum(wallet.current_balance, 0).toFixed(2)} ${wallet.currency} กรุณาถอนหรือโอนเงินออกให้เหลือ 0 ก่อน`,
    };
  }

  // Check if any transaction references this wallet (either primary or counter leg)
  const [{ count: primaryCount }, { count: counterCount }] = await Promise.all([
    supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("cash_account_id", wallet.id),
    supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("counter_cash_account_id", wallet.id),
  ]);

  const txCount = (primaryCount ?? 0) + (counterCount ?? 0);

  if (txCount === 0) {
    const { error: delErr } = await supabase
      .from("cash_accounts")
      .delete()
      .eq("id", wallet.id)
      .eq("user_id", user.id)
      .eq("version", parsed.data.version);

    if (delErr) {
      console.error("[deleteCashAccountAction:delete]", delErr);
      return {
        ok: false,
        message: formatSupabaseActionError(delErr, "ไม่สามารถลบกระเป๋าเงินสดได้"),
      };
    }

    revalidateCashRoutes([wallet.portfolio_id]);
    return {
      ok: true,
      message: `ลบกระเป๋า "${wallet.name}" เรียบร้อยแล้ว`,
      data: { mode: "deleted" },
    };
  }

  const { data: archived, error: archErr } = await supabase
    .from("cash_accounts")
    .update({ is_archived: true })
    .eq("id", wallet.id)
    .eq("user_id", user.id)
    .eq("version", parsed.data.version)
    .select("id")
    .maybeSingle();

  if (archErr || !archived) {
    if (archErr) console.error("[deleteCashAccountAction:archive]", archErr);
    return {
      ok: false,
      conflict: !archErr,
      message: archErr
        ? formatSupabaseActionError(archErr, "ไม่สามารถเก็บกระเป๋าเข้าคลังได้")
        : "กระเป๋าเงินสดถูกแก้ไขจากอุปกรณ์อื่น กรุณารีเฟรชหน้าแล้วลองใหม่",
    };
  }

  revalidateCashRoutes([wallet.portfolio_id]);
  return {
    ok: true,
    message: `เก็บกระเป๋า "${wallet.name}" เข้าคลังเรียบร้อยแล้ว (รักษาประวัติธุรกรรมเดิมไว้ครบถ้วน)`,
    data: { mode: "archived" },
  };
}

export async function recordCashDepositAction(
  payload: z.input<typeof depositWithdrawSchema>
): Promise<CashActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = depositWithdrawSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data: wallet } = await supabase
    .from("cash_accounts")
    .select("*")
    .eq("id", parsed.data.wallet_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!wallet) return { ok: false, message: "ไม่พบกระเป๋าเงินสดที่เลือก" };

  const netCredit = roundTo(Math.max(0, parsed.data.amount - parsed.data.fee), 8);
  if (netCredit <= 0) {
    return { ok: false, message: "ยอดเงินสุทธิหลังหักค่าธรรมเนียมต้องมากกว่า 0" };
  }

  const nextBalance = roundTo(toNum(wallet.current_balance, 0) + netCredit, 8);

  const { data: updatedWallet, error: updateErr } = await supabase
    .from("cash_accounts")
    .update({ current_balance: toFixedString(nextBalance, 8) })
    .eq("id", wallet.id)
    .eq("user_id", user.id)
    .eq("version", wallet.version)
    .select("id")
    .maybeSingle();

  if (updateErr || !updatedWallet) {
    if (updateErr) console.error("[recordCashDepositAction:wallet]", updateErr);
    return {
      ok: false,
      conflict: !updateErr,
      message: updateErr
        ? formatSupabaseActionError(updateErr, "ไม่สามารถปรับยอดเงินสดได้")
        : "ยอดเงินสดมีการเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชแล้วลองใหม่",
    };
  }

  const { error: txErr } = await supabase.from("transactions").insert({
    user_id: user.id,
    portfolio_id: wallet.portfolio_id,
    cash_account_id: wallet.id,
    tx_type: "deposit",
    trade_date: parsed.data.trade_date,
    gross_amount: toFixedString(parsed.data.amount, 8),
    other_fees: toFixedString(parsed.data.fee, 8),
    net_amount: toFixedString(netCredit, 8),
    currency: wallet.currency,
    fx_rate_to_base: parsed.data.fx_rate_to_base
      ? toFixedString(parsed.data.fx_rate_to_base, 8)
      : null,
    notes: parsed.data.notes || null,
  });

  if (txErr) {
    console.error("[recordCashDepositAction:tx]", txErr);
    // Rollback cash balance
    await supabase
      .from("cash_accounts")
      .update({ current_balance: wallet.current_balance })
      .eq("id", wallet.id)
      .eq("user_id", user.id);
    return {
      ok: false,
      message: formatSupabaseActionError(txErr, "ไม่สามารถบันทึกรายการฝากเงินได้"),
    };
  }

  revalidateCashRoutes([wallet.portfolio_id]);
  return {
    ok: true,
    message: `ฝากเงินเข้า "${wallet.name}" สำเร็จ (เพิ่มเงินลงทุนสุทธิ ไม่นับเป็นกำไร)`,
  };
}

export async function recordCashWithdrawalAction(
  payload: z.input<typeof depositWithdrawSchema>
): Promise<CashActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = depositWithdrawSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data: wallet } = await supabase
    .from("cash_accounts")
    .select("*")
    .eq("id", parsed.data.wallet_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!wallet) return { ok: false, message: "ไม่พบกระเป๋าเงินสดที่เลือก" };

  const totalOutflow = roundTo(parsed.data.amount + parsed.data.fee, 8);
  const check = validateCashSufficiency(wallet.current_balance, totalOutflow);

  if (!check.sufficient) {
    return {
      ok: false,
      message: `ยอดเงินสดใน "${wallet.name}" ไม่เพียงพอ (ขาดอีก ${check.shortfall.toFixed(2)} ${wallet.currency})`,
      insufficientCash: {
        walletId: wallet.id,
        walletName: wallet.name,
        currency: wallet.currency,
        currentBalance: check.currentBalance,
        requiredAmount: check.requiredAmount,
        shortfall: check.shortfall,
      },
    };
  }

  const nextBalance = roundTo(check.currentBalance - totalOutflow, 8);

  const { data: updatedWallet, error: updateErr } = await supabase
    .from("cash_accounts")
    .update({ current_balance: toFixedString(nextBalance, 8) })
    .eq("id", wallet.id)
    .eq("user_id", user.id)
    .eq("version", wallet.version)
    .select("id")
    .maybeSingle();

  if (updateErr || !updatedWallet) {
    if (updateErr) console.error("[recordCashDepositAction:wallet]", updateErr);
    return {
      ok: false,
      conflict: !updateErr,
      message: updateErr
        ? formatSupabaseActionError(updateErr, "ไม่สามารถปรับยอดเงินสดได้")
        : "ยอดเงินสดมีการเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชแล้วลองใหม่",
    };
  }

  const { error: txErr } = await supabase.from("transactions").insert({
    user_id: user.id,
    portfolio_id: wallet.portfolio_id,
    cash_account_id: wallet.id,
    tx_type: "withdrawal",
    trade_date: parsed.data.trade_date,
    gross_amount: toFixedString(parsed.data.amount, 8),
    other_fees: toFixedString(parsed.data.fee, 8),
    net_amount: toFixedString(totalOutflow, 8),
    currency: wallet.currency,
    fx_rate_to_base: parsed.data.fx_rate_to_base
      ? toFixedString(parsed.data.fx_rate_to_base, 8)
      : null,
    notes: parsed.data.notes || null,
  });

  if (txErr) {
    console.error("[recordCashWithdrawalAction:tx]", txErr);
    await supabase
      .from("cash_accounts")
      .update({ current_balance: wallet.current_balance })
      .eq("id", wallet.id)
      .eq("user_id", user.id);
    return {
      ok: false,
      message: formatSupabaseActionError(txErr, "ไม่สามารถบันทึกรายการถอนเงินได้"),
    };
  }

  revalidateCashRoutes([wallet.portfolio_id]);
  return {
    ok: true,
    message: `ถอนเงินจาก "${wallet.name}" เรียบร้อยแล้ว`,
  };
}

export async function recordInternalTransferAction(
  payload: z.input<typeof internalTransferSchema>
): Promise<CashActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = internalTransferSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  if (parsed.data.source_wallet_id === parsed.data.dest_wallet_id) {
    return { ok: false, message: "กระเป๋าต้นทางและปลายทางต้องเป็นคนละกระเป๋า" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const [{ data: source }, { data: dest }] = await Promise.all([
    supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", parsed.data.source_wallet_id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", parsed.data.dest_wallet_id)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (!source || !dest) return { ok: false, message: "ไม่พบกระเป๋าต้นทางหรือปลายทาง" };

  if (source.currency !== dest.currency) {
    return {
      ok: false,
      message: "การโอนภายในต้องเป็นสกุลเงินเดียวกัน หากต่างสกุลเงินกรุณาใช้โหมดแลกเงิน (FX Exchange)",
    };
  }

  const totalOutflow = roundTo(parsed.data.amount + parsed.data.fee, 8);
  const check = validateCashSufficiency(source.current_balance, totalOutflow);
  if (!check.sufficient) {
    return {
      ok: false,
      message: `ยอดเงินสดใน "${source.name}" ไม่เพียงพอสำหรับโอน (ขาดอีก ${check.shortfall.toFixed(2)} ${source.currency})`,
      insufficientCash: {
        walletId: source.id,
        walletName: source.name,
        currency: source.currency,
        currentBalance: check.currentBalance,
        requiredAmount: check.requiredAmount,
        shortfall: check.shortfall,
      },
    };
  }

  const nextSourceBal = roundTo(check.currentBalance - totalOutflow, 8);
  const nextDestBal = roundTo(toNum(dest.current_balance, 0) + parsed.data.amount, 8);

  const { data: srcUpdated, error: srcErr } = await supabase
    .from("cash_accounts")
    .update({ current_balance: toFixedString(nextSourceBal, 8) })
    .eq("id", source.id)
    .eq("user_id", user.id)
    .eq("version", source.version)
    .select("id")
    .maybeSingle();

  if (srcErr || !srcUpdated) {
    return {
      ok: false,
      conflict: !srcErr,
      message: "ยอดเงินต้นทางเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชแล้วลองใหม่",
    };
  }

  const { data: dstUpdated, error: dstErr } = await supabase
    .from("cash_accounts")
    .update({ current_balance: toFixedString(nextDestBal, 8) })
    .eq("id", dest.id)
    .eq("user_id", user.id)
    .eq("version", dest.version)
    .select("id")
    .maybeSingle();

  if (dstErr || !dstUpdated) {
    await supabase
      .from("cash_accounts")
      .update({ current_balance: source.current_balance })
      .eq("id", source.id)
      .eq("user_id", user.id);
    return {
      ok: false,
      conflict: !dstErr,
      message: "ยอดเงินปลายทางเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชแล้วลองใหม่",
    };
  }

  const transferGroupId = crypto.randomUUID();

  const { error: txErr } = await supabase.from("transactions").insert({
    user_id: user.id,
    portfolio_id: source.portfolio_id,
    cash_account_id: source.id,
    counter_cash_account_id: dest.id,
    transfer_group_id: transferGroupId,
    tx_type: "internal_transfer",
    trade_date: parsed.data.trade_date,
    gross_amount: toFixedString(parsed.data.amount, 8),
    other_fees: toFixedString(parsed.data.fee, 8),
    net_amount: toFixedString(totalOutflow, 8),
    currency: source.currency,
    counter_amount: toFixedString(parsed.data.amount, 8),
    counter_currency: dest.currency,
    notes: parsed.data.notes || `โอนจาก ${source.name} ไป ${dest.name}`,
  });

  if (txErr) {
    console.error("[recordInternalTransferAction:tx]", txErr);
    await Promise.all([
      supabase
        .from("cash_accounts")
        .update({ current_balance: source.current_balance })
        .eq("id", source.id)
        .eq("user_id", user.id),
      supabase
        .from("cash_accounts")
        .update({ current_balance: dest.current_balance })
        .eq("id", dest.id)
        .eq("user_id", user.id),
    ]);
    return {
      ok: false,
      message: formatSupabaseActionError(txErr, "ไม่สามารถบันทึกรายการโอนเงินภายในได้"),
    };
  }

  revalidateCashRoutes([source.portfolio_id, dest.portfolio_id]);
  return {
    ok: true,
    message: `โอนเงินภายในจาก "${source.name}" ไป "${dest.name}" สำเร็จ (ไม่นับเป็นเงินฝากใหม่)`,
  };
}

export async function recordFxExchangeAction(
  payload: z.input<typeof fxExchangeSchema>
): Promise<CashActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = fxExchangeSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  if (parsed.data.source_wallet_id === parsed.data.dest_wallet_id) {
    return { ok: false, message: "กระเป๋าต้นทางและปลายทางต้องเป็นคนละกระเป๋า" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const [{ data: source }, { data: dest }] = await Promise.all([
    supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", parsed.data.source_wallet_id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", parsed.data.dest_wallet_id)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (!source || !dest) return { ok: false, message: "ไม่พบกระเป๋าต้นทางหรือปลายทาง" };

  if (source.currency === dest.currency) {
    return {
      ok: false,
      message: "การแลกเงิน (FX Exchange) ต้องเป็นคนละสกุลเงิน (THB <-> USD)",
    };
  }

  const totalOutflow = roundTo(parsed.data.source_amount + parsed.data.fee, 8);
  const check = validateCashSufficiency(source.current_balance, totalOutflow);
  if (!check.sufficient) {
    return {
      ok: false,
      message: `ยอดเงินสดใน "${source.name}" ไม่เพียงพอสำหรับแลกเงิน (ขาดอีก ${check.shortfall.toFixed(2)} ${source.currency})`,
      insufficientCash: {
        walletId: source.id,
        walletName: source.name,
        currency: source.currency,
        currentBalance: check.currentBalance,
        requiredAmount: check.requiredAmount,
        shortfall: check.shortfall,
      },
    };
  }

  const nextSourceBal = roundTo(check.currentBalance - totalOutflow, 8);
  const nextDestBal = roundTo(toNum(dest.current_balance, 0) + parsed.data.dest_amount, 8);

  const { data: srcUpdated, error: srcErr } = await supabase
    .from("cash_accounts")
    .update({ current_balance: toFixedString(nextSourceBal, 8) })
    .eq("id", source.id)
    .eq("user_id", user.id)
    .eq("version", source.version)
    .select("id")
    .maybeSingle();

  if (srcErr || !srcUpdated) {
    return {
      ok: false,
      conflict: !srcErr,
      message: "ยอดเงินต้นทางเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชแล้วลองใหม่",
    };
  }

  const { data: dstUpdated, error: dstErr } = await supabase
    .from("cash_accounts")
    .update({ current_balance: toFixedString(nextDestBal, 8) })
    .eq("id", dest.id)
    .eq("user_id", user.id)
    .eq("version", dest.version)
    .select("id")
    .maybeSingle();

  if (dstErr || !dstUpdated) {
    await supabase
      .from("cash_accounts")
      .update({ current_balance: source.current_balance })
      .eq("id", source.id)
      .eq("user_id", user.id);
    return {
      ok: false,
      conflict: !dstErr,
      message: "ยอดเงินปลายทางเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชแล้วลองใหม่",
    };
  }

  const transferGroupId = crypto.randomUUID();
  const { error: txErr } = await supabase.from("transactions").insert({
    user_id: user.id,
    portfolio_id: source.portfolio_id,
    cash_account_id: source.id,
    counter_cash_account_id: dest.id,
    transfer_group_id: transferGroupId,
    tx_type: "fx_exchange",
    trade_date: parsed.data.trade_date,
    gross_amount: toFixedString(parsed.data.source_amount, 8),
    other_fees: toFixedString(parsed.data.fee, 8),
    net_amount: toFixedString(totalOutflow, 8),
    currency: source.currency,
    fx_rate_to_base: toFixedString(parsed.data.fx_rate_usd_thb, 8),
    counter_amount: toFixedString(parsed.data.dest_amount, 8),
    counter_currency: dest.currency,
    notes:
      parsed.data.notes ||
      `แลก ${source.currency} -> ${dest.currency} ที่เรท ${parsed.data.fx_rate_usd_thb}`,
  });

  if (txErr) {
    console.error("[recordFxExchangeAction:tx]", txErr);
    await Promise.all([
      supabase
        .from("cash_accounts")
        .update({ current_balance: source.current_balance })
        .eq("id", source.id)
        .eq("user_id", user.id),
      supabase
        .from("cash_accounts")
        .update({ current_balance: dest.current_balance })
        .eq("id", dest.id)
        .eq("user_id", user.id),
    ]);
    return {
      ok: false,
      message: formatSupabaseActionError(txErr, "ไม่สามารถบันทึกรายการแลกเงินได้"),
    };
  }

  revalidateCashRoutes([source.portfolio_id, dest.portfolio_id]);
  return {
    ok: true,
    message: `แลกเงิน ${source.currency} → ${dest.currency} เรียบร้อยแล้ว`,
  };
}

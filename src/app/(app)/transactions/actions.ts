"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  computeTransactionNetAmount,
  formatSupabaseActionError,
  roundTo,
  toFixedString,
  toNum,
  validateCashSufficiency,
} from "@/lib/finance";
import type { CurrencyCode, Database, TransactionType } from "@/types/database";
import type { InsufficientCashInfo } from "@/app/(app)/cash/actions";

export type AuditLogRow = Database["public"]["Tables"]["audit_logs"]["Row"];

export interface TxActionResult<T = undefined> {
  ok: boolean;
  message: string;
  conflict?: boolean;
  insufficientCash?: InsufficientCashInfo;
  data?: T;
}

const createTxSchema = z.object({
  portfolio_id: z.string().uuid("กรุณาเลือกพอร์ต"),
  cash_account_id: z.string().uuid().optional().nullable(),
  asset_id: z.string().uuid().optional().nullable(),
  tx_type: z.enum([
    "buy",
    "sell",
    "dividend",
    "fee",
    "tax",
    "stock_split",
    "stock_bonus",
    "asset_transfer",
  ]),
  trade_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  quantity: z.coerce.number().optional().nullable(),
  unit_price: z.coerce.number().min(0).optional().nullable(),
  gross_amount: z.coerce.number().min(0).default(0),
  commission: z.coerce.number().min(0).default(0),
  vat_tax: z.coerce.number().min(0).default(0),
  other_fees: z.coerce.number().min(0).default(0),
  withholding_tax: z.coerce.number().min(0).default(0),
  making_charge: z.coerce.number().min(0).default(0),
  currency: z.enum(["THB", "USD"]),
  fx_rate_to_base: z.coerce.number().positive().optional().nullable(),
  split_ratio: z.coerce.number().positive().optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

const updateTxSchema = z.object({
  id: z.string().uuid(),
  trade_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  quantity: z.coerce.number().optional().nullable(),
  unit_price: z.coerce.number().min(0).optional().nullable(),
  gross_amount: z.coerce.number().min(0).default(0),
  commission: z.coerce.number().min(0).default(0),
  vat_tax: z.coerce.number().min(0).default(0),
  other_fees: z.coerce.number().min(0).default(0),
  withholding_tax: z.coerce.number().min(0).default(0),
  making_charge: z.coerce.number().min(0).default(0),
  fx_rate_to_base: z.coerce.number().positive().optional().nullable(),
  split_ratio: z.coerce.number().positive().optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  version: z.coerce.number().int().positive(),
});

const deleteTxSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

const revertTxSchema = z.object({
  transaction_id: z.string().uuid(),
  audit_log_id: z.string().uuid(),
  current_version: z.coerce.number().int().positive(),
});

/**
 * Returns the signed cash effect on `cash_account_id` for a transaction.
 * Positive = credits wallet, Negative = debits wallet.
 */
function getCashEffect(txType: TransactionType, netAmount: number): number {
  const amt = Math.abs(toNum(netAmount, 0));
  switch (txType) {
    case "buy":
    case "withdrawal":
    case "fee":
    case "tax":
    case "internal_transfer":
    case "fx_exchange":
      return -amt;
    case "sell":
    case "dividend":
    case "deposit":
      return amt;
    default:
      return 0;
  }
}

function revalidateAllLedgerRoutes(portfolioId?: string | null, assetId?: string | null) {
  revalidatePath("/transactions");
  revalidatePath("/portfolios");
  revalidatePath("/cash");
  revalidatePath("/assets");
  revalidatePath("/dividends");
  revalidatePath("/");
  if (portfolioId) revalidatePath(`/portfolios/${portfolioId}`);
  if (assetId) revalidatePath(`/assets/${assetId}`);
}

export async function createTransactionAction(
  payload: z.input<typeof createTxSchema>
): Promise<TxActionResult<{ id: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = createTxSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลธุรกรรมไม่ถูกต้อง" };
  }

  const d = parsed.data;

  if (
    ["buy", "sell", "dividend", "stock_split", "stock_bonus", "asset_transfer"].includes(
      d.tx_type
    ) &&
    !d.asset_id
  ) {
    return { ok: false, message: "กรุณาเลือกสินทรัพย์สำหรับรายการนี้" };
  }

  if (["buy", "sell", "dividend", "fee", "tax"].includes(d.tx_type) && !d.cash_account_id) {
    return { ok: false, message: "กรุณาเลือกกระเป๋าเงินสดที่จะตัดหรือรับเงิน" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const gross =
    d.gross_amount > 0
      ? d.gross_amount
      : d.quantity && d.unit_price
        ? roundTo(Math.abs(d.quantity) * d.unit_price, 8)
        : 0;

  const netAmount = computeTransactionNetAmount({
    txType: d.tx_type,
    grossAmount: gross,
    commission: d.commission,
    vatTax: d.vat_tax,
    otherFees: d.other_fees,
    withholdingTax: d.withholding_tax,
    makingCharge: d.making_charge,
  });

  const cashEffect = getCashEffect(d.tx_type, netAmount);
  let walletBackup: { id: string; balance: string; version: number } | null = null;

  if (d.cash_account_id && cashEffect !== 0) {
    const { data: wallet } = await supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", d.cash_account_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!wallet) {
      return { ok: false, message: "ไม่พบกระเป๋าเงินสดที่เลือก" };
    }

    if (wallet.currency !== d.currency) {
      return {
        ok: false,
        message: `สกุลเงินของกระเป๋า (${wallet.currency}) ไม่ตรงกับสกุลเงินรายการ (${d.currency})`,
      };
    }

    if (cashEffect < 0) {
      const check = validateCashSufficiency(wallet.current_balance, Math.abs(cashEffect));
      if (!check.sufficient) {
        return {
          ok: false,
          message: `ยอดเงินใน "${wallet.name}" ไม่เพียงพอ (ขาดอีก ${check.shortfall.toFixed(2)} ${wallet.currency})`,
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
    }

    const nextBal = roundTo(toNum(wallet.current_balance, 0) + cashEffect, 8);
    const { data: updatedWallet, error: walletErr } = await supabase
      .from("cash_accounts")
      .update({ current_balance: toFixedString(nextBal, 8) })
      .eq("id", wallet.id)
      .eq("user_id", user.id)
      .eq("version", wallet.version)
      .select("id")
      .maybeSingle();

    if (walletErr || !updatedWallet) {
      if (walletErr) console.error("[createTransactionAction:wallet]", walletErr);
      return {
        ok: false,
        conflict: !walletErr,
        message: walletErr
          ? formatSupabaseActionError(walletErr, "ไม่สามารถปรับยอดกระเป๋าเงินสดได้")
          : "ยอดเงินสดเปลี่ยนแปลงจากอุปกรณ์อื่น กรุณารีเฟรชหน้าแล้วลองใหม่",
      };
    }
    walletBackup = {
      id: wallet.id,
      balance: wallet.current_balance,
      version: wallet.version,
    };
  }

  const { data: inserted, error: insertErr } = await supabase
    .from("transactions")
    .insert({
      user_id: user.id,
      portfolio_id: d.portfolio_id,
      cash_account_id: d.cash_account_id ?? null,
      asset_id: d.asset_id ?? null,
      tx_type: d.tx_type,
      trade_date: d.trade_date,
      quantity: d.quantity !== null && d.quantity !== undefined ? toFixedString(d.quantity, 8) : null,
      unit_price:
        d.unit_price !== null && d.unit_price !== undefined
          ? toFixedString(d.unit_price, 8)
          : null,
      gross_amount: toFixedString(gross, 8),
      commission: toFixedString(d.commission, 8),
      vat_tax: toFixedString(d.vat_tax, 8),
      other_fees: toFixedString(d.other_fees, 8),
      withholding_tax: toFixedString(d.withholding_tax, 8),
      making_charge: toFixedString(d.making_charge, 8),
      net_amount: toFixedString(netAmount, 8),
      currency: d.currency,
      fx_rate_to_base: d.fx_rate_to_base ? toFixedString(d.fx_rate_to_base, 8) : null,
      split_ratio: d.split_ratio ? toFixedString(d.split_ratio, 8) : null,
      notes: d.notes || null,
    })
    .select("id")
    .single();

  if (insertErr || !inserted) {
    console.error("[createTransactionAction:insert]", insertErr);
    if (walletBackup) {
      await supabase
        .from("cash_accounts")
        .update({ current_balance: walletBackup.balance })
        .eq("id", walletBackup.id)
        .eq("user_id", user.id);
    }
    return {
      ok: false,
      message: formatSupabaseActionError(insertErr, "ไม่สามารถบันทึกธุรกรรมได้"),
    };
  }

  revalidateAllLedgerRoutes(d.portfolio_id, d.asset_id);
  return {
    ok: true,
    message: "บันทึกรายการธุรกรรมและปรับยอดเงินสดเรียบร้อยแล้ว",
    data: { id: inserted.id },
  };
}

export async function updateTransactionAction(
  payload: z.input<typeof updateTxSchema>
): Promise<TxActionResult<{ version: number }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = updateTxSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data: existing } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!existing) return { ok: false, message: "ไม่พบรายการธุรกรรมนี้" };
  if (existing.version !== parsed.data.version) {
    return {
      ok: false,
      conflict: true,
      message:
        "ตรวจพบการแก้ไขรายการนี้จากอุปกรณ์อื่น กรุณารีเฟรชหน้าเพื่อดึงข้อมูลล่าสุดก่อนแก้ไขใหม่",
    };
  }

  const d = parsed.data;
  const gross =
    d.gross_amount > 0
      ? d.gross_amount
      : d.quantity && d.unit_price
        ? roundTo(Math.abs(d.quantity) * d.unit_price, 8)
        : 0;

  const newNet = computeTransactionNetAmount({
    txType: existing.tx_type,
    grossAmount: gross,
    commission: d.commission,
    vatTax: d.vat_tax,
    otherFees: d.other_fees,
    withholdingTax: d.withholding_tax,
    makingCharge: d.making_charge,
  });

  const oldEffect = getCashEffect(existing.tx_type, toNum(existing.net_amount, 0));
  const newEffect = getCashEffect(existing.tx_type, newNet);
  const cashDelta = roundTo(newEffect - oldEffect, 8);

  if (existing.cash_account_id && cashDelta !== 0) {
    const { data: wallet } = await supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", existing.cash_account_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (wallet) {
      if (cashDelta < 0) {
        const check = validateCashSufficiency(wallet.current_balance, Math.abs(cashDelta));
        if (!check.sufficient) {
          return {
            ok: false,
            message: `การแก้ไขนี้ต้องหักเงินสดเพิ่ม แต่ยอดใน "${wallet.name}" ไม่เพียงพอ`,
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
      }
      const nextBal = roundTo(toNum(wallet.current_balance, 0) + cashDelta, 8);
      const { error: wErr } = await supabase
        .from("cash_accounts")
        .update({ current_balance: toFixedString(nextBal, 8) })
        .eq("id", wallet.id)
        .eq("user_id", user.id)
        .eq("version", wallet.version);

      if (wErr) {
        return { ok: false, message: "ไม่สามารถปรับยอดกระเป๋าเงินสดได้" };
      }
    }
  }

  const { data: updated, error: updErr } = await supabase
    .from("transactions")
    .update({
      trade_date: d.trade_date,
      quantity: d.quantity !== null && d.quantity !== undefined ? toFixedString(d.quantity, 8) : null,
      unit_price:
        d.unit_price !== null && d.unit_price !== undefined
          ? toFixedString(d.unit_price, 8)
          : null,
      gross_amount: toFixedString(gross, 8),
      commission: toFixedString(d.commission, 8),
      vat_tax: toFixedString(d.vat_tax, 8),
      other_fees: toFixedString(d.other_fees, 8),
      withholding_tax: toFixedString(d.withholding_tax, 8),
      making_charge: toFixedString(d.making_charge, 8),
      net_amount: toFixedString(newNet, 8),
      fx_rate_to_base: d.fx_rate_to_base ? toFixedString(d.fx_rate_to_base, 8) : null,
      split_ratio: d.split_ratio ? toFixedString(d.split_ratio, 8) : null,
      notes: d.notes || null,
    })
    .eq("id", d.id)
    .eq("user_id", user.id)
    .eq("version", d.version)
    .select("version")
    .maybeSingle();

  if (updErr || !updated) {
    if (updErr) console.error("[updateTransactionAction]", updErr);
    return {
      ok: false,
      conflict: !updErr,
      message: updErr
        ? formatSupabaseActionError(updErr, "ไม่สามารถแก้ไขรายการธุรกรรมได้")
        : "ตรวจพบการแก้ไขพร้อมกันจากอุปกรณ์อื่น กรุณารีเฟรชหน้าก่อนบันทึกใหม่",
    };
  }

  revalidateAllLedgerRoutes(existing.portfolio_id, existing.asset_id);
  return {
    ok: true,
    message: "แก้ไขรายการเรียบร้อยแล้ว (บันทึกประวัติลง Audit Log อัตโนมัติ)",
    data: { version: updated.version },
  };
}

export async function softDeleteTransactionAction(
  payload: z.input<typeof deleteTxSchema>
): Promise<TxActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = deleteTxSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data: existing } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!existing || existing.is_deleted) {
    return { ok: false, message: "ไม่พบรายการหรือรายการถูกลบไปแล้ว" };
  }
  if (existing.version !== parsed.data.version) {
    return {
      ok: false,
      conflict: true,
      message: "รายการถูกแก้ไขจากอุปกรณ์อื่น กรุณารีเฟรชหน้าก่อนลบ",
    };
  }

  // Reverse cash effect on linked wallet(s)
  const reverseEffect = -getCashEffect(existing.tx_type, toNum(existing.net_amount, 0));
  if (existing.cash_account_id && reverseEffect !== 0) {
    const { data: wallet } = await supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", existing.cash_account_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (wallet) {
      if (reverseEffect < 0) {
        const check = validateCashSufficiency(wallet.current_balance, Math.abs(reverseEffect));
        if (!check.sufficient) {
          return {
            ok: false,
            message: `ไม่สามารถลบรายการนี้ได้ เนื่องจากต้องคืนยอดเงินสดจาก "${wallet.name}" แต่ยอดคงเหลือไม่พอ`,
          };
        }
      }
      const nextBal = roundTo(toNum(wallet.current_balance, 0) + reverseEffect, 8);
      await supabase
        .from("cash_accounts")
        .update({ current_balance: toFixedString(nextBal, 8) })
        .eq("id", wallet.id)
        .eq("user_id", user.id)
        .eq("version", wallet.version);
    }
  }

  // Also reverse counter wallet for internal_transfer / fx_exchange
  if (
    existing.counter_cash_account_id &&
    existing.counter_amount &&
    (existing.tx_type === "internal_transfer" || existing.tx_type === "fx_exchange")
  ) {
    const { data: counterWallet } = await supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", existing.counter_cash_account_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (counterWallet) {
      const counterReverse = toNum(existing.counter_amount, 0);
      const check = validateCashSufficiency(counterWallet.current_balance, counterReverse);
      if (check.sufficient) {
        const nextCounterBal = roundTo(check.currentBalance - counterReverse, 8);
        await supabase
          .from("cash_accounts")
          .update({ current_balance: toFixedString(nextCounterBal, 8) })
          .eq("id", counterWallet.id)
          .eq("user_id", user.id)
          .eq("version", counterWallet.version);
      }
    }
  }

  const { data: deleted, error } = await supabase
    .from("transactions")
    .update({ is_deleted: true, deleted_at: new Date().toISOString() })
    .eq("id", existing.id)
    .eq("user_id", user.id)
    .eq("version", parsed.data.version)
    .select("id")
    .maybeSingle();

  if (error || !deleted) {
    if (error) console.error("[softDeleteTransactionAction]", error);
    return {
      ok: false,
      conflict: !error,
      message: error
        ? formatSupabaseActionError(error, "ไม่สามารถลบรายการธุรกรรมได้")
        : "ไม่สามารถลบรายการได้ อาจมีการแก้ไขจากอุปกรณ์อื่น",
    };
  }

  revalidateAllLedgerRoutes(existing.portfolio_id, existing.asset_id);
  return {
    ok: true,
    message: "ลบรายการเรียบร้อยแล้ว (เก็บประวัติไว้ใน Audit Log สามารถตรวจสอบย้อนหลังได้)",
  };
}

export async function getTransactionAuditLogsAction(
  transactionId: string
): Promise<{ ok: boolean; logs: AuditLogRow[]; message?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, logs: [], message: "ยังไม่ได้เชื่อมต่อ Supabase" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, logs: [], message: "เซสชันหมดอายุ" };

  const { data, error } = await supabase
    .from("audit_logs")
    .select("*")
    .eq("user_id", user.id)
    .eq("table_name", "transactions")
    .eq("record_id", transactionId)
    .order("changed_at", { ascending: false })
    .limit(30);

  if (error) {
    console.error("[getTransactionAuditLogsAction]", error);
    return {
      ok: false,
      logs: [],
      message: formatSupabaseActionError(error, "ไม่สามารถโหลดประวัติ Audit Log ได้"),
    };
  }

  return { ok: true, logs: data ?? [] };
}

export async function revertTransactionFromAuditAction(
  payload: z.input<typeof revertTxSchema>
): Promise<TxActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = revertTxSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const [{ data: currentTx }, { data: auditLog }] = await Promise.all([
    supabase
      .from("transactions")
      .select("*")
      .eq("id", parsed.data.transaction_id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("audit_logs")
      .select("*")
      .eq("id", parsed.data.audit_log_id)
      .eq("user_id", user.id)
      .eq("record_id", parsed.data.transaction_id)
      .maybeSingle(),
  ]);

  if (!currentTx || !auditLog || !auditLog.old_values || typeof auditLog.old_values !== "object") {
    return { ok: false, message: "ไม่พบข้อมูลเดิมสำหรับย้อนกลับ (Revert)" };
  }

  if (currentTx.version !== parsed.data.current_version) {
    return {
      ok: false,
      conflict: true,
      message: "รายการมีการเปลี่ยนแปลงล่าสุดจากอุปกรณ์อื่น กรุณารีเฟรชก่อนย้อนกลับ",
    };
  }

  const oldObj = auditLog.old_values as Record<string, unknown>;
  const targetNet = toNum(oldObj.net_amount as string | number | null, 0);
  const oldEffect = currentTx.is_deleted
    ? 0
    : getCashEffect(currentTx.tx_type, toNum(currentTx.net_amount, 0));
  const revertedIsDeleted = Boolean(oldObj.is_deleted);
  const targetEffect = revertedIsDeleted ? 0 : getCashEffect(currentTx.tx_type, targetNet);
  const cashDelta = roundTo(targetEffect - oldEffect, 8);

  if (currentTx.cash_account_id && cashDelta !== 0) {
    const { data: wallet } = await supabase
      .from("cash_accounts")
      .select("*")
      .eq("id", currentTx.cash_account_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (wallet) {
      if (cashDelta < 0) {
        const check = validateCashSufficiency(wallet.current_balance, Math.abs(cashDelta));
        if (!check.sufficient) {
          return {
            ok: false,
            message: `ไม่สามารถย้อนกลับรายการได้ เนื่องจากยอดเงินใน "${wallet.name}" ไม่เพียงพอ`,
          };
        }
      }
      const nextBal = roundTo(toNum(wallet.current_balance, 0) + cashDelta, 8);
      await supabase
        .from("cash_accounts")
        .update({ current_balance: toFixedString(nextBal, 8) })
        .eq("id", wallet.id)
        .eq("user_id", user.id)
        .eq("version", wallet.version);
    }
  }

  const { data: updated, error } = await supabase
    .from("transactions")
    .update({
      trade_date: String(oldObj.trade_date ?? currentTx.trade_date),
      quantity: oldObj.quantity !== null && oldObj.quantity !== undefined ? String(oldObj.quantity) : null,
      unit_price:
        oldObj.unit_price !== null && oldObj.unit_price !== undefined
          ? String(oldObj.unit_price)
          : null,
      gross_amount: String(oldObj.gross_amount ?? currentTx.gross_amount),
      commission: String(oldObj.commission ?? "0"),
      vat_tax: String(oldObj.vat_tax ?? "0"),
      other_fees: String(oldObj.other_fees ?? "0"),
      withholding_tax: String(oldObj.withholding_tax ?? "0"),
      making_charge: String(oldObj.making_charge ?? "0"),
      net_amount: String(oldObj.net_amount ?? currentTx.net_amount),
      fx_rate_to_base:
        oldObj.fx_rate_to_base !== null && oldObj.fx_rate_to_base !== undefined
          ? String(oldObj.fx_rate_to_base)
          : null,
      split_ratio:
        oldObj.split_ratio !== null && oldObj.split_ratio !== undefined
          ? String(oldObj.split_ratio)
          : null,
      notes: typeof oldObj.notes === "string" ? oldObj.notes : null,
      is_deleted: revertedIsDeleted,
      deleted_at: revertedIsDeleted ? String(oldObj.deleted_at ?? new Date().toISOString()) : null,
    })
    .eq("id", currentTx.id)
    .eq("user_id", user.id)
    .eq("version", parsed.data.current_version)
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    if (error) console.error("[revertTransactionFromAuditAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(error, "ไม่สามารถย้อนกลับข้อมูลได้"),
    };
  }

  revalidateAllLedgerRoutes(currentTx.portfolio_id, currentTx.asset_id);
  return {
    ok: true,
    message: "ย้อนกลับรายการธุรกรรมเป็นค่าเดิมเรียบร้อยแล้ว",
  };
}

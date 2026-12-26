"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarPlus,
  Coins,
  Plus,
  Wallet,
} from "lucide-react";
import type { CurrencyCode } from "@/types/database";
import {
  formatCurrency,
  formatPercent,
  formatQuantity,
  getSignIndicator,
  type CashAccountRow,
  type ManualValuationRow,
  type PortfolioRow,
  type PortfolioSummary,
  type TransactionRow,
} from "@/lib/finance";
import { DatePicker, getTodayIsoInTimezone } from "@/components/ui/DatePicker";
import { useToast } from "@/components/ui/ToastProvider";
import { recordManualValuationAction } from "@/app/(app)/portfolios/actions";

interface PortfolioDetailClientProps {
  portfolio: PortfolioRow;
  summary: PortfolioSummary;
  wallets: CashAccountRow[];
  valuations: ManualValuationRow[];
  recentTransactions: TransactionRow[];
  baseCurrency: CurrencyCode;
  usdToThb: number;
  timezone: string;
}

const WALLET_ROLE_LABELS: Record<CashAccountRow["wallet_role"], string> = {
  main: "เงินสดหลัก",
  dip_reserve: "เงินสดไว้ช้อน",
  dividend_pool: "กองเงินปันผล",
  other: "อื่น ๆ",
};

export function PortfolioDetailClient({
  portfolio,
  summary,
  wallets,
  valuations,
  recentTransactions,
  baseCurrency,
  usdToThb,
  timezone,
}: PortfolioDetailClientProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [valDate, setValDate] = useState(() => getTodayIsoInTimezone(timezone));
  const [valAmount, setValAmount] = useState("");
  const [valCurrency, setValCurrency] = useState<CurrencyCode>(portfolio.default_currency);
  const [valNotes, setValNotes] = useState("");

  const sign = getSignIndicator(summary.totalProfitBase);
  const showManualValuationPanel =
    portfolio.portfolio_type === "manual_savings" ||
    portfolio.portfolio_type === "options_lightweight" ||
    valuations.length > 0;

  function handleRecordValuation(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(valAmount);
    if (!Number.isFinite(numeric) || numeric < 0) {
      showToast({ variant: "error", title: "กรุณาระบุมูลค่าประเมินที่ถูกต้อง" });
      return;
    }

    startTransition(async () => {
      const res = await recordManualValuationAction({
        portfolio_id: portfolio.id,
        valuation_date: valDate,
        valuation_amount: numeric,
        currency: valCurrency,
        fx_rate_to_base: valCurrency === baseCurrency ? 1 : usdToThb,
        notes: valNotes || null,
      });
      if (!res.ok) {
        showToast({ variant: "error", title: res.message });
        return;
      }
      showToast({ variant: "success", title: res.message });
      setValAmount("");
      setValNotes("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/portfolios"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-gold-soft"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับไปหน้าพอร์ตทั้งหมด
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
              {portfolio.name}
            </h1>
            <span className="rounded-full border border-gold/25 bg-gold/10 px-2.5 py-0.5 text-xs font-medium text-gold-soft">
              {portfolio.portfolio_type === "options_lightweight"
                ? "Options (Lightweight)"
                : portfolio.portfolio_type === "gold_precious"
                  ? "ทองคำ / โลหะมีค่า"
                  : portfolio.portfolio_type === "manual_savings"
                    ? "ออมทรัพย์ / ประเมินเอง"
                    : "พอร์ตลงทุน"}
            </span>
          </div>
          {portfolio.description ? (
            <p className="mt-1 text-sm text-ink-secondary">{portfolio.description}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/cash?portfolio=${portfolio.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gold/25 bg-slate-surface px-3.5 py-2 text-xs font-medium text-ink-primary hover:border-gold/50"
          >
            <Wallet className="h-4 w-4 text-gold" />
            จัดการเงินสด
          </Link>
          <Link
            href={`/transactions?portfolio=${portfolio.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft"
          >
            <Plus className="h-4 w-4" />
            บันทึกธุรกรรม
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">มูลค่าพอร์ตรวม</p>
          <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
            {formatCurrency(summary.totalAssetsValue, baseCurrency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
            สินทรัพย์ {formatCurrency(summary.holdingsValueBase + summary.manualValuationBase, baseCurrency)} · เงินสด {formatCurrency(summary.cashValueBase, baseCurrency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">เงินลงทุนสุทธิ (Net Invested)</p>
          <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
            {formatCurrency(summary.netInvestedCapital, baseCurrency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
            ฝาก {formatCurrency(summary.totalDepositsBase, baseCurrency)} · ถอน {formatCurrency(summary.totalWithdrawalsBase, baseCurrency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">กำไร/ขาดทุนรวม (Simple Return)</p>
          <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${sign.textClass}`}>
            {sign.symbol ? `${sign.symbol} ` : ""}
            {formatCurrency(Math.abs(summary.totalProfitBase), baseCurrency)}
          </p>
          <p className={`mt-1 text-xs font-medium tabular-nums ${sign.textClass}`}>
            {formatPercent(summary.simpleReturnPercent)} · ปันผล {formatCurrency(summary.netDividendsBase, baseCurrency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">แยกองค์ประกอบ P/L</p>
          <div className="mt-1.5 space-y-1 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-ink-secondary">Unrealized (ราคา):</span>
              <span className={getSignIndicator(summary.unrealizedPlBase).textClass}>
                {formatCurrency(summary.unrealizedPlBase, baseCurrency, { signed: true })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Realized:</span>
              <span className={getSignIndicator(summary.realizedPlBase).textClass}>
                {formatCurrency(summary.realizedPlBase, baseCurrency, { signed: true })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">FX P/L:</span>
              <span className={getSignIndicator(summary.fxPlBase).textClass}>
                {formatCurrency(summary.fxPlBase, baseCurrency, { signed: true })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Cash Wallets */}
      <section className="surface-card rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-primary">กระเป๋าเงินสดในพอร์ต</h2>
          <Link
            href={`/cash?portfolio=${portfolio.id}`}
            className="text-xs font-medium text-gold-soft hover:underline"
          >
            ฝาก / ถอน / โอน / แลกเงิน →
          </Link>
        </div>

        {wallets.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">ยังไม่มีกระเป๋าเงินสดในพอร์ตนี้</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {wallets.map((w) => (
              <div
                key={w.id}
                className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink-primary">{w.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      w.wallet_role === "dip_reserve"
                        ? "bg-gold/15 text-gold-soft"
                        : "bg-slate-elevated text-ink-secondary"
                    }`}
                  >
                    {WALLET_ROLE_LABELS[w.wallet_role]}
                  </span>
                </div>
                <p className="mt-2 text-lg font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(w.current_balance, w.currency)}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">สกุลเงิน {w.currency}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Holdings Table */}
      <section className="surface-card rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-primary">
            สินทรัพย์ที่ถือครอง ({summary.positions.length})
          </h2>
          <Link href="/assets" className="text-xs font-medium text-gold-soft hover:underline">
            จัดการสินทรัพย์ทั้งหมด →
          </Link>
        </div>

        {summary.positions.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">
            ยังไม่มีสินทรัพย์ในพอร์ตนี้ บันทึกรายการซื้อหรือเพิ่มมูลค่าประเมินเพื่อเริ่มต้น
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-gold/15 text-xs text-ink-muted">
                  <th className="pb-2.5 font-medium">สินทรัพย์</th>
                  <th className="pb-2.5 text-right font-medium">จำนวน</th>
                  <th className="pb-2.5 text-right font-medium">ต้นทุนเฉลี่ย</th>
                  <th className="pb-2.5 text-right font-medium">ราคาตลาด</th>
                  <th className="pb-2.5 text-right font-medium">มูลค่า ({baseCurrency})</th>
                  <th className="pb-2.5 text-right font-medium">กำไร/ขาดทุน</th>
                  <th className="pb-2.5 text-right font-medium">สัดส่วน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/10 tabular-nums">
                {summary.positions.map((pos) => {
                  const posSign = getSignIndicator(pos.unrealizedPlBase);
                  return (
                    <tr key={pos.assetId} className="hover:bg-slate-elevated/40">
                      <td className="py-3">
                        <Link
                          href={`/assets/${pos.assetId}`}
                          className="group flex items-center gap-2.5"
                        >
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold/20 bg-prussian/35 text-xs font-bold text-gold-soft">
                            {pos.symbol.slice(0, 3)}
                          </div>
                          <div>
                            <p className="font-semibold text-ink-primary group-hover:text-gold-soft">
                              {pos.symbol}
                            </p>
                            <p className="max-w-[180px] truncate text-xs text-ink-muted">
                              {pos.name}
                            </p>
                          </div>
                        </Link>
                      </td>
                      <td className="py-3 text-right text-ink-primary">
                        {formatQuantity(pos.quantity)}
                      </td>
                      <td className="py-3 text-right text-ink-secondary">
                        {formatCurrency(pos.avgCostNative, pos.currency)}
                      </td>
                      <td className="py-3 text-right text-ink-primary">
                        {formatCurrency(pos.marketPriceNative, pos.currency)}
                      </td>
                      <td className="py-3 text-right font-medium text-ink-primary">
                        {formatCurrency(pos.marketValueBase, baseCurrency)}
                      </td>
                      <td className={`py-3 text-right font-medium ${posSign.textClass}`}>
                        <div>
                          {posSign.symbol ? `${posSign.symbol} ` : ""}
                          {formatCurrency(Math.abs(pos.unrealizedPlBase), baseCurrency)}
                        </div>
                        <div className="text-[11px]">{formatPercent(pos.unrealizedPlPercent)}</div>
                      </td>
                      <td className="py-3 text-right text-ink-secondary">
                        {pos.weightPercent.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Manual Valuations (for Savings / Lightweight Options) */}
      {showManualValuationPanel ? (
        <section className="surface-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <CalendarPlus className="h-5 w-5 text-gold" />
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                บันทึกมูลค่าประเมินเป็นงวด (Manual Valuation History)
              </h2>
              <p className="text-xs text-ink-secondary">
                เก็บทุกจุดประเมินย้อนหลังตามวันที่จริง ไม่คิดดอกเบี้ยอัตโนมัติ และไม่เขียนทับงวดเดิม
              </p>
            </div>
          </div>

          <form
            onSubmit={handleRecordValuation}
            className="mt-4 grid gap-3 rounded-xl border border-gold/15 bg-obsidian/60 p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <DatePicker
              label="วันที่ประเมิน"
              value={valDate}
              onChange={setValDate}
              timezone={timezone}
              required
            />
            <div>
              <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                มูลค่าปัจจุบัน <span className="text-crimson-loss">*</span>
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={valAmount}
                onChange={(e) => setValAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-ink-primary">สกุลเงิน</label>
              <select
                value={valCurrency}
                onChange={(e) => setValCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
              >
                <option value="THB">THB</option>
                <option value="USD">USD</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-ink-primary">หมายเหตุ</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={valNotes}
                  onChange={(e) => setValNotes(e.target.value)}
                  placeholder="เช่น ปิดงวด Q1"
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isPending}
                  className="shrink-0 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-soft disabled:opacity-50"
                >
                  บันทึก
                </button>
              </div>
            </div>
          </form>

          {valuations.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead>
                  <tr className="border-b border-gold/15 text-xs text-ink-muted">
                    <th className="pb-2 font-medium">วันที่ประเมิน</th>
                    <th className="pb-2 text-right font-medium">มูลค่า</th>
                    <th className="pb-2 pl-4 font-medium">หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gold/10 tabular-nums">
                  {valuations.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 text-ink-primary">{v.valuation_date}</td>
                      <td className="py-2.5 text-right font-medium text-ink-primary">
                        {formatCurrency(v.valuation_amount, v.currency)}
                      </td>
                      <td className="py-2.5 pl-4 text-xs text-ink-secondary">
                        {v.notes ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Recent Transactions */}
      <section className="surface-card rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-primary">รายการธุรกรรมล่าสุด</h2>
          <Link
            href={`/transactions?portfolio=${portfolio.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-gold-soft hover:underline"
          >
            ดูทั้งหมด
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentTransactions.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">ยังไม่มีธุรกรรมในพอร์ตนี้</p>
        ) : (
          <div className="mt-3 divide-y divide-gold/10">
            {recentTransactions.slice(0, 8).map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-3 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-medium text-ink-primary uppercase">{tx.tx_type}</span>
                  <span className="ml-2 text-xs text-ink-muted tabular-nums">
                    {tx.trade_date}
                  </span>
                  {tx.notes ? (
                    <p className="truncate text-xs text-ink-secondary">{tx.notes}</p>
                  ) : null}
                </div>
                <span className="shrink-0 font-medium text-ink-primary tabular-nums">
                  {formatCurrency(tx.net_amount, tx.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarPlus,
  Plus,
  RefreshCw,
  Wallet,
  X,
} from "lucide-react";
import type { AssetClass, CurrencyCode } from "@/types/database";
import {
  formatCurrency,
  formatPercent,
  formatQuantity,
  getSignIndicator,
  roundTo,
  toNum,
  type CashAccountRow,
  type ManualValuationRow,
  type PortfolioRow,
  type PortfolioSummary,
  type TransactionRow,
} from "@/lib/finance";
import { DatePicker, getTodayIsoInTimezone } from "@/components/ui/DatePicker";
import { useToast } from "@/components/ui/ToastProvider";
import { useLiveFxRate } from "@/lib/finance/useLiveFxRate";
import {
  addHoldingToPortfolioAction,
  recordManualValuationAction,
} from "@/app/(app)/portfolios/actions";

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

const ASSET_CLASS_OPTIONS: {
  value: AssetClass;
  label: string;
  defaultCurrency: CurrencyCode;
}[] = [
  { value: "us_stock", label: "หุ้นสหรัฐฯ (US Stock)", defaultCurrency: "USD" },
  { value: "us_etf", label: "US ETF", defaultCurrency: "USD" },
  { value: "gold_bar", label: "ทองคำแท่ง (Gold Bar)", defaultCurrency: "THB" },
  { value: "gold_ornament", label: "ทองคำรูปพรรณ (Gold Ornament)", defaultCurrency: "THB" },
  { value: "silver", label: "แร่เงิน (Silver)", defaultCurrency: "THB" },
  { value: "manual_asset", label: "สินทรัพย์ประเมินเอง (Manual)", defaultCurrency: "THB" },
];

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

  // Manual valuation state
  const [valDate, setValDate] = useState(() => getTodayIsoInTimezone(timezone));
  const [valAmount, setValAmount] = useState("");
  const [valCurrency, setValCurrency] = useState<CurrencyCode>(portfolio.default_currency);
  const [valNotes, setValNotes] = useState("");

  // Add Holding Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [holdingSymbol, setHoldingSymbol] = useState("");
  const [holdingName, setHoldingName] = useState("");
  const [holdingClass, setHoldingClass] = useState<AssetClass>(
    portfolio.portfolio_type === "gold_precious"
      ? "gold_bar"
      : portfolio.portfolio_type === "manual_savings"
        ? "manual_asset"
        : "us_stock"
  );
  const [holdingCurrency, setHoldingCurrency] = useState<CurrencyCode>(
    portfolio.portfolio_type === "gold_precious" ||
      portfolio.portfolio_type === "manual_savings"
      ? "THB"
      : "USD"
  );
  const [holdingQty, setHoldingQty] = useState("");
  const [holdingAvgCost, setHoldingAvgCost] = useState("");
  const [holdingTotalCost, setHoldingTotalCost] = useState("");
  const [totalCostManual, setTotalCostManual] = useState(false);
  const [holdingMakingCharge, setHoldingMakingCharge] = useState("0");
  const [holdingFxRate, setHoldingFxRate] = useState("");
  const [fxManualOverride, setFxManualOverride] = useState(false);
  const [holdingDate, setHoldingDate] = useState(() => getTodayIsoInTimezone(timezone));
  const [isOpeningBalance, setIsOpeningBalance] = useState(true);
  const [holdingWalletId, setHoldingWalletId] = useState("");
  const [holdingNotes, setHoldingNotes] = useState("");

  const liveFx = useLiveFxRate({
    enabled: addModalOpen && holdingCurrency !== baseCurrency,
  });

  useEffect(() => {
    if (liveFx.rate && !fxManualOverride) {
      setHoldingFxRate(liveFx.rate.toFixed(4));
    }
  }, [liveFx.rate, fxManualOverride]);

  const sign = getSignIndicator(summary.totalProfitBase);
  const showManualValuationPanel =
    portfolio.portfolio_type === "manual_savings" ||
    portfolio.portfolio_type === "options_lightweight" ||
    valuations.length > 0;

  const isPreciousHolding =
    holdingClass === "gold_bar" ||
    holdingClass === "gold_ornament" ||
    holdingClass === "silver";

  const matchingWallets = useMemo(
    () => wallets.filter((w) => !w.is_archived && w.currency === holdingCurrency),
    [wallets, holdingCurrency]
  );

  function openAddHoldingModal() {
    const defaultClass: AssetClass =
      portfolio.portfolio_type === "gold_precious"
        ? "gold_bar"
        : portfolio.portfolio_type === "manual_savings"
          ? "manual_asset"
          : "us_stock";
    const defaultCurr: CurrencyCode = defaultClass === "us_stock" ? "USD" : "THB";
    setHoldingSymbol("");
    setHoldingName("");
    setHoldingClass(defaultClass);
    setHoldingCurrency(defaultCurr);
    setHoldingQty("");
    setHoldingAvgCost("");
    setHoldingTotalCost("");
    setTotalCostManual(false);
    setHoldingMakingCharge("0");
    setFxManualOverride(false);
    setHoldingFxRate(liveFx.rate ? liveFx.rate.toFixed(4) : "");
    setHoldingDate(getTodayIsoInTimezone(timezone));
    setIsOpeningBalance(true);
    const defaultWallet = wallets.find((w) => !w.is_archived && w.currency === defaultCurr);
    setHoldingWalletId(defaultWallet?.id ?? "");
    setHoldingNotes("");
    setAddModalOpen(true);
  }

  function handleHoldingClassChange(next: AssetClass) {
    setHoldingClass(next);
    const opt = ASSET_CLASS_OPTIONS.find((o) => o.value === next);
    if (opt) {
      setHoldingCurrency(opt.defaultCurrency);
      const match = wallets.find((w) => !w.is_archived && w.currency === opt.defaultCurrency);
      setHoldingWalletId(match?.id ?? "");
    }
  }

  function handleQtyChange(nextQty: string) {
    setHoldingQty(nextQty);
    const q = toNum(nextQty, 0);
    const avg = toNum(holdingAvgCost, 0);
    if (!totalCostManual && q > 0 && avg > 0) {
      setHoldingTotalCost(roundTo(q * avg + toNum(holdingMakingCharge, 0), 2).toFixed(2));
    }
  }

  function handleAvgCostChange(nextAvg: string) {
    setHoldingAvgCost(nextAvg);
    const q = toNum(holdingQty, 0);
    const avg = toNum(nextAvg, 0);
    if (!totalCostManual && q > 0 && avg > 0) {
      setHoldingTotalCost(roundTo(q * avg + toNum(holdingMakingCharge, 0), 2).toFixed(2));
    }
  }

  function handleTotalCostChange(nextTotal: string) {
    setHoldingTotalCost(nextTotal);
    setTotalCostManual(nextTotal.trim().length > 0);
  }

  function handleAddHoldingSubmit(e: React.FormEvent) {
    e.preventDefault();
    const qty = toNum(holdingQty, 0);
    const avg = toNum(holdingAvgCost, 0);
    const total =
      toNum(holdingTotalCost, 0) > 0
        ? toNum(holdingTotalCost, 0)
        : roundTo(qty * avg + toNum(holdingMakingCharge, 0), 8);

    if (qty <= 0 || total <= 0) {
      showToast({ variant: "error", title: "กรุณาระบุจำนวนและต้นทุนรวมที่มากกว่า 0" });
      return;
    }

    const cleanSymbol = holdingSymbol.trim().toUpperCase();

    startTransition(async () => {
      const res = await addHoldingToPortfolioAction({
        portfolio_id: portfolio.id,
        symbol: cleanSymbol,
        name: holdingName.trim() || null,
        asset_class: holdingClass,
        quantity: qty,
        avg_cost: avg > 0 ? avg : roundTo(total / qty, 8),
        total_cost: total,
        currency: holdingCurrency,
        fx_rate_to_base:
          holdingCurrency === baseCurrency
            ? 1
            : toNum(holdingFxRate, liveFx.rate ?? usdToThb),
        trade_date: holdingDate,
        making_charge: isPreciousHolding ? toNum(holdingMakingCharge, 0) : 0,
        mode: isOpeningBalance ? "opening_balance" : "buy_from_cash",
        cash_account_id: !isOpeningBalance && holdingWalletId ? holdingWalletId : null,
        notes: holdingNotes.trim() || null,
      });

      if (!res.ok) {
        showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
        return;
      }

      showToast({
        variant: "success",
        title: res.message,
        description:
          holdingClass !== "manual_asset"
            ? "กำลังดึงราคาตลาดล่าสุดและอัตราแลกเปลี่ยน..."
            : undefined,
      });
      setAddModalOpen(false);

      if (holdingClass !== "manual_asset" && cleanSymbol) {
        try {
          const symbolsToFetch =
            holdingClass === "gold_bar"
              ? ["GTA_BAR_BUY", "GC=F", "USDTHB=X"]
              : holdingClass === "gold_ornament"
                ? ["GTA_ORNAMENT_BUY", "USDTHB=X"]
                : holdingClass === "silver"
                  ? ["SI=F", "USDTHB=X"]
                  : [cleanSymbol, "USDTHB=X"];

          await fetch("/api/market/prices", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ symbols: symbolsToFetch, force: true }),
          });
        } catch {
          // Non-fatal: fallback price will display until next refresh
        }
      }

      router.refresh();
    });
  }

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
          <button
            type="button"
            onClick={openAddHoldingModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-gold-soft"
          >
            <Plus className="h-4 w-4" />
            เพิ่มสินทรัพย์เข้าพอร์ต
          </button>
          <Link
            href={`/cash?portfolio=${portfolio.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gold/25 bg-slate-surface px-3.5 py-2 text-xs font-medium text-ink-primary hover:border-gold/50"
          >
            <Wallet className="h-4 w-4 text-gold" />
            จัดการเงินสด
          </Link>
          <Link
            href={`/transactions?portfolio=${portfolio.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gold/25 bg-slate-surface px-3.5 py-2 text-xs font-medium text-ink-primary hover:border-gold/50"
          >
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
            สินทรัพย์{" "}
            {formatCurrency(
              summary.holdingsValueBase + summary.manualValuationBase,
              baseCurrency
            )}{" "}
            · เงินสด {formatCurrency(summary.cashValueBase, baseCurrency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">เงินลงทุนสุทธิ (Net Invested)</p>
          <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
            {formatCurrency(summary.netInvestedCapital, baseCurrency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
            ฝาก {formatCurrency(summary.totalDepositsBase, baseCurrency)} · ถอน{" "}
            {formatCurrency(summary.totalWithdrawalsBase, baseCurrency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">กำไร/ขาดทุนรวม (Simple Return)</p>
          <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${sign.textClass}`}>
            {sign.symbol ? `${sign.symbol} ` : ""}
            {formatCurrency(Math.abs(summary.totalProfitBase), baseCurrency)}
          </p>
          <p className={`mt-1 text-xs font-medium tabular-nums ${sign.textClass}`}>
            {formatPercent(summary.simpleReturnPercent)} · ปันผล{" "}
            {formatCurrency(summary.netDividendsBase, baseCurrency)}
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

      {/* Holdings Table (Dime!-style clarity) */}
      <section className="surface-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              สินทรัพย์ที่ถือครอง ({summary.positions.length})
            </h2>
            <p className="text-xs text-ink-muted">
              แสดงจำนวนเศษหุ้น 8 ตำแหน่ง, ราคาปัจจุบัน + 1D%, ต้นทุนเฉลี่ย/รวม, มูลค่าตลาด ({baseCurrency}) และกำไร/ขาดทุน
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openAddHoldingModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gold/15 px-3 py-1.5 text-xs font-semibold text-gold-soft transition-colors hover:bg-gold/25"
            >
              <Plus className="h-3.5 w-3.5" />
              เพิ่มสินทรัพย์เข้าพอร์ต
            </button>
            <Link href="/assets" className="text-xs font-medium text-ink-secondary hover:text-gold-soft">
              คลังสินทรัพย์ →
            </Link>
          </div>
        </div>

        {summary.positions.length === 0 ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-gold/20 bg-obsidian/40 px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink-primary">
              ยังไม่มีสินทรัพย์ในพอร์ตนี้
            </p>
            <p className="mt-1 max-w-md text-xs text-ink-secondary">
              กด &ldquo;เพิ่มสินทรัพย์เข้าพอร์ต&rdquo; เพื่อยกยอดหุ้นจาก Dime! หรือบันทึกการซื้อใหม่ได้ทันทีในขั้นตอนเดียว
            </p>
            <button
              type="button"
              onClick={openAddHoldingModal}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft"
            >
              <Plus className="h-4 w-4" />
              เพิ่มสินทรัพย์แรกเข้าพอร์ต
            </button>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-gold/15 text-xs text-ink-muted">
                  <th className="pb-2.5 font-medium">สินทรัพย์ & สัดส่วน</th>
                  <th className="pb-2.5 text-right font-medium">จำนวนคงเหลือ</th>
                  <th className="pb-2.5 text-right font-medium">ราคาปัจจุบัน / 1D</th>
                  <th className="pb-2.5 text-right font-medium">ต้นทุนเฉลี่ย / รวม</th>
                  <th className="pb-2.5 text-right font-medium">มูลค่าตลาด ({baseCurrency})</th>
                  <th className="pb-2.5 text-right font-medium">กำไร/ขาดทุน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/10 tabular-nums">
                {summary.positions.map((pos) => {
                  const posSign = getSignIndicator(pos.unrealizedPlBase);
                  const dayChangePct =
                    pos.previousCloseNative !== null &&
                    pos.previousCloseNative > 0 &&
                    pos.marketPriceNative > 0
                      ? ((pos.marketPriceNative - pos.previousCloseNative) /
                          pos.previousCloseNative) *
                        100
                      : null;
                  const daySign = getSignIndicator(dayChangePct ?? 0);

                  return (
                    <tr key={pos.assetId} className="hover:bg-slate-elevated/40">
                      <td className="py-3">
                        <Link
                          href={`/assets/${pos.assetId}`}
                          className="group flex items-center gap-2.5"
                        >
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/20 bg-prussian/35 text-xs font-bold text-gold-soft">
                            {pos.symbol.slice(0, 4)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-ink-primary group-hover:text-gold-soft">
                                {pos.symbol}
                              </p>
                              <span className="rounded-md bg-slate-elevated px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                                {pos.weightPercent.toFixed(2)}%
                              </span>
                            </div>
                            <p className="max-w-[180px] truncate text-xs text-ink-muted">
                              {pos.name}
                            </p>
                          </div>
                        </Link>
                      </td>
                      <td className="py-3 text-right font-medium text-ink-primary">
                        {formatQuantity(pos.quantity, 8)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="font-medium text-ink-primary">
                          {formatCurrency(pos.marketPriceNative, pos.currency)}
                        </div>
                        <div className={`text-[11px] ${daySign.textClass}`}>
                          {dayChangePct !== null
                            ? `${daySign.symbol ? `${daySign.symbol} ` : ""}${formatPercent(dayChangePct)} (1D)`
                            : pos.priceSource === "cost_fallback"
                              ? "รออัปเดตราคา"
                              : "—"}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="text-ink-primary">
                          {formatCurrency(pos.avgCostNative, pos.currency, { decimals: 4 })}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          รวม {formatCurrency(pos.totalCostNative, pos.currency)}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="font-semibold text-ink-primary">
                          {formatCurrency(pos.marketValueBase, baseCurrency)}
                        </div>
                        {pos.currency !== baseCurrency ? (
                          <div className="text-[11px] text-ink-muted">
                            ≈ {formatCurrency(pos.marketValueNative, pos.currency)}
                          </div>
                        ) : null}
                      </td>
                      <td className={`py-3 text-right font-semibold ${posSign.textClass}`}>
                        <div>
                          {posSign.symbol ? `${posSign.symbol} ` : ""}
                          {formatPercent(pos.unrealizedPlPercent)}
                        </div>
                        <div className="text-[11px] font-medium">
                          {formatCurrency(pos.unrealizedPlBase, baseCurrency, { signed: true })}
                        </div>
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
                className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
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
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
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
                  <span className="font-medium uppercase text-ink-primary">{tx.tx_type}</span>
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

      {/* Add Holding to Portfolio Modal */}
      {addModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="เพิ่มสินทรัพย์เข้าพอร์ต"
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-gold/15 pb-3">
              <div>
                <h2 className="text-lg font-semibold text-ink-primary">
                  เพิ่มสินทรัพย์เข้าพอร์ต {portfolio.name}
                </h2>
                <p className="text-xs text-ink-secondary">
                  ยกยอดหุ้น/สินทรัพย์ที่มีอยู่แล้ว (เช่น จาก Dime!) หรือซื้อใหม่จากกระเป๋าเงินสดในขั้นตอนเดียว
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-ink-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddHoldingSubmit} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    สัญลักษณ์ (Symbol) <span className="text-crimson-loss">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={holdingSymbol}
                    onChange={(e) => setHoldingSymbol(e.target.value)}
                    placeholder="เช่น WMT, AAPL, NVDA, VOO"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm uppercase text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    ชื่อสินทรัพย์ (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={holdingName}
                    onChange={(e) => setHoldingName(e.target.value)}
                    placeholder="เช่น Walmart Inc. (เว้นว่างได้)"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    ประเภทสินทรัพย์
                  </label>
                  <select
                    value={holdingClass}
                    onChange={(e) => handleHoldingClassChange(e.target.value as AssetClass)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    {ASSET_CLASS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    สกุลเงินสินทรัพย์
                  </label>
                  <select
                    value={holdingCurrency}
                    onChange={(e) => {
                      const c = e.target.value as CurrencyCode;
                      setHoldingCurrency(c);
                      const match = wallets.find((w) => !w.is_archived && w.currency === c);
                      setHoldingWalletId(match?.id ?? "");
                    }}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="THB">THB (฿)</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    จำนวนคงเหลือ (8 ทศนิยม) <span className="text-crimson-loss">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={holdingQty}
                    onChange={(e) => handleQtyChange(e.target.value)}
                    placeholder="เช่น 0.2021202"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    ต้นทุนต่อหน่วย ({holdingCurrency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={holdingAvgCost}
                    onChange={(e) => handleAvgCostChange(e.target.value)}
                    placeholder="เช่น 110.0274"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    ต้นทุนรวม ({holdingCurrency}) <span className="text-crimson-loss">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={holdingTotalCost}
                    onChange={(e) => handleTotalCostChange(e.target.value)}
                    placeholder="เช่น 22.24"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none"
                  />
                </div>
              </div>

              {isPreciousHolding ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-gold-soft">
                    ค่ากำเหน็จ / ค่าบล็อก (Making Charge — รวมในต้นทุนรวม)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={holdingMakingCharge}
                    onChange={(e) => setHoldingMakingCharge(e.target.value)}
                    className="w-full rounded-xl border border-gold/30 bg-obsidian/80 px-3 py-2 text-sm text-ink-primary tabular-nums"
                  />
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <DatePicker
                  label="วันที่ถือครอง / ซื้อ"
                  value={holdingDate}
                  onChange={setHoldingDate}
                  timezone={timezone}
                  required
                />
                {holdingCurrency !== baseCurrency ? (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="block text-sm font-medium text-ink-primary">
                        อัตราแลกเปลี่ยน (THB / 1 USD)
                      </label>
                      <button
                        type="button"
                        disabled={liveFx.isLoading}
                        onClick={async () => {
                          setFxManualOverride(false);
                          const fresh = await liveFx.refresh(true);
                          if (fresh) setHoldingFxRate(fresh.toFixed(4));
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-gold-soft hover:underline disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${liveFx.isLoading ? "animate-spin" : ""}`}
                        />
                        {fxManualOverride ? "ใช้เรต API" : "รีเฟรช"}
                      </button>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={holdingFxRate}
                      placeholder={
                        liveFx.isLoading ? "กำลังดึงเรตล่าสุด..." : usdToThb.toFixed(4)
                      }
                      onChange={(e) => {
                        setHoldingFxRate(e.target.value);
                        setFxManualOverride(e.target.value.trim().length > 0);
                      }}
                      className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {liveFx.isLoading
                        ? "กำลังดึงเรตล่าสุดจาก API..."
                        : fxManualOverride
                          ? `กำหนดเอง (Manual)${liveFx.rate ? ` · เรต API ${liveFx.rate.toFixed(4)}` : ""}`
                          : liveFx.rate
                            ? `อัตโนมัติจาก API (${liveFx.source ?? "Yahoo"})`
                            : "กรอกเรตเองได้ หรือกดรีเฟรชเพื่อดึงจาก API"}
                    </p>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                      หมายเหตุ (ไม่บังคับ)
                    </label>
                    <input
                      type="text"
                      value={holdingNotes}
                      onChange={(e) => setHoldingNotes(e.target.value)}
                      placeholder="เช่น ยกยอดจาก Dime!"
                      className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary"
                    />
                  </div>
                )}
              </div>

              {holdingCurrency !== baseCurrency ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    หมายเหตุ (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={holdingNotes}
                    onChange={(e) => setHoldingNotes(e.target.value)}
                    placeholder="เช่น ยกยอดหุ้นจาก Dime!"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2 text-sm text-ink-primary"
                  />
                </div>
              ) : null}

              {/* Opening balance vs Buy from cash toggle */}
              <div className="space-y-2.5 rounded-xl border border-gold/20 bg-obsidian/60 p-3.5">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={isOpeningBalance}
                    onChange={(e) => setIsOpeningBalance(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-gold"
                  />
                  <div>
                    <p className="text-sm font-medium text-ink-primary">
                      ยกยอดสินทรัพย์ที่ถืออยู่แล้ว (ไม่หักเงินสดในกระเป๋า)
                    </p>
                    <p className="text-xs text-ink-muted">
                      เหมาะสำหรับบันทึกหุ้นที่ถืออยู่แล้วใน Dime! ระบบจะบันทึกเงินต้นและรายการซื้อคู่กัน ทำให้ยอดเงินสดไม่ติดลบ
                    </p>
                  </div>
                </label>

                {!isOpeningBalance ? (
                  <div className="border-t border-gold/10 pt-2.5">
                    <label className="mb-1 block text-xs font-medium text-ink-primary">
                      ตัดยอดจากกระเป๋าเงินสด ({holdingCurrency}){" "}
                      <span className="text-crimson-loss">*</span>
                    </label>
                    <select
                      required={!isOpeningBalance}
                      value={holdingWalletId}
                      onChange={(e) => setHoldingWalletId(e.target.value)}
                      className="w-full rounded-xl border border-gold/20 bg-obsidian px-3 py-2 text-sm text-ink-primary"
                    >
                      <option value="">-- เลือกกระเป๋า {holdingCurrency} --</option>
                      {matchingWallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} (คงเหลือ {formatCurrency(w.current_balance, w.currency)})
                        </option>
                      ))}
                    </select>
                    {matchingWallets.length === 0 ? (
                      <p className="mt-1 text-xs text-crimson-loss">
                        ยังไม่มีกระเป๋าเงินสดสกุล {holdingCurrency} ในพอร์ตนี้ — ติ๊ก &ldquo;ยกยอดสินทรัพย์ที่ถืออยู่แล้ว&rdquo; หรือไปสร้างกระเป๋าในหน้าเงินสด
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-xl border border-gold/20 px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-slate-elevated"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft disabled:opacity-50"
                >
                  {isPending ? "กำลังบันทึกและดึงราคา..." : "บันทึกสินทรัพย์เข้าพอร์ต"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import type { CurrencyCode, WalletRole } from "@/types/database";
import {
  convertCurrency,
  formatCurrency,
  roundTo,
  toNum,
  type CashAccountRow,
  type PortfolioRow,
  type TransactionRow,
} from "@/lib/finance";
import { DatePicker, getTodayIsoInTimezone } from "@/components/ui/DatePicker";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { useLiveFxRate } from "@/lib/finance/useLiveFxRate";
import {
  createCashAccountAction,
  deleteCashAccountAction,
  recordCashDepositAction,
  recordCashWithdrawalAction,
  recordFxExchangeAction,
  recordInternalTransferAction,
  updateCashAccountAction,
  type InsufficientCashInfo,
} from "@/app/(app)/cash/actions";

interface CashClientProps {
  portfolios: PortfolioRow[];
  wallets: CashAccountRow[];
  cashTransactions: TransactionRow[];
  baseCurrency: CurrencyCode;
  usdToThb: number;
  timezone: string;
  initialPortfolioFilter?: string;
  isConfigured: boolean;
}

type CashActionMode = "deposit" | "withdrawal" | "internal_transfer" | "fx_exchange";

const WALLET_ROLE_LABELS: Record<WalletRole, string> = {
  main: "เงินสดหลัก",
  dip_reserve: "เงินสดสำรอง",
  dividend_pool: "กองเงินปันผล",
  other: "อื่น ๆ",
};

export function CashClient({
  portfolios,
  wallets,
  cashTransactions,
  baseCurrency,
  usdToThb,
  timezone,
  initialPortfolioFilter = "",
  isConfigured,
}: CashClientProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [portfolioFilter, setPortfolioFilter] = useState(initialPortfolioFilter);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<CashAccountRow | null>(null);
  const [editWalletName, setEditWalletName] = useState("");
  const [editWalletRole, setEditWalletRole] = useState<WalletRole>("main");
  const [editConflictMsg, setEditConflictMsg] = useState<string | null>(null);

  // Create Wallet Form
  const [newWalletPortfolioId, setNewWalletPortfolioId] = useState(
    initialPortfolioFilter || portfolios[0]?.id || ""
  );
  const [newWalletName, setNewWalletName] = useState("");
  const [newWalletRole, setNewWalletRole] = useState<WalletRole>("main");
  const [newWalletCurrency, setNewWalletCurrency] = useState<CurrencyCode>("THB");

  // Cash Action Form
  const [mode, setMode] = useState<CashActionMode>("deposit");
  const [tradeDate, setTradeDate] = useState(() => getTodayIsoInTimezone(timezone));
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? "");
  const [destWalletId, setDestWalletId] = useState(wallets[1]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [fee, setFee] = useState("0");
  const [fxRate, setFxRate] = useState("");
  const [fxManualOverride, setFxManualOverride] = useState(false);
  const [notes, setNotes] = useState("");
  const [insufficientInfo, setInsufficientInfo] = useState<InsufficientCashInfo | null>(null);

  const liveFx = useLiveFxRate({
    enabled: mode === "fx_exchange" || isConfigured,
  });

  useEffect(() => {
    if (liveFx.rate && !fxManualOverride) {
      setFxRate(liveFx.rate.toFixed(4));
    }
  }, [liveFx.rate, fxManualOverride]);

  const portfolioMap = useMemo(
    () => new Map(portfolios.map((p) => [p.id, p])),
    [portfolios]
  );
  const walletMap = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );

  const filteredWallets = useMemo(
    () =>
      wallets.filter(
        (w) => !w.is_archived && (!portfolioFilter || w.portfolio_id === portfolioFilter)
      ),
    [wallets, portfolioFilter]
  );

  const totals = useMemo(() => {
    let thb = 0;
    let usd = 0;
    let dipBase = 0;
    for (const w of filteredWallets) {
      const bal = toNum(w.current_balance, 0);
      if (w.currency === "THB") thb += bal;
      else usd += bal;
      if (w.wallet_role === "dip_reserve") {
        dipBase += convertCurrency(bal, w.currency, baseCurrency, usdToThb);
      }
    }
    const totalBase =
      convertCurrency(thb, "THB", baseCurrency, usdToThb) +
      convertCurrency(usd, "USD", baseCurrency, usdToThb);
    return {
      thb: roundTo(thb, 2),
      usd: roundTo(usd, 2),
      totalBase: roundTo(totalBase, 2),
      dipBase: roundTo(dipBase, 2),
    };
  }, [filteredWallets, baseCurrency, usdToThb]);

  const sourceWallet = walletMap.get(walletId);
  const destWallet = walletMap.get(destWalletId);

  const computedFxDestAmount = useMemo(() => {
    const srcAmt = toNum(amount, 0);
    const rate = toNum(fxRate, liveFx.rate ?? usdToThb);
    if (srcAmt <= 0 || rate <= 0 || !sourceWallet || !destWallet) return 0;
    if (sourceWallet.currency === "THB" && destWallet.currency === "USD") {
      return roundTo(srcAmt / rate, 8);
    }
    if (sourceWallet.currency === "USD" && destWallet.currency === "THB") {
      return roundTo(srcAmt * rate, 8);
    }
    return 0;
  }, [amount, fxRate, liveFx.rate, usdToThb, sourceWallet, destWallet]);

  function openEditWallet(w: CashAccountRow) {
    setEditingWallet(w);
    setEditWalletName(w.name);
    setEditWalletRole(w.wallet_role === "dip_reserve" ? "other" : w.wallet_role);
    setEditConflictMsg(null);
  }

  function handleUpdateWallet(e: React.FormEvent) {
    e.preventDefault();
    if (!editingWallet) return;
    setEditConflictMsg(null);
    startTransition(async () => {
      const res = await updateCashAccountAction({
        id: editingWallet.id,
        name: editWalletName,
        wallet_role: editWalletRole,
        version: editingWallet.version,
      });
      if (!res.ok) {
        if (res.conflict) setEditConflictMsg(res.message);
        showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
        return;
      }
      showToast({ variant: "success", title: res.message });
      setEditingWallet(null);
      router.refresh();
    });
  }

  function handleDeleteWallet(w: CashAccountRow) {
    if (
      !window.confirm(
        `ยืนยันลบ/เก็บเข้าคลังกระเป๋า "${w.name}"? (หากมีประวัติธุรกรรมจะเก็บเข้าคลังโดยอัตโนมัติ)`
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await deleteCashAccountAction({
        id: w.id,
        version: w.version,
      });
      if (!res.ok) {
        showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
        return;
      }
      showToast({ variant: "success", title: res.message });
      router.refresh();
    });
  }

  function handleCreateWallet(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createCashAccountAction({
        portfolio_id: newWalletPortfolioId,
        name: newWalletName,
        wallet_role: newWalletRole,
        currency: newWalletCurrency,
      });
      if (!res.ok) {
        showToast({ variant: "error", title: res.message });
        return;
      }
      showToast({ variant: "success", title: res.message });
      setNewWalletName("");
      setCreateModalOpen(false);
      router.refresh();
    });
  }

  function handleCashSubmit(e: React.FormEvent) {
    e.preventDefault();
    setInsufficientInfo(null);

    const numAmount = toNum(amount, 0);
    const numFee = toNum(fee, 0);
    const numFx = toNum(fxRate, liveFx.rate ?? usdToThb);

    startTransition(async () => {
      let res;
      if (mode === "deposit") {
        res = await recordCashDepositAction({
          wallet_id: walletId,
          trade_date: tradeDate,
          amount: numAmount,
          fee: numFee,
          fx_rate_to_base:
            sourceWallet?.currency === baseCurrency ? 1 : numFx > 0 ? numFx : usdToThb,
          notes: notes || null,
        });
      } else if (mode === "withdrawal") {
        res = await recordCashWithdrawalAction({
          wallet_id: walletId,
          trade_date: tradeDate,
          amount: numAmount,
          fee: numFee,
          fx_rate_to_base:
            sourceWallet?.currency === baseCurrency ? 1 : numFx > 0 ? numFx : usdToThb,
          notes: notes || null,
        });
      } else if (mode === "internal_transfer") {
        res = await recordInternalTransferAction({
          source_wallet_id: walletId,
          dest_wallet_id: destWalletId,
          trade_date: tradeDate,
          amount: numAmount,
          fee: numFee,
          notes: notes || null,
        });
      } else {
        res = await recordFxExchangeAction({
          source_wallet_id: walletId,
          dest_wallet_id: destWalletId,
          trade_date: tradeDate,
          source_amount: numAmount,
          dest_amount: computedFxDestAmount,
          fx_rate_usd_thb: numFx > 0 ? numFx : usdToThb,
          fee: numFee,
          notes: notes || null,
        });
      }

      if (!res.ok) {
        if (res.insufficientCash) {
          setInsufficientInfo(res.insufficientCash);
        }
        showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
        return;
      }

      showToast({ variant: "success", title: res.message });
      setAmount("");
      setFee("0");
      setNotes("");
      router.refresh();
    });
  }

  function applyQuickTopUp(targetWalletId: string, shortfall: number) {
    setMode("deposit");
    setWalletId(targetWalletId);
    setAmount(shortfall.toFixed(2));
    setFee("0");
    setInsufficientInfo(null);
  }

  function applyQuickTransferTo(targetWalletId: string, shortfall: number) {
    const target = walletMap.get(targetWalletId);
    const sameCurrOther = wallets.find(
      (w) => !w.is_archived && w.id !== targetWalletId && w.currency === target?.currency
    );
    setMode("internal_transfer");
    if (sameCurrOther) setWalletId(sameCurrOther.id);
    setDestWalletId(targetWalletId);
    setAmount(shortfall.toFixed(2));
    setInsufficientInfo(null);
  }

  function applyQuickFxTo(targetWalletId: string) {
    const target = walletMap.get(targetWalletId);
    const otherCurr = wallets.find(
      (w) => !w.is_archived && w.id !== targetWalletId && w.currency !== target?.currency
    );
    setMode("fx_exchange");
    if (otherCurr) setWalletId(otherCurr.id);
    setDestWalletId(targetWalletId);
    setInsufficientInfo(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            เงินสดและกระเป๋าเงิน (Cash Ledger)
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            แยกกระเป๋าเงินสด THB / USD ตามพอร์ต คุมยอดไม่ให้ติดลบอย่างเข้มงวด
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={portfolioFilter}
            onChange={(e) => setPortfolioFilter(e.target.value)}
            aria-label="กรองตามพอร์ต"
            className="rounded-xl border border-gold/20 bg-slate-surface px-3 py-2 text-xs text-ink-primary focus:border-gold/60 focus:outline-none"
          >
            <option value="">ทุกพอร์ต</option>
            {portfolios.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!isConfigured || portfolios.length === 0}
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            สร้างกระเป๋าเงินสด
          </button>
        </div>
      </div>

      {portfolios.length === 0 ? (
        <EmptyState
          badge={isConfigured ? "เริ่มสร้างพอร์ตก่อน" : "รอเชื่อมต่อฐานข้อมูล"}
          title="ยังไม่มีพอร์ตและกระเป๋าเงินสด"
          description="สร้างพอร์ตการลงทุนก่อน จากนั้นคุณสามารถแยกกระเป๋าเงินสด THB และ USD ได้หลายใบต่อพอร์ต"
          action={
            isConfigured ? (
              <Link
                href="/portfolios"
                className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-soft"
              >
                ไปหน้าสร้างพอร์ต
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Summary KPI */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-ink-muted">เงินสดรวมทั้งหมด ({baseCurrency})</p>
              <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
                {formatCurrency(totals.totalBase, baseCurrency)}
              </p>
              <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
                อ้างอิง FX {(liveFx.rate ?? usdToThb).toFixed(2)} THB/USD
              </p>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-ink-muted">ยอดเงินสด THB</p>
              <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
                {formatCurrency(totals.thb, "THB")}
              </p>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-ink-muted">ยอดเงินสด USD</p>
              <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
                {formatCurrency(totals.usd, "USD")}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Wallets Grid */}
            <div className="space-y-3 lg:col-span-7">
              <h2 className="text-base font-semibold text-ink-primary">
                กระเป๋าเงินสด ({filteredWallets.length})
              </h2>
              {filteredWallets.length === 0 ? (
                <div className="surface-card rounded-2xl p-6 text-center text-sm text-ink-secondary">
                  ยังไม่มีกระเป๋าเงินสดในพอร์ตที่เลือก กดปุ่ม &ldquo;สร้างกระเป๋าเงินสด&rdquo; ด้านบน
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredWallets.map((w) => {
                    const pName = portfolioMap.get(w.portfolio_id)?.name ?? "—";
                    return (
                      <div
                        key={w.id}
                        className="surface-card flex flex-col justify-between rounded-2xl p-4"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-gold-soft">{pName}</p>
                              <h3 className="truncate text-sm font-semibold text-ink-primary">
                                {w.name}
                              </h3>
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="shrink-0 rounded-full bg-slate-elevated px-2 py-0.5 text-[10px] font-medium text-ink-secondary">
                                {WALLET_ROLE_LABELS[w.wallet_role]}
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditWallet(w)}
                                aria-label={`แก้ไขกระเป๋า ${w.name}`}
                                title="แก้ไขชื่อกระเป๋า"
                                className="rounded-lg p-1 text-ink-muted hover:bg-slate-elevated hover:text-gold-soft"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleDeleteWallet(w)}
                                aria-label={`ลบกระเป๋า ${w.name}`}
                                title="ลบหรือเก็บกระเป๋าเข้าคลัง"
                                className="rounded-lg p-1 text-ink-muted hover:bg-crimson-loss/15 hover:text-crimson-loss disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="mt-3 text-xl font-semibold text-ink-primary tabular-nums">
                            {formatCurrency(w.current_balance, w.currency)}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            ≈{" "}
                            {formatCurrency(
                              convertCurrency(
                                toNum(w.current_balance, 0),
                                w.currency,
                                baseCurrency,
                                usdToThb
                              ),
                              baseCurrency
                            )}
                          </p>
                        </div>

                        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-gold/10 pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              setMode("deposit");
                              setWalletId(w.id);
                              setInsufficientInfo(null);
                            }}
                            className="rounded-lg bg-emerald-profit/15 px-2.5 py-1 text-[11px] font-medium text-emerald-profit hover:bg-emerald-profit/25"
                          >
                            ฝาก
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMode("withdrawal");
                              setWalletId(w.id);
                              setInsufficientInfo(null);
                            }}
                            className="rounded-lg bg-crimson-loss/15 px-2.5 py-1 text-[11px] font-medium text-crimson-loss hover:bg-crimson-loss/25"
                          >
                            ถอน
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMode("internal_transfer");
                              setWalletId(w.id);
                              setInsufficientInfo(null);
                            }}
                            className="rounded-lg bg-slate-elevated px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink-primary"
                          >
                            โอน
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMode("fx_exchange");
                              setWalletId(w.id);
                              setInsufficientInfo(null);
                            }}
                            className="rounded-lg bg-gold/15 px-2.5 py-1 text-[11px] font-medium text-gold-soft hover:bg-gold/25"
                          >
                            แลก FX
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cash Movement Form */}
            <div className="lg:col-span-5">
              <div className="surface-card rounded-2xl p-5">
                <h2 className="text-base font-semibold text-ink-primary">บันทึกรายการเงินสด</h2>
                <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-obsidian/70 p-1 sm:grid-cols-4">
                  {(
                    [
                      { id: "deposit", label: "ฝากเงิน", Icon: ArrowDownLeft },
                      { id: "withdrawal", label: "ถอนเงิน", Icon: ArrowUpRight },
                      { id: "internal_transfer", label: "โอนภายใน", Icon: ArrowLeftRight },
                      { id: "fx_exchange", label: "แลก FX", Icon: RefreshCw },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setMode(id);
                        setInsufficientInfo(null);
                      }}
                      className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
                        mode === id
                          ? "bg-gold text-obsidian font-semibold"
                          : "text-ink-secondary hover:text-ink-primary"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                {insufficientInfo ? (
                  <div className="mt-4 rounded-xl border border-crimson-loss/40 bg-crimson-loss/10 p-3.5 text-xs">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-crimson-loss" />
                      <div className="space-y-2">
                        <p className="font-semibold text-ink-primary">
                          ยอดเงินใน &ldquo;{insufficientInfo.walletName}&rdquo; ไม่เพียงพอ (ห้ามติดลบ)
                        </p>
                        <p className="text-ink-secondary tabular-nums">
                          คงเหลือ{" "}
                          {formatCurrency(
                            insufficientInfo.currentBalance,
                            insufficientInfo.currency
                          )}{" "}
                          · ต้องการ{" "}
                          {formatCurrency(
                            insufficientInfo.requiredAmount,
                            insufficientInfo.currency
                          )}{" "}
                          · ขาดอีก{" "}
                          <span className="font-semibold text-crimson-loss">
                            {formatCurrency(
                              insufficientInfo.shortfall,
                              insufficientInfo.currency
                            )}
                          </span>
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              applyQuickTopUp(
                                insufficientInfo.walletId,
                                insufficientInfo.shortfall
                              )
                            }
                            className="rounded-lg bg-emerald-profit/20 px-2.5 py-1 font-medium text-emerald-profit hover:bg-emerald-profit/30"
                          >
                            + เติมเงินด่วน
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applyQuickTransferTo(
                                insufficientInfo.walletId,
                                insufficientInfo.shortfall
                              )
                            }
                            className="rounded-lg bg-slate-elevated px-2.5 py-1 font-medium text-ink-primary hover:bg-prussian/50"
                          >
                            โอนจากกระเป๋าอื่น
                          </button>
                          <button
                            type="button"
                            onClick={() => applyQuickFxTo(insufficientInfo.walletId)}
                            className="rounded-lg bg-gold/20 px-2.5 py-1 font-medium text-gold-soft hover:bg-gold/30"
                          >
                            แลกเงิน FX เข้ากระเป๋านี้
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}

                <form onSubmit={handleCashSubmit} className="mt-4 space-y-3.5">
                  <DatePicker
                    label="วันที่ทำรายการ"
                    value={tradeDate}
                    onChange={setTradeDate}
                    timezone={timezone}
                    required
                  />

                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-primary">
                      {mode === "deposit"
                        ? "กระเป๋าปลายทาง"
                        : mode === "withdrawal"
                          ? "กระเป๋าที่จะถอนออก"
                          : "กระเป๋าต้นทาง"}
                    </label>
                    <select
                      required
                      value={walletId}
                      onChange={(e) => setWalletId(e.target.value)}
                      className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                    >
                      <option value="">-- เลือกกระเป๋า --</option>
                      {wallets
                        .filter((w) => !w.is_archived)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            [{portfolioMap.get(w.portfolio_id)?.name ?? ""}] {w.name} (
                            {formatCurrency(w.current_balance, w.currency)})
                          </option>
                        ))}
                    </select>
                  </div>

                  {mode === "internal_transfer" || mode === "fx_exchange" ? (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-primary">
                        กระเป๋าปลายทาง
                      </label>
                      <select
                        required
                        value={destWalletId}
                        onChange={(e) => setDestWalletId(e.target.value)}
                        className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                      >
                        <option value="">-- เลือกกระเป๋าปลายทาง --</option>
                        {wallets
                          .filter(
                            (w) =>
                              !w.is_archived &&
                              w.id !== walletId &&
                              (mode === "internal_transfer"
                                ? !sourceWallet || w.currency === sourceWallet.currency
                                : !sourceWallet || w.currency !== sourceWallet.currency)
                          )
                          .map((w) => (
                            <option key={w.id} value={w.id}>
                              [{portfolioMap.get(w.portfolio_id)?.name ?? ""}] {w.name} (
                              {formatCurrency(w.current_balance, w.currency)})
                            </option>
                          ))}
                      </select>
                    </div>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-primary">
                        จำนวนเงิน ({sourceWallet?.currency ?? "THB"})
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-primary">
                        ค่าธรรมเนียม ({sourceWallet?.currency ?? "THB"})
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={fee}
                        onChange={(e) => setFee(e.target.value)}
                        className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none"
                      />
                    </div>
                  </div>

                  {mode === "fx_exchange" ? (
                    <div className="space-y-2 rounded-xl border border-gold/20 bg-obsidian/60 p-3">
                      <div>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <label className="block text-xs font-medium text-ink-primary">
                            อัตราแลกเปลี่ยน (THB ต่อ 1 USD)
                          </label>
                          <button
                            type="button"
                            disabled={liveFx.isLoading}
                            onClick={async () => {
                              setFxManualOverride(false);
                              const fresh = await liveFx.refresh(true);
                              if (fresh) setFxRate(fresh.toFixed(4));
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
                          required
                          value={fxRate}
                          placeholder={
                            liveFx.isLoading ? "กำลังดึงเรตล่าสุด..." : usdToThb.toFixed(4)
                          }
                          onChange={(e) => {
                            setFxRate(e.target.value);
                            setFxManualOverride(e.target.value.trim().length > 0);
                          }}
                          className="w-full rounded-lg border border-gold/20 bg-obsidian px-3 py-2 text-sm text-ink-primary tabular-nums placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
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
                      <div className="flex items-center justify-between text-xs text-ink-secondary tabular-nums">
                        <span>ยอดที่จะได้รับเข้ากระเป๋าปลายทาง:</span>
                        <span className="font-semibold text-gold-soft">
                          {destWallet
                            ? formatCurrency(computedFxDestAmount, destWallet.currency)
                            : "—"}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-primary">
                      หมายเหตุ
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="เช่น โอนเข้ากระเป๋าหลัก หรือ แลกเงินซื้อหุ้น US"
                      className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isPending || !walletId}
                    className="w-full rounded-xl bg-gold py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isPending
                      ? "กำลังบันทึก..."
                      : mode === "deposit"
                        ? "ยืนยันฝากเงิน"
                        : mode === "withdrawal"
                          ? "ยืนยันถอนเงิน"
                          : mode === "internal_transfer"
                            ? "ยืนยันโอนเงินภายใน"
                            : "ยืนยันแลกเปลี่ยนสกุลเงิน"}
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Cash History */}
          <section className="surface-card rounded-2xl p-5">
            <h2 className="text-base font-semibold text-ink-primary">
              ประวัติความเคลื่อนไหวเงินสดล่าสุด
            </h2>
            {cashTransactions.length === 0 ? (
              <p className="mt-3 text-sm text-ink-secondary">ยังไม่มีรายการฝาก ถอน โอน หรือแลกเงิน</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-gold/15 text-xs text-ink-muted">
                      <th className="pb-2 font-medium">วันที่</th>
                      <th className="pb-2 font-medium">ประเภท</th>
                      <th className="pb-2 font-medium">กระเป๋า</th>
                      <th className="pb-2 text-right font-medium">ยอดสุทธิ</th>
                      <th className="pb-2 pl-4 font-medium">รายละเอียด</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold/10 tabular-nums">
                    {cashTransactions.slice(0, 20).map((tx) => {
                      const src = tx.cash_account_id ? walletMap.get(tx.cash_account_id) : null;
                      const dst = tx.counter_cash_account_id
                        ? walletMap.get(tx.counter_cash_account_id)
                        : null;
                      return (
                        <tr key={tx.id}>
                          <td className="py-2.5 text-ink-secondary">{tx.trade_date}</td>
                          <td className="py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                tx.tx_type === "deposit"
                                  ? "bg-emerald-profit/15 text-emerald-profit"
                                  : tx.tx_type === "withdrawal"
                                    ? "bg-crimson-loss/15 text-crimson-loss"
                                    : "bg-gold/15 text-gold-soft"
                              }`}
                            >
                              {tx.tx_type === "deposit"
                                ? "ฝากเงิน"
                                : tx.tx_type === "withdrawal"
                                  ? "ถอนเงิน"
                                  : tx.tx_type === "internal_transfer"
                                    ? "โอนภายใน"
                                    : "แลก FX"}
                            </span>
                          </td>
                          <td className="py-2.5 text-ink-primary">
                            {src?.name ?? "—"}
                            {dst ? ` → ${dst.name}` : ""}
                          </td>
                          <td className="py-2.5 text-right font-medium text-ink-primary">
                            {formatCurrency(tx.net_amount, tx.currency)}
                            {tx.counter_amount && tx.counter_currency ? (
                              <span className="block text-[11px] text-gold-soft">
                                → {formatCurrency(tx.counter_amount, tx.counter_currency)}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 pl-4 text-xs text-ink-secondary">
                            {tx.notes ?? "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Create Wallet Modal */}
      {createModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="สร้างกระเป๋าเงินสด"
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card animate-scale-in w-full max-w-md rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gold/15 pb-3">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-gold" />
                <h2 className="text-base font-semibold text-ink-primary">สร้างกระเป๋าเงินสดใหม่</h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWallet} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-primary">พอร์ต</label>
                <select
                  required
                  value={newWalletPortfolioId}
                  onChange={(e) => setNewWalletPortfolioId(e.target.value)}
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-primary">
                  ชื่อกระเป๋า <span className="text-crimson-loss">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newWalletName}
                  onChange={(e) => setNewWalletName(e.target.value)}
                  placeholder="เช่น กระเป๋าหลัก USD, กระเป๋าเงินปันผล"
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">บทบาท</label>
                  <select
                    value={newWalletRole}
                    onChange={(e) => setNewWalletRole(e.target.value as WalletRole)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    <option value="main">เงินสดหลัก</option>
                    <option value="dividend_pool">กองเงินปันผล</option>
                    <option value="other">อื่น ๆ</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    สกุลเงิน
                  </label>
                  <select
                    value={newWalletCurrency}
                    onChange={(e) => setNewWalletCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    <option value="THB">THB</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-ink-muted">
                กระเป๋าใหม่เริ่มที่ยอด 0.00 เพื่อรักษาความถูกต้องของบัญชีธุรกรรม (เติมยอดผ่านปุ่มฝาก/โอน/แลก FX)
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="rounded-xl border border-gold/20 px-4 py-2 text-xs font-medium text-ink-secondary"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft disabled:opacity-50"
                >
                  {isPending ? "กำลังสร้าง..." : "สร้างกระเป๋า"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      {/* Edit Wallet Modal */}
      {editingWallet ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขกระเป๋าเงินสด"
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card animate-scale-in w-full max-w-md rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gold/15 pb-3">
              <div className="flex items-center gap-2">
                <Pencil className="h-4 w-4 text-gold" />
                <h2 className="text-base font-semibold text-ink-primary">
                  แก้ไขกระเป๋าเงินสด ({editingWallet.currency})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingWallet(null)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editConflictMsg ? (
              <div className="mt-3 rounded-xl border border-gold/50 bg-gold/10 p-3 text-xs text-gold-soft">
                {editConflictMsg}
              </div>
            ) : null}

            <form onSubmit={handleUpdateWallet} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-primary">
                  ชื่อกระเป๋า <span className="text-crimson-loss">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editWalletName}
                  onChange={(e) => setEditWalletName(e.target.value)}
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-primary">บทบาท</label>
                <select
                  value={editWalletRole}
                  onChange={(e) => setEditWalletRole(e.target.value as WalletRole)}
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                >
                  <option value="main">เงินสดหลัก</option>
                  <option value="dividend_pool">กองเงินปันผล</option>
                  <option value="other">อื่น ๆ</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingWallet(null)}
                  className="rounded-xl border border-gold/20 px-4 py-2 text-xs font-medium text-ink-secondary"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft disabled:opacity-50"
                >
                  {isPending ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

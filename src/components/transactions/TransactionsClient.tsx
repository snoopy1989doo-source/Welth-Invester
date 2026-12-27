"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  History,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { CurrencyCode, TransactionType } from "@/types/database";
import {
  computeTransactionNetAmount,
  formatCurrency,
  formatQuantity,
  roundTo,
  toNum,
  type AssetRow,
  type CashAccountRow,
  type PortfolioRow,
  type TransactionRow,
} from "@/lib/finance";
import { DatePicker, getTodayIsoInTimezone } from "@/components/ui/DatePicker";
import { AssetLogo } from "@/components/ui/AssetLogo";
import { AssetSearchCombobox } from "@/components/ui/AssetSearchCombobox";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { useLiveFxRate } from "@/lib/finance/useLiveFxRate";
import type { InsufficientCashInfo } from "@/app/(app)/cash/actions";
import {
  createTransactionAction,
  getTransactionAuditLogsAction,
  revertTransactionFromAuditAction,
  softDeleteTransactionAction,
  updateTransactionAction,
  type AuditLogRow,
} from "@/app/(app)/transactions/actions";

interface TransactionsClientProps {
  portfolios: PortfolioRow[];
  wallets: CashAccountRow[];
  assets: AssetRow[];
  transactions: TransactionRow[];
  baseCurrency: CurrencyCode;
  usdToThb: number;
  timezone: string;
  initialPortfolioId?: string;
  initialAssetId?: string;
  isConfigured: boolean;
}

const TX_TYPE_LABELS: Record<TransactionType, { label: string; badgeClass: string }> = {
  buy: { label: "ซื้อ (Buy)", badgeClass: "bg-emerald-profit/15 text-emerald-profit" },
  sell: { label: "ขาย (Sell)", badgeClass: "bg-crimson-loss/15 text-crimson-loss" },
  dividend: { label: "ปันผล (Dividend)", badgeClass: "bg-gold/15 text-gold-soft" },
  deposit: { label: "ฝากเงิน", badgeClass: "bg-emerald-profit/15 text-emerald-profit" },
  withdrawal: { label: "ถอนเงิน", badgeClass: "bg-crimson-loss/15 text-crimson-loss" },
  internal_transfer: { label: "โอนภายใน", badgeClass: "bg-slate-elevated text-ink-secondary" },
  fx_exchange: { label: "แลก FX", badgeClass: "bg-gold/15 text-gold-soft" },
  fee: { label: "ค่าธรรมเนียม", badgeClass: "bg-crimson-loss/15 text-crimson-loss" },
  tax: { label: "ภาษี", badgeClass: "bg-crimson-loss/15 text-crimson-loss" },
  stock_split: { label: "แตกพาร์ (Split)", badgeClass: "bg-prussian/60 text-gold-soft" },
  stock_bonus: { label: "หุ้นปันผล/โบนัส", badgeClass: "bg-prussian/60 text-gold-soft" },
  asset_transfer: { label: "โอนสินทรัพย์", badgeClass: "bg-slate-elevated text-ink-secondary" },
};

type CreatableTxType =
  | "buy"
  | "sell"
  | "dividend"
  | "stock_split"
  | "stock_bonus"
  | "asset_transfer"
  | "fee"
  | "tax";

export function TransactionsClient({
  portfolios,
  wallets,
  assets,
  transactions,
  baseCurrency,
  usdToThb,
  timezone,
  initialPortfolioId = "",
  initialAssetId = "",
  isConfigured,
}: TransactionsClientProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  // Filters
  const [portfolioFilter, setPortfolioFilter] = useState(initialPortfolioId);
  const [assetFilter, setAssetFilter] = useState(initialAssetId);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  // Create / Edit Modal State
  const [formOpen, setFormOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRow | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [insufficientInfo, setInsufficientInfo] = useState<InsufficientCashInfo | null>(null);

  const [txType, setTxType] = useState<CreatableTxType>("buy");
  const [portfolioId, setPortfolioId] = useState(initialPortfolioId || portfolios[0]?.id || "");
  const [cashAccountId, setCashAccountId] = useState("");
  const [assetId, setAssetId] = useState(initialAssetId || assets[0]?.id || "");
  const [tradeDate, setTradeDate] = useState(() => getTodayIsoInTimezone(timezone));
  const [quantity, setQuantity] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [grossAmount, setGrossAmount] = useState("");
  const [showFeeBreakdown, setShowFeeBreakdown] = useState(false);
  const [commission, setCommission] = useState("0");
  const [vatTax, setVatTax] = useState("0");
  const [otherFees, setOtherFees] = useState("0");
  const [withholdingTax, setWithholdingTax] = useState("0");
  const [makingCharge, setMakingCharge] = useState("0");
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [fxRateToBase, setFxRateToBase] = useState("");
  const [fxManualOverride, setFxManualOverride] = useState(false);
  const [splitRatio, setSplitRatio] = useState("");
  const [notes, setNotes] = useState("");

  const liveFx = useLiveFxRate({
    enabled: formOpen && currency !== baseCurrency && !editingTx,
  });

  useEffect(() => {
    if (liveFx.rate && !fxManualOverride && !editingTx) {
      setFxRateToBase(liveFx.rate.toFixed(4));
    }
  }, [liveFx.rate, fxManualOverride, editingTx]);

  // Audit Log Drawer State
  const [auditTx, setAuditTx] = useState<TransactionRow | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const portfolioMap = useMemo(() => new Map(portfolios.map((p) => [p.id, p])), [portfolios]);
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);
  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const selectedAsset = assetMap.get(assetId);
  const isGoldOrSilver =
    selectedAsset?.asset_class === "gold_bar" ||
    selectedAsset?.asset_class === "gold_ornament" ||
    selectedAsset?.asset_class === "silver";

  const portfolioWallets = useMemo(
    () =>
      wallets.filter(
        (w) => !w.is_archived && w.portfolio_id === portfolioId && w.currency === currency
      ),
    [wallets, portfolioId, currency]
  );

  const previewGross = useMemo(() => {
    const manualGross = toNum(grossAmount, 0);
    if (manualGross > 0) return manualGross;
    const q = Math.abs(toNum(quantity, 0));
    const p = toNum(unitPrice, 0);
    return roundTo(q * p, 8);
  }, [grossAmount, quantity, unitPrice]);

  const previewNet = useMemo(
    () =>
      computeTransactionNetAmount({
        txType: editingTx ? editingTx.tx_type : txType,
        grossAmount: previewGross,
        commission: toNum(commission, 0),
        vatTax: toNum(vatTax, 0),
        otherFees: toNum(otherFees, 0),
        withholdingTax: toNum(withholdingTax, 0),
        makingCharge: toNum(makingCharge, 0),
      }),
    [editingTx, txType, previewGross, commission, vatTax, otherFees, withholdingTax, makingCharge]
  );

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (portfolioFilter && tx.portfolio_id !== portfolioFilter) return false;
      if (assetFilter && tx.asset_id !== assetFilter) return false;
      if (typeFilter !== "all" && tx.tx_type !== typeFilter) return false;
      if (!q) return true;
      const asset = tx.asset_id ? assetMap.get(tx.asset_id) : null;
      return (
        (asset?.symbol ?? "").toLowerCase().includes(q) ||
        (asset?.name ?? "").toLowerCase().includes(q) ||
        (tx.notes ?? "").toLowerCase().includes(q) ||
        tx.trade_date.includes(q)
      );
    });
  }, [transactions, portfolioFilter, assetFilter, typeFilter, search, assetMap]);

  function openCreateModal() {
    setEditingTx(null);
    setConflictMsg(null);
    setInsufficientInfo(null);
    setTxType("buy");
    const defaultPort = portfolioFilter || portfolios[0]?.id || "";
    setPortfolioId(defaultPort);
    const defaultAsset = assetMap.get(initialAssetId) ?? assets[0];
    setAssetId(defaultAsset?.id ?? "");
    const nextCurr = defaultAsset?.currency ?? baseCurrency;
    setCurrency(nextCurr);
    const matchingWallet = wallets.find(
      (w) => !w.is_archived && w.portfolio_id === defaultPort && w.currency === nextCurr
    );
    setCashAccountId(matchingWallet?.id ?? "");
    setTradeDate(getTodayIsoInTimezone(timezone));
    setQuantity("");
    setUnitPrice("");
    setGrossAmount("");
    setCommission("0");
    setVatTax("0");
    setOtherFees("0");
    setWithholdingTax("0");
    setMakingCharge("0");
    setFxManualOverride(false);
    setFxRateToBase(liveFx.rate ? liveFx.rate.toFixed(4) : "");
    setSplitRatio("");
    setNotes("");
    setShowFeeBreakdown(false);
    setFormOpen(true);
  }

  function openEditModal(tx: TransactionRow) {
    setEditingTx(tx);
    setConflictMsg(null);
    setInsufficientInfo(null);
    setPortfolioId(tx.portfolio_id);
    setCashAccountId(tx.cash_account_id ?? "");
    setAssetId(tx.asset_id ?? "");
    setCurrency(tx.currency);
    setTradeDate(tx.trade_date);
    setQuantity(tx.quantity ?? "");
    setUnitPrice(tx.unit_price ?? "");
    setGrossAmount(tx.gross_amount);
    setCommission(tx.commission);
    setVatTax(tx.vat_tax);
    setOtherFees(tx.other_fees);
    setWithholdingTax(tx.withholding_tax);
    setMakingCharge(tx.making_charge);
    setFxManualOverride(Boolean(tx.fx_rate_to_base));
    setFxRateToBase(tx.fx_rate_to_base ?? (liveFx.rate ? liveFx.rate.toFixed(4) : ""));
    setSplitRatio(tx.split_ratio ?? "");
    setNotes(tx.notes ?? "");
    setShowFeeBreakdown(
      toNum(tx.commission, 0) > 0 || toNum(tx.vat_tax, 0) > 0 || toNum(tx.other_fees, 0) > 0
    );
    setFormOpen(true);
  }

  function handleAssetSelect(nextAssetId: string) {
    setAssetId(nextAssetId);
    const a = assetMap.get(nextAssetId);
    if (a) {
      setCurrency(a.currency);
      const matchingWallet = wallets.find(
        (w) => !w.is_archived && w.portfolio_id === portfolioId && w.currency === a.currency
      );
      setCashAccountId(matchingWallet?.id ?? "");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setConflictMsg(null);
    setInsufficientInfo(null);

    startTransition(async () => {
      if (editingTx) {
        const res = await updateTransactionAction({
          id: editingTx.id,
          trade_date: tradeDate,
          quantity: quantity !== "" ? Number(quantity) : null,
          unit_price: unitPrice !== "" ? Number(unitPrice) : null,
          gross_amount: previewGross,
          commission: toNum(commission, 0),
          vat_tax: toNum(vatTax, 0),
          other_fees: toNum(otherFees, 0),
          withholding_tax: toNum(withholdingTax, 0),
          making_charge: toNum(makingCharge, 0),
          fx_rate_to_base:
            currency === baseCurrency
              ? 1
              : toNum(fxRateToBase, liveFx.rate ?? usdToThb),
          split_ratio: splitRatio !== "" ? Number(splitRatio) : null,
          notes: notes || null,
          version: editingTx.version,
        });
        if (!res.ok) {
          if (res.conflict) setConflictMsg(res.message);
          if (res.insufficientCash) setInsufficientInfo(res.insufficientCash);
          showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
          return;
        }
        showToast({ variant: "success", title: res.message });
        setFormOpen(false);
        router.refresh();
      } else {
        const res = await createTransactionAction({
          portfolio_id: portfolioId,
          cash_account_id: cashAccountId || null,
          asset_id: assetId || null,
          tx_type: txType,
          trade_date: tradeDate,
          quantity: quantity !== "" ? Number(quantity) : null,
          unit_price: unitPrice !== "" ? Number(unitPrice) : null,
          gross_amount: previewGross,
          commission: toNum(commission, 0),
          vat_tax: toNum(vatTax, 0),
          other_fees: toNum(otherFees, 0),
          withholding_tax: toNum(withholdingTax, 0),
          making_charge: toNum(makingCharge, 0),
          currency,
          fx_rate_to_base:
            currency === baseCurrency
              ? 1
              : toNum(fxRateToBase, liveFx.rate ?? usdToThb),
          split_ratio: splitRatio !== "" ? Number(splitRatio) : null,
          notes: notes || null,
        });
        if (!res.ok) {
          if (res.insufficientCash) setInsufficientInfo(res.insufficientCash);
          showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
          return;
        }
        showToast({ variant: "success", title: res.message });
        setFormOpen(false);
        router.refresh();
      }
    });
  }

  function handleSoftDelete(tx: TransactionRow) {
    if (!window.confirm("ยืนยันลบรายการธุรกรรมนี้? (ยอดเงินสดจะถูกปรับคืนและเก็บประวัติใน Audit Log)")) {
      return;
    }
    startTransition(async () => {
      const res = await softDeleteTransactionAction({ id: tx.id, version: tx.version });
      if (!res.ok) {
        showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
        return;
      }
      showToast({ variant: "success", title: res.message });
      router.refresh();
    });
  }

  async function openAuditDrawer(tx: TransactionRow) {
    setAuditTx(tx);
    setAuditLoading(true);
    setAuditLogs([]);
    const res = await getTransactionAuditLogsAction(tx.id);
    setAuditLoading(false);
    if (!res.ok) {
      showToast({ variant: "error", title: res.message ?? "โหลด Audit Log ไม่สำเร็จ" });
      return;
    }
    setAuditLogs(res.logs);
  }

  function handleRevert(log: AuditLogRow) {
    if (!auditTx) return;
    startTransition(async () => {
      const res = await revertTransactionFromAuditAction({
        transaction_id: auditTx.id,
        audit_log_id: log.id,
        current_version: auditTx.version,
      });
      if (!res.ok) {
        showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
        return;
      }
      showToast({ variant: "success", title: res.message });
      setAuditTx(null);
      router.refresh();
    });
  }

  const activeType = editingTx ? editingTx.tx_type : txType;
  const needsAsset = [
    "buy",
    "sell",
    "dividend",
    "stock_split",
    "stock_bonus",
    "asset_transfer",
  ].includes(activeType);
  const needsCash = ["buy", "sell", "dividend", "fee", "tax"].includes(activeType);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            บัญชีธุรกรรม (Transaction Ledger)
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            บันทึกซื้อ/ขาย เศษหุ้น 8 ตำแหน่ง ปันผล ค่าธรรมเนียม แตกพาร์ พร้อม Audit Log & Revert
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/cash"
            className="rounded-xl border border-gold/25 bg-slate-surface px-3.5 py-2.5 text-xs font-medium text-ink-primary hover:border-gold/50"
          >
            ฝาก / ถอน / โอน / แลก FX
          </Link>
          <button
            type="button"
            disabled={!isConfigured || portfolios.length === 0}
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2.5 text-xs font-semibold text-obsidian hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            บันทึกธุรกรรมลงทุน
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาสัญลักษณ์, วันที่, หรือหมายเหตุ..."
            className="w-full rounded-xl border border-gold/20 bg-slate-surface py-2 pr-3 pl-10 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
          />
        </div>
        <select
          value={portfolioFilter}
          onChange={(e) => setPortfolioFilter(e.target.value)}
          aria-label="กรองตามพอร์ต"
          className="rounded-xl border border-gold/20 bg-slate-surface px-3 py-2 text-xs text-ink-primary"
        >
          <option value="">ทุกพอร์ต</option>
          {portfolios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="w-full sm:w-56">
          <AssetSearchCombobox
            assets={assets}
            value={assetFilter}
            onChange={setAssetFilter}
            allowAllOption
            allOptionLabel="ทุกสินทรัพย์"
            placeholder="กรองตามสินทรัพย์..."
            ariaLabel="กรองตามสินทรัพย์"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="กรองตามประเภท"
          className="rounded-xl border border-gold/20 bg-slate-surface px-3 py-2 text-xs text-ink-primary"
        >
          <option value="all">ทุกประเภท</option>
          {(Object.keys(TX_TYPE_LABELS) as TransactionType[]).map((t) => (
            <option key={t} value={t}>
              {TX_TYPE_LABELS[t].label}
            </option>
          ))}
        </select>
      </div>

      {filteredTransactions.length === 0 ? (
        <EmptyState
          badge={isConfigured ? "Single Source of Truth" : "รอเชื่อมต่อฐานข้อมูล"}
          title={transactions.length === 0 ? "ยังไม่มีรายการธุรกรรม" : "ไม่พบรายการตามตัวกรอง"}
          description={
            transactions.length === 0
              ? "เริ่มฝากเงินสดในหน้า 'เงินสด' หรือกดปุ่ม 'บันทึกธุรกรรมลงทุน' เพื่อบันทึกการซื้อขายหุ้น ทองคำ หรือปันผล"
              : "ลองเปลี่ยนตัวกรองพอร์ตหรือประเภทธุรกรรม"
          }
          action={
            isConfigured && portfolios.length > 0 && transactions.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-soft"
              >
                <Plus className="h-4 w-4" />
                บันทึกธุรกรรมแรก
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-gold/15 bg-obsidian/50 text-xs text-ink-muted">
                  <th className="px-4 py-3 font-medium">วันที่</th>
                  <th className="px-4 py-3 font-medium">ประเภท</th>
                  <th className="px-4 py-3 font-medium">พอร์ต / กระเป๋า</th>
                  <th className="px-4 py-3 font-medium">สินทรัพย์</th>
                  <th className="px-4 py-3 text-right font-medium">จำนวน × ราคา</th>
                  <th className="px-4 py-3 text-right font-medium">ยอดสุทธิ</th>
                  <th className="px-4 py-3 text-right font-medium">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/10 tabular-nums">
                {filteredTransactions.map((tx) => {
                  const meta = TX_TYPE_LABELS[tx.tx_type];
                  const portfolio = portfolioMap.get(tx.portfolio_id);
                  const wallet = tx.cash_account_id ? walletMap.get(tx.cash_account_id) : null;
                  const asset = tx.asset_id ? assetMap.get(tx.asset_id) : null;
                  const canEdit = !["internal_transfer", "fx_exchange"].includes(tx.tx_type);

                  return (
                    <tr key={tx.id} className="hover:bg-slate-elevated/35">
                      <td className="px-4 py-3 text-xs text-ink-secondary">{tx.trade_date}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium text-ink-primary">
                          {portfolio?.name ?? "—"}
                        </p>
                        <p className="text-[11px] text-ink-muted">{wallet?.name ?? "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        {asset ? (
                          <Link
                            href={`/assets/${asset.id}`}
                            className="inline-flex items-center gap-2 font-semibold text-gold-soft hover:underline"
                          >
                            <AssetLogo
                              symbol={asset.symbol}
                              assetClass={asset.asset_class}
                              logoUrl={asset.logo_url}
                              size="sm"
                            />
                            <span>{asset.symbol}</span>
                          </Link>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-ink-secondary">
                        {tx.quantity ? (
                          <>
                            <span className="text-ink-primary">
                              {formatQuantity(tx.quantity)}
                            </span>
                            {tx.unit_price ? (
                              <span> × {formatCurrency(tx.unit_price, tx.currency)}</span>
                            ) : null}
                          </>
                        ) : tx.split_ratio ? (
                          <span>Ratio {tx.split_ratio}x</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-ink-primary">
                        {formatCurrency(tx.net_amount, tx.currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openAuditDrawer(tx)}
                            title="ประวัติการแก้ไข (Audit Log & Revert)"
                            aria-label="ดู Audit Log"
                            className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-gold-soft"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => openEditModal(tx)}
                              title="แก้ไขรายการ"
                              aria-label="แก้ไขรายการ"
                              className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-ink-primary"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleSoftDelete(tx)}
                            title="ลบรายการ (Soft Delete)"
                            aria-label="ลบรายการ"
                            className="rounded-lg p-1.5 text-ink-muted hover:bg-crimson-loss/15 hover:text-crimson-loss"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {formOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingTx ? "แก้ไขธุรกรรม" : "บันทึกธุรกรรมลงทุน"}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card animate-scale-in max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-gold/15 pb-3">
              <h2 className="text-lg font-semibold text-ink-primary">
                {editingTx
                  ? `แก้ไขธุรกรรม (${TX_TYPE_LABELS[editingTx.tx_type].label})`
                  : "บันทึกธุรกรรมลงทุน"}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {conflictMsg ? (
              <div className="mt-4 rounded-xl border border-gold/50 bg-gold/10 p-3 text-xs text-gold-soft">
                {conflictMsg}
              </div>
            ) : null}

            {insufficientInfo ? (
              <div className="mt-4 rounded-xl border border-crimson-loss/40 bg-crimson-loss/10 p-3.5 text-xs">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-crimson-loss" />
                  <div className="space-y-1.5">
                    <p className="font-semibold text-ink-primary">
                      ยอดเงินสดใน &ldquo;{insufficientInfo.walletName}&rdquo; ไม่พอสำหรับคำสั่งนี้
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
                        {formatCurrency(insufficientInfo.shortfall, insufficientInfo.currency)}
                      </span>
                    </p>
                    <div className="pt-1">
                      <Link
                        href={`/cash?portfolio=${portfolioId}`}
                        className="inline-flex rounded-lg bg-gold px-3 py-1.5 font-semibold text-obsidian hover:bg-gold-soft"
                      >
                        ไปเติมเงิน / โอน / แลก FX ทันที →
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {!editingTx ? (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-obsidian/70 p-1 sm:grid-cols-4">
                  {(
                    [
                      { id: "buy", label: "ซื้อ" },
                      { id: "sell", label: "ขาย" },
                      { id: "dividend", label: "ปันผล" },
                      { id: "stock_split", label: "แตกพาร์" },
                      { id: "stock_bonus", label: "หุ้นโบนัส" },
                      { id: "asset_transfer", label: "โอนสินทรัพย์" },
                      { id: "fee", label: "ค่าธรรมเนียม" },
                      { id: "tax", label: "ภาษี" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTxType(item.id);
                        setInsufficientInfo(null);
                      }}
                      className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                        txType === item.id
                          ? "bg-gold text-obsidian font-semibold"
                          : "text-ink-secondary hover:text-ink-primary"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <DatePicker
                  label="วันที่ทำรายการ"
                  value={tradeDate}
                  onChange={setTradeDate}
                  timezone={timezone}
                  required
                />

                {!editingTx ? (
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                      พอร์ต <span className="text-crimson-loss">*</span>
                    </label>
                    <select
                      required
                      value={portfolioId}
                      onChange={(e) => {
                        setPortfolioId(e.target.value);
                        const match = wallets.find(
                          (w) =>
                            !w.is_archived &&
                            w.portfolio_id === e.target.value &&
                            w.currency === currency
                        );
                        setCashAccountId(match?.id ?? "");
                      }}
                      className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary"
                    >
                      {portfolios.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>

              {!editingTx && needsAsset ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    สินทรัพย์ <span className="text-crimson-loss">*</span>
                  </label>
                  <AssetSearchCombobox
                    assets={assets}
                    value={assetId}
                    onChange={handleAssetSelect}
                    placeholder="พิมพ์ชื่อย่อหรือชื่อสินทรัพย์ เช่น WMT, AAPL..."
                    ariaLabel="เลือกสินทรัพย์สำหรับธุรกรรม"
                  />
                  {assets.length === 0 ? (
                    <p className="mt-1 text-xs text-gold-soft">
                      ยังไม่มีสินทรัพย์ —{" "}
                      <Link href="/assets" className="underline">
                        เพิ่มสินทรัพย์ก่อนที่นี่
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : null}

              {!editingTx && needsCash ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    กระเป๋าเงินสดที่จะ{activeType === "buy" || activeType === "fee" || activeType === "tax" ? "ตัดยอด" : "รับเงิน"} ({currency}){" "}
                    <span className="text-crimson-loss">*</span>
                  </label>
                  <select
                    required
                    value={cashAccountId}
                    onChange={(e) => setCashAccountId(e.target.value)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary"
                  >
                    <option value="">-- เลือกกระเป๋า {currency} --</option>
                    {portfolioWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} (คงเหลือ {formatCurrency(w.current_balance, w.currency)})
                      </option>
                    ))}
                  </select>
                  {portfolioWallets.length === 0 ? (
                    <p className="mt-1 text-xs text-crimson-loss">
                      พอร์ตนี้ยังไม่มีกระเป๋าเงินสดสกุล {currency} —{" "}
                      <Link href={`/cash?portfolio=${portfolioId}`} className="underline">
                        สร้างกระเป๋าที่หน้าเงินสด
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Dynamic fields by txType */}
              {activeType === "stock_split" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    อัตราส่วนแตกพาร์ (เช่น 10 สำหรับ 10-for-1, หรือ 0.1 สำหรับรวมพาร์ 1-for-10)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={splitRatio}
                    onChange={(e) => setSplitRatio(e.target.value)}
                    placeholder="เช่น 10"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums"
                  />
                </div>
              ) : activeType === "buy" ||
                activeType === "sell" ||
                activeType === "stock_bonus" ||
                activeType === "asset_transfer" ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-primary">
                      จำนวน (รองรับ 8 ทศนิยม)
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      placeholder="เช่น 0.0206745"
                      className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums"
                    />
                  </div>
                  {activeType !== "stock_bonus" ? (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-ink-primary">
                          ราคา/หน่วย ({currency})
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={unitPrice}
                          onChange={(e) => setUnitPrice(e.target.value)}
                          placeholder="0.00"
                          className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-ink-primary">
                          ยอดรวมก่อนค่าธรรมเนียม
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={grossAmount}
                          onChange={(e) => setGrossAmount(e.target.value)}
                          placeholder={previewGross > 0 ? previewGross.toFixed(2) : "คำนวณอัตโนมัติ"}
                          className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums"
                        />
                      </div>
                    </>
                  ) : null}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-primary">
                      ยอดก่อนหักภาษี ({currency}) <span className="text-crimson-loss">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={grossAmount}
                      onChange={(e) => setGrossAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums"
                    />
                  </div>
                  {activeType === "dividend" ? (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-primary">
                        ภาษีหัก ณ ที่จ่าย (WHT {currency})
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={withholdingTax}
                        onChange={(e) => setWithholdingTax(e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums"
                      />
                    </div>
                  ) : null}
                </div>
              )}

              {/* Gold Making Charge */}
              {isGoldOrSilver && activeType === "buy" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-gold-soft">
                    ค่ากำเหน็จ / ค่าบล็อก (Making Charge — รวมในต้นทุน แต่ไม่รวมในราคารับซื้อคืน)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={makingCharge}
                    onChange={(e) => setMakingCharge(e.target.value)}
                    className="w-full rounded-xl border border-gold/30 bg-obsidian/80 px-3 py-2 text-sm text-ink-primary tabular-nums"
                  />
                </div>
              ) : null}

              {/* Optional Dime! Fee Breakdown */}
              {activeType === "buy" || activeType === "sell" ? (
                <div className="rounded-xl border border-gold/15 bg-obsidian/50 p-3">
                  <button
                    type="button"
                    onClick={() => setShowFeeBreakdown((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-medium text-gold-soft"
                  >
                    <span>รายละเอียดค่าธรรมเนียมและภาษี (สไตล์สลิป Dime! — ไม่บังคับ)</span>
                    <span>{showFeeBreakdown ? "ซ่อน" : "แสดง"}</span>
                  </button>
                  {showFeeBreakdown ? (
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] text-ink-muted">Commission</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={commission}
                          onChange={(e) => setCommission(e.target.value)}
                          className="w-full rounded-lg border border-gold/20 bg-obsidian px-2.5 py-1.5 text-xs text-ink-primary tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ink-muted">VAT / Tax</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={vatTax}
                          onChange={(e) => setVatTax(e.target.value)}
                          className="w-full rounded-lg border border-gold/20 bg-obsidian px-2.5 py-1.5 text-xs text-ink-primary tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-ink-muted">Other Fees</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={otherFees}
                          onChange={(e) => setOtherFees(e.target.value)}
                          className="w-full rounded-lg border border-gold/20 bg-obsidian px-2.5 py-1.5 text-xs text-ink-primary tabular-nums"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {currency !== baseCurrency ? (
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-ink-primary">
                      อัตราแลกเปลี่ยน ณ วันทำรายการ (THB / 1 USD)
                    </label>
                    <button
                      type="button"
                      disabled={liveFx.isLoading}
                      onClick={async () => {
                        setFxManualOverride(false);
                        const fresh = await liveFx.refresh(true);
                        if (fresh) setFxRateToBase(fresh.toFixed(4));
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
                    value={fxRateToBase}
                    placeholder={
                      liveFx.isLoading ? "กำลังดึงเรตล่าสุด..." : usdToThb.toFixed(4)
                    }
                    onChange={(e) => {
                      setFxRateToBase(e.target.value);
                      setFxManualOverride(e.target.value.trim().length > 0);
                    }}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2 text-sm text-ink-primary tabular-nums placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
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
              ) : null}

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-primary">หมายเหตุ</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="บันทึกรายละเอียดเพิ่มเติม..."
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2 text-sm text-ink-primary"
                />
              </div>

              {/* Net Preview Bar */}
              {needsCash ? (
                <div className="flex items-center justify-between rounded-xl border border-gold/25 bg-prussian/25 px-4 py-3 text-sm tabular-nums">
                  <span className="text-ink-secondary">
                    ยอดสุทธิที่{activeType === "buy" || activeType === "fee" || activeType === "tax" ? "ตัดจาก" : "เข้า"}กระเป๋า:
                  </span>
                  <span className="text-base font-bold text-gold-soft">
                    {formatCurrency(previewNet, currency)}
                  </span>
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-gold/20 px-4 py-2 text-xs font-medium text-ink-secondary"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft disabled:opacity-50"
                >
                  {isPending ? "กำลังบันทึก..." : editingTx ? "บันทึกการแก้ไข" : "ยืนยันบันทึกรายการ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Audit Log & Revert Modal */}
      {auditTx ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ประวัติการแก้ไข Audit Log"
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card animate-scale-in max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gold/15 pb-3">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-gold" />
                <div>
                  <h2 className="text-base font-semibold text-ink-primary">
                    ประวัติการแก้ไข (Audit Log & Revert)
                  </h2>
                  <p className="text-xs text-ink-muted">
                    รุ่นปัจจุบัน v{auditTx.version} · {auditTx.trade_date}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuditTx(null)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {auditLoading ? (
                <p className="py-6 text-center text-sm text-ink-secondary">กำลังโหลดประวัติ...</p>
              ) : auditLogs.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-secondary">
                  ไม่พบประวัติ Audit Log สำหรับรายการนี้
                </p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-gold/15 px-2 py-0.5 font-semibold text-gold-soft">
                          {log.action}
                        </span>
                        <span className="text-ink-muted tabular-nums">
                          {new Date(log.changed_at).toLocaleString("th-TH")}
                        </span>
                      </div>
                      {log.old_values ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRevert(log)}
                          className="inline-flex items-center gap-1 rounded-lg border border-gold/30 bg-gold/10 px-2.5 py-1 font-medium text-gold-soft hover:bg-gold/20 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          ย้อนกลับเป็นค่าก่อนหน้า
                        </button>
                      ) : null}
                    </div>
                    {log.old_values && typeof log.old_values === "object" ? (
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <div className="rounded-lg bg-slate-surface p-2">
                          <p className="mb-1 font-medium text-ink-muted">ค่าเดิม (Old)</p>
                          <pre className="max-h-32 overflow-auto text-[10px] text-ink-secondary">
                            {JSON.stringify(
                              {
                                trade_date: (log.old_values as Record<string, unknown>).trade_date,
                                quantity: (log.old_values as Record<string, unknown>).quantity,
                                unit_price: (log.old_values as Record<string, unknown>).unit_price,
                                net_amount: (log.old_values as Record<string, unknown>).net_amount,
                                notes: (log.old_values as Record<string, unknown>).notes,
                              },
                              null,
                              2
                            )}
                          </pre>
                        </div>
                        {log.new_values && typeof log.new_values === "object" ? (
                          <div className="rounded-lg bg-slate-surface p-2">
                            <p className="mb-1 font-medium text-gold-soft">ค่าใหม่ (New)</p>
                            <pre className="max-h-32 overflow-auto text-[10px] text-ink-primary">
                              {JSON.stringify(
                                {
                                  trade_date: (log.new_values as Record<string, unknown>).trade_date,
                                  quantity: (log.new_values as Record<string, unknown>).quantity,
                                  unit_price: (log.new_values as Record<string, unknown>).unit_price,
                                  net_amount: (log.new_values as Record<string, unknown>).net_amount,
                                  notes: (log.new_values as Record<string, unknown>).notes,
                                },
                                null,
                                2
                              )}
                            </pre>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

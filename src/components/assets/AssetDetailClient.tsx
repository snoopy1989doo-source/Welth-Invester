"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarPlus, Coins, Plus } from "lucide-react";
import type { CurrencyCode } from "@/types/database";
import {
  computePreciousMetalValuation,
  formatCurrency,
  formatPercent,
  formatQuantity,
  getSignIndicator,
  type AssetRow,
  type ManualValuationRow,
  type PortfolioRow,
  type PositionSummary,
  type TransactionRow,
} from "@/lib/finance";
import {
  AssetPriceChart,
  type AssetPricePoint,
  type AssetTradeMarker,
} from "@/components/charts/AssetPriceChart";
import { DatePicker, getTodayIsoInTimezone } from "@/components/ui/DatePicker";
import { useToast } from "@/components/ui/ToastProvider";
import { recordManualValuationAction } from "@/app/(app)/portfolios/actions";

interface AssetDetailClientProps {
  asset: AssetRow;
  position: PositionSummary;
  transactions: TransactionRow[];
  manualValuations: ManualValuationRow[];
  portfolios: PortfolioRow[];
  priceHistory?: AssetPricePoint[];
  baseCurrency: CurrencyCode;
  usdToThb: number;
  timezone: string;
}

export function AssetDetailClient({
  asset,
  position,
  transactions,
  manualValuations,
  portfolios,
  priceHistory = [],
  baseCurrency,
  usdToThb,
  timezone,
}: AssetDetailClientProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [valPortfolioId, setValPortfolioId] = useState(portfolios[0]?.id ?? "");
  const [valDate, setValDate] = useState(() => getTodayIsoInTimezone(timezone));
  const [valAmount, setValAmount] = useState("");
  const [valNotes, setValNotes] = useState("");
  const [fetchedHistory, setFetchedHistory] = useState<AssetPricePoint[]>(priceHistory);
  const [isHistoryLoading, setIsHistoryLoading] = useState(
    asset.asset_class !== "manual_asset" && priceHistory.length === 0
  );

  useEffect(() => {
    setFetchedHistory(priceHistory);
    if (priceHistory.length > 0) {
      setIsHistoryLoading(false);
    }
  }, [priceHistory]);

  useEffect(() => {
    if (asset.asset_class === "manual_asset" || priceHistory.length > 0) return;
    let cancelled = false;
    setIsHistoryLoading(true);
    const querySymbol =
      asset.asset_class === "gold_bar"
        ? "GC=F"
        : asset.asset_class === "silver"
          ? "SI=F"
          : asset.symbol;

    fetch(`/api/market/history?symbol=${encodeURIComponent(querySymbol)}&timeframe=6M`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { bars?: { date: string; close: number }[] } | null) => {
        if (cancelled) return;
        if (json?.bars?.length) {
          setFetchedHistory(
            json.bars
              .filter((b) => Number.isFinite(b.close) && b.close > 0)
              .map((b) => ({ date: b.date, close: b.close }))
          );
        }
      })
      .catch(() => {
        // Ignore network/offline fallback errors; chart shows clean empty state.
      })
      .finally(() => {
        if (!cancelled) setIsHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [asset.asset_class, asset.symbol, priceHistory.length]);

  const tradeMarkers = useMemo<AssetTradeMarker[]>(() => {
    const allowedTypes = new Set<AssetTradeMarker["type"]>([
      "buy",
      "sell",
      "dividend",
      "stock_split",
      "stock_bonus",
    ]);
    return transactions
      .filter((tx) => allowedTypes.has(tx.tx_type as AssetTradeMarker["type"]))
      .map((tx) => ({
        date: tx.trade_date,
        type: tx.tx_type as AssetTradeMarker["type"],
        price: tx.unit_price ? Number(tx.unit_price) : undefined,
        label:
          tx.tx_type === "buy"
            ? "BUY"
            : tx.tx_type === "sell"
              ? "SELL"
              : tx.tx_type === "dividend"
                ? "DIV"
                : tx.tx_type === "stock_split"
                  ? "SPLIT"
                  : "BONUS",
      }));
  }, [transactions]);

  const isPrecious =
    asset.asset_class === "gold_bar" ||
    asset.asset_class === "gold_ornament" ||
    asset.asset_class === "silver";

  const preciousBreakdown = isPrecious
    ? computePreciousMetalValuation({
        quantity: position.quantity,
        totalCostIncludingMakingCharge: position.totalCostNative,
        makingChargeTotal: position.makingChargeTotal,
        buybackPricePerUnit: position.marketPriceNative,
      })
    : null;

  const sign = getSignIndicator(position.unrealizedPlBase);

  function handleRecordValuation(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(valAmount);
    if (!valPortfolioId || !Number.isFinite(numeric) || numeric < 0) {
      showToast({ variant: "error", title: "กรุณาเลือกพอร์ตและระบุมูลค่าที่ถูกต้อง" });
      return;
    }

    startTransition(async () => {
      const res = await recordManualValuationAction({
        portfolio_id: valPortfolioId,
        asset_id: asset.id,
        valuation_date: valDate,
        valuation_amount: numeric,
        currency: asset.currency,
        fx_rate_to_base: asset.currency === baseCurrency ? 1 : usdToThb,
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
            href="/assets"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-gold-soft"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับไปหน้าสินทรัพย์ทั้งหมด
          </Link>
          <div className="mt-2 flex items-center gap-3">
            {asset.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={asset.logo_url}
                alt={asset.symbol}
                className="h-11 w-11 rounded-xl border border-gold/25 bg-obsidian object-contain p-1"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-sm font-bold text-gold-soft">
                {asset.symbol.slice(0, 4)}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
                  {asset.symbol}
                </h1>
                {asset.exchange ? (
                  <span className="rounded-md bg-slate-elevated px-2 py-0.5 text-xs text-ink-muted">
                    {asset.exchange}
                  </span>
                ) : null}
                <span className="rounded-full border border-gold/25 bg-gold/10 px-2.5 py-0.5 text-xs text-gold-soft">
                  {asset.currency} · {position.priceSource}
                </span>
              </div>
              <p className="text-sm text-ink-secondary">{asset.name}</p>
            </div>
          </div>
        </div>

        <Link
          href={`/transactions?asset=${asset.id}`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2.5 text-xs font-semibold text-obsidian hover:bg-gold-soft"
        >
          <Plus className="h-4 w-4" />
          บันทึกซื้อ / ขาย / ปันผล
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">จำนวนที่ถือครอง</p>
          <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
            {formatQuantity(position.quantity)}
            {asset.weight_unit ? (
              <span className="ml-1 text-sm font-normal text-ink-secondary">
                {asset.weight_unit}
              </span>
            ) : null}
          </p>
          <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
            ต้นทุนเฉลี่ย (WAC): {formatCurrency(position.avgCostNative, asset.currency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">ราคาปัจจุบัน / มูลค่าตลาด</p>
          <p className="mt-1.5 text-2xl font-semibold text-ink-primary tabular-nums">
            {formatCurrency(position.marketValueBase, baseCurrency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
            ราคาตลาด {formatCurrency(position.marketPriceNative, asset.currency)}
            {position.priceAsOf ? ` (${position.priceAsOf.slice(0, 10)})` : ""}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">กำไร/ขาดทุนยังไม่เกิด (Unrealized)</p>
          <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${sign.textClass}`}>
            {sign.symbol ? `${sign.symbol} ` : ""}
            {formatCurrency(Math.abs(position.unrealizedPlBase), baseCurrency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
            ราคา {formatCurrency(position.pricePlBase, baseCurrency, { signed: true })} · FX{" "}
            {formatCurrency(position.fxPlBase, baseCurrency, { signed: true })} (
            {formatPercent(position.unrealizedPlPercent)})
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-ink-muted">Realized P/L & ปันผลสุทธิ</p>
          <p
            className={`mt-1.5 text-lg font-semibold tabular-nums ${getSignIndicator(position.realizedPlBase).textClass}`}
          >
            Realized: {formatCurrency(position.realizedPlBase, baseCurrency, { signed: true })}
          </p>
          <p className="mt-1 text-xs text-emerald-profit tabular-nums">
            ปันผลสุทธิ: {formatCurrency(position.netDividendsBase, baseCurrency)}
          </p>
        </div>
      </div>

      {/* Asset Price Chart + Buy/Sell/Dividend Markers + TradingView Tab */}
      {asset.asset_class !== "manual_asset" ? (
        isHistoryLoading && fetchedHistory.length === 0 ? (
          <section className="surface-card space-y-3 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink-primary">
                กราฟราคา {asset.symbol}
              </h3>
              <span className="text-xs text-gold-soft">กำลังโหลดประวัติราคาย้อนหลัง...</span>
            </div>
            <div className="h-[340px] w-full animate-pulse rounded-xl border border-gold/15 bg-obsidian/60" />
          </section>
        ) : (
          <AssetPriceChart
            symbol={asset.symbol}
            assetName={asset.name}
            exchange={asset.exchange}
            currency={asset.currency}
            history={fetchedHistory}
            markers={tradeMarkers}
            averageCost={position.avgCostNative > 0 ? position.avgCostNative : null}
            allowTradingViewWidget={
              asset.asset_class === "us_stock" || asset.asset_class === "us_etf"
            }
          />
        )
      ) : null}

      {/* Gold / Silver Buyback vs Making Charge Callout */}
      {preciousBreakdown ? (
        <section className="surface-card rounded-2xl border-gold/30 p-5">
          <div className="flex items-center gap-2 text-gold-soft">
            <Coins className="h-5 w-5" />
            <h2 className="text-base font-semibold">
              สรุปต้นทุนค่ากำเหน็จ vs มูลค่ารับซื้อคืนจริง (Buyback Valuation)
            </h2>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 text-sm tabular-nums">
            <div className="rounded-xl bg-obsidian/60 p-3">
              <p className="text-xs text-ink-muted">ต้นทุนรวม (รวมค่ากำเหน็จ)</p>
              <p className="mt-1 font-semibold text-ink-primary">
                {formatCurrency(preciousBreakdown.totalCostNative, asset.currency)}
              </p>
              <p className="text-[11px] text-ink-secondary">
                เป็นค่ากำเหน็จสะสม{" "}
                {formatCurrency(preciousBreakdown.makingChargeTotal, asset.currency)}
              </p>
            </div>
            <div className="rounded-xl bg-obsidian/60 p-3">
              <p className="text-xs text-ink-muted">มูลค่ารับซื้อคืนปัจจุบัน (ไม่รวมค่ากำเหน็จ)</p>
              <p className="mt-1 font-semibold text-gold-soft">
                {formatCurrency(preciousBreakdown.marketValueNative, asset.currency)}
              </p>
              <p className="text-[11px] text-ink-secondary">
                ราคารับซื้อคืน {formatCurrency(preciousBreakdown.buybackPricePerUnit, asset.currency)} / หน่วย
              </p>
            </div>
            <div className="rounded-xl bg-obsidian/60 p-3">
              <p className="text-xs text-ink-muted">ส่วนต่างสุทธิ (รับซื้อคืน - ต้นทุนรวม)</p>
              <p
                className={`mt-1 font-semibold ${getSignIndicator(preciousBreakdown.unrealizedPlNative).textClass}`}
              >
                {formatCurrency(preciousBreakdown.unrealizedPlNative, asset.currency, {
                  signed: true,
                })}
              </p>
              <p className="text-[11px] text-ink-secondary">
                {formatPercent(preciousBreakdown.unrealizedPlPercent)}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* Manual Valuation Panel for Manual Assets or Precious Metals override */}
      {asset.asset_class === "manual_asset" || isPrecious ? (
        <section className="surface-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <CalendarPlus className="h-5 w-5 text-gold" />
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                บันทึกมูลค่าประเมินเอง (Manual Valuation History)
              </h2>
              <p className="text-xs text-ink-secondary">
                เก็บทุกจุดประเมินย้อนหลังตามวันที่จริง ไม่คิดดอกเบี้ยอัตโนมัติ
              </p>
            </div>
          </div>

          {portfolios.length > 0 ? (
            <form
              onSubmit={handleRecordValuation}
              className="mt-4 grid gap-3 rounded-xl border border-gold/15 bg-obsidian/60 p-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-primary">พอร์ต</label>
                <select
                  value={valPortfolioId}
                  onChange={(e) => setValPortfolioId(e.target.value)}
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary"
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <DatePicker
                label="วันที่ประเมิน"
                value={valDate}
                onChange={setValDate}
                timezone={timezone}
                required
              />
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                  มูลค่ารวม ({asset.currency})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={valAmount}
                  onChange={(e) => setValAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-primary">หมายเหตุ</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={valNotes}
                    onChange={(e) => setValNotes(e.target.value)}
                    placeholder="เช่น ปรับยอดไตรมาส"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary"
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
          ) : null}

          {manualValuations.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-gold/15 text-xs text-ink-muted">
                    <th className="pb-2 font-medium">วันที่ประเมิน</th>
                    <th className="pb-2 text-right font-medium">มูลค่า</th>
                    <th className="pb-2 pl-4 font-medium">หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gold/10">
                  {manualValuations.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2 text-ink-primary">{v.valuation_date}</td>
                      <td className="py-2 text-right font-medium text-ink-primary">
                        {formatCurrency(v.valuation_amount, v.currency)}
                      </td>
                      <td className="py-2 pl-4 text-xs text-ink-secondary">{v.notes ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Asset Transactions */}
      <section className="surface-card rounded-2xl p-5">
        <h2 className="text-base font-semibold text-ink-primary">
          ประวัติธุรกรรมของ {asset.symbol} ({transactions.length})
        </h2>
        {transactions.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">ยังไม่มีธุรกรรมสำหรับสินทรัพย์นี้</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[660px] text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-gold/15 text-xs text-ink-muted">
                  <th className="pb-2 font-medium">วันที่</th>
                  <th className="pb-2 font-medium">ประเภท</th>
                  <th className="pb-2 text-right font-medium">จำนวน</th>
                  <th className="pb-2 text-right font-medium">ราคา/หน่วย</th>
                  <th className="pb-2 text-right font-medium">ค่าธรรมเนียม/ภาษี</th>
                  <th className="pb-2 text-right font-medium">ยอดสุทธิ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/10">
                {transactions.map((tx) => {
                  const totalFees =
                    Number(tx.commission) +
                    Number(tx.vat_tax) +
                    Number(tx.other_fees) +
                    Number(tx.withholding_tax) +
                    Number(tx.making_charge);
                  return (
                    <tr key={tx.id}>
                      <td className="py-2.5 text-ink-secondary">{tx.trade_date}</td>
                      <td className="py-2.5 font-medium uppercase text-ink-primary">
                        {tx.tx_type}
                      </td>
                      <td className="py-2.5 text-right text-ink-primary">
                        {tx.quantity ? formatQuantity(tx.quantity) : "—"}
                      </td>
                      <td className="py-2.5 text-right text-ink-secondary">
                        {tx.unit_price ? formatCurrency(tx.unit_price, tx.currency) : "—"}
                      </td>
                      <td className="py-2.5 text-right text-ink-secondary">
                        {totalFees > 0 ? formatCurrency(totalFees, tx.currency) : "—"}
                      </td>
                      <td className="py-2.5 text-right font-medium text-ink-primary">
                        {formatCurrency(tx.net_amount, tx.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

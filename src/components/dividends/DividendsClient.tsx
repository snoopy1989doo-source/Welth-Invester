"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Coins, Sparkles, Plus, AlertTriangle } from "lucide-react";
import {
  convertCurrency,
  formatCurrency,
  toNum,
  type AssetRow,
  type PortfolioRow,
  type TransactionRow,
} from "@/lib/finance";
import { EmptyState } from "@/components/ui/StateViews";
import type { CurrencyCode } from "@/types/database";

interface DividendsClientProps {
  baseCurrency: CurrencyCode;
  usdToThb: number;
  dividends: TransactionRow[];
  assets: AssetRow[];
  portfolios: PortfolioRow[];
  currentHoldingsValueBase: number;
}

const THAI_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

export function DividendsClient({
  baseCurrency,
  usdToThb,
  dividends,
  assets,
  portfolios,
  currentHoldingsValueBase,
}: DividendsClientProps) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [assumedYieldPct, setAssumedYieldPct] = useState<number>(2.5);
  const [assumedWhtPct, setAssumedWhtPct] = useState<number>(15);

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const portfolioById = useMemo(() => new Map(portfolios.map((p) => [p.id, p])), [portfolios]);

  const toBase = (tx: TransactionRow, amount: number): number => {
    if (tx.currency === baseCurrency) return amount;
    const txFx = toNum(tx.fx_rate_to_base, 0);
    if (txFx > 0) return amount * txFx;
    return convertCurrency(amount, tx.currency, baseCurrency, usdToThb);
  };

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    for (const tx of dividends) {
      const y = Number(tx.trade_date.slice(0, 4));
      if (Number.isFinite(y) && y > 1990) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [dividends, currentYear]);

  // Actual KPIs (strictly actual received dividends)
  const actualStats = useMemo(() => {
    let allGrossBase = 0;
    let allWhtBase = 0;
    let allNetBase = 0;
    let ytdGrossBase = 0;
    let ytdWhtBase = 0;
    let ytdNetBase = 0;
    const monthsSet = new Set<string>();
    const yearsSet = new Set<string>();

    const yearPrefix = `${selectedYear}-`;
    const monthlyTotals = Array.from({ length: 12 }, () => ({
      gross: 0,
      wht: 0,
      net: 0,
      count: 0,
    }));

    for (const tx of dividends) {
      const gross = toNum(tx.gross_amount, toNum(tx.net_amount, 0));
      const wht = toNum(tx.withholding_tax, 0);
      const net = toNum(tx.net_amount, Math.max(0, gross - wht));

      const grossBase = toBase(tx, gross);
      const whtBase = toBase(tx, wht);
      const netBase = toBase(tx, net);

      allGrossBase += grossBase;
      allWhtBase += whtBase;
      allNetBase += netBase;
      monthsSet.add(tx.trade_date.slice(0, 7));
      yearsSet.add(tx.trade_date.slice(0, 4));

      if (tx.trade_date.startsWith(yearPrefix)) {
        ytdGrossBase += grossBase;
        ytdWhtBase += whtBase;
        ytdNetBase += netBase;
        const mIdx = Math.max(0, Math.min(11, Number(tx.trade_date.slice(5, 7)) - 1));
        monthlyTotals[mIdx].gross += grossBase;
        monthlyTotals[mIdx].wht += whtBase;
        monthlyTotals[mIdx].net += netBase;
        monthlyTotals[mIdx].count += 1;
      }
    }

    const monthsDivisor = selectedYear === currentYear ? new Date().getMonth() + 1 : 12;
    const monthlyAvgBase = ytdNetBase / Math.max(1, monthsDivisor);
    const annualAvgBase = yearsSet.size > 0 ? allNetBase / yearsSet.size : 0;

    return {
      allGrossBase,
      allWhtBase,
      allNetBase,
      ytdGrossBase,
      ytdWhtBase,
      ytdNetBase,
      monthlyAvgBase,
      annualAvgBase,
      monthlyTotals,
    };
  }, [dividends, selectedYear, currentYear, baseCurrency, usdToThb]);

  // Projected next-12-month dividends (clearly separated from actuals!)
  const projectedGrossAnnual = (currentHoldingsValueBase * assumedYieldPct) / 100;
  const projectedWhtAnnual = (projectedGrossAnnual * assumedWhtPct) / 100;
  const projectedNetAnnual = Math.max(0, projectedGrossAnnual - projectedWhtAnnual);
  const projectedNetMonthly = projectedNetAnnual / 12;

  const filteredDividends = useMemo(
    () =>
      dividends
        .filter((tx) => tx.trade_date.startsWith(`${selectedYear}-`))
        .sort((a, b) => b.trade_date.localeCompare(a.trade_date)),
    [dividends, selectedYear]
  );

  const maxMonthNet = useMemo(
    () => Math.max(...actualStats.monthlyTotals.map((m) => m.net), 1),
    [actualStats.monthlyTotals]
  );

  if (dividends.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-ink-primary">
            ศูนย์ปันผล (Dividends Center)
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            ติดตามยอดปันผลรับจริง แยกภาษีหัก ณ ที่จ่าย และปฏิทินรายเดือน
          </p>
        </div>

        <EmptyState
          badge="ยังไม่มีรายการปันผลจริง"
          title="ยังไม่มีประวัติการรับปันผลในบัญชีนี้"
          description="เมื่อคุณบันทึกรายการปันผล (Dividend) ในหน้าธุรกรรม ระบบจะแยกยอดก่อนภาษี ภาษีหัก ณ ที่จ่าย และยอดรับสุทธิให้โดยอัตโนมัติ โดยไม่บวกซ้ำกับกำไรจากราคา"
          action={
            <Link
              href="/transactions"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-4 py-2 text-sm font-semibold text-obsidian transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              บันทึกรายการปันผลแรก
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-ink-primary">
            ศูนย์ปันผล (Dividends Center)
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            แยกยอดรับจริงก่อนภาษี ภาษีหัก ณ ที่จ่าย และยอดรับสุทธิ ออกจากประมาณการอย่างชัดเจน
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="เลือกปีปันผล"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-xl border border-gold/25 bg-slate-surface px-3 py-2 text-xs font-semibold text-ink-primary focus:border-gold focus:outline-none"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                ปี {y}
              </option>
            ))}
          </select>
          <Link
            href="/transactions"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-3.5 py-2 text-xs font-semibold text-obsidian transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            บันทึกปันผล
          </Link>
        </div>
      </div>

      {/* Actual Dividends KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-gold-soft">
            ปันผลรับสุทธิปี {selectedYear} (Actual Net)
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-profit tabular-nums">
            +▲ {formatCurrency(actualStats.ytdNetBase, baseCurrency)}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-secondary tabular-nums">
            ก่อนภาษี {formatCurrency(actualStats.ytdGrossBase, baseCurrency)} • ภาษี{" "}
            {formatCurrency(actualStats.ytdWhtBase, baseCurrency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-ink-secondary">เฉลี่ยต่อเดือน (ปี {selectedYear})</p>
          <p className="mt-2 text-2xl font-bold text-ink-primary tabular-nums">
            {formatCurrency(actualStats.monthlyAvgBase, baseCurrency)}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-muted">คำนวณจากยอดรับสุทธิจริง</p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-ink-secondary">เฉลี่ยต่อปี (All-Time Avg)</p>
          <p className="mt-2 text-2xl font-bold text-ink-primary tabular-nums">
            {formatCurrency(actualStats.annualAvgBase, baseCurrency)}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-muted tabular-nums">
            สะสมสุทธิทั้งหมด {formatCurrency(actualStats.allNetBase, baseCurrency)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-ink-secondary">ภาษีหัก ณ ที่จ่ายสะสม (WHT)</p>
          <p className="mt-2 text-2xl font-bold text-crimson-loss tabular-nums">
            -▼ {formatCurrency(actualStats.allWhtBase, baseCurrency)}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-muted tabular-nums">
            ปี {selectedYear}: {formatCurrency(actualStats.ytdWhtBase, baseCurrency)}
          </p>
        </div>
      </div>

      {/* 12-Month Dividend Calendar */}
      <section className="surface-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gold" />
            <div>
              <h3 className="text-base font-semibold text-ink-primary">
                ปฏิทินปันผลรายเดือน ปี {selectedYear} (รับจริง)
              </h3>
              <p className="text-xs text-ink-secondary">แสดงยอดรับสุทธิหลังหักภาษีแต่ละเดือน</p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-profit/30 bg-emerald-profit/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-profit">
            Actual Received
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {actualStats.monthlyTotals.map((m, idx) => {
            const barPct = m.net > 0 ? Math.max((m.net / maxMonthNet) * 100, 10) : 0;
            return (
              <div
                key={THAI_MONTHS[idx]}
                className={`rounded-xl border p-3 transition-colors ${
                  m.net > 0
                    ? "border-emerald-profit/30 bg-obsidian/80"
                    : "border-gold/10 bg-obsidian/40"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink-primary">{THAI_MONTHS[idx]}</span>
                  <span className="text-[10px] text-ink-muted">{m.count} ครั้ง</span>
                </div>
                <p
                  className={`mt-2 text-sm font-semibold tabular-nums ${
                    m.net > 0 ? "text-emerald-profit" : "text-ink-muted"
                  }`}
                >
                  {formatCurrency(m.net, baseCurrency)}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-elevated">
                  <div
                    className="h-full rounded-full bg-emerald-profit"
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Received Dividends Ledger Table */}
      <section className="surface-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center gap-2">
          <Coins className="h-4 w-4 text-gold" />
          <div>
            <h3 className="text-base font-semibold text-ink-primary">
              รายการรับปันผลจริง ปี {selectedYear} ({filteredDividends.length} รายการ)
            </h3>
            <p className="text-xs text-ink-secondary">
              แยกยอดก่อนภาษี (Gross), ภาษีหัก ณ ที่จ่าย (WHT) และยอดรับสุทธิ (Net)
            </p>
          </div>
        </div>

        {filteredDividends.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gold/15 bg-obsidian/40 py-8 text-center text-xs text-ink-secondary">
            ไม่มีรายการปันผลในปี {selectedYear}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-gold/10 text-ink-muted">
                  <th className="pb-2.5 font-medium">วันที่รับ</th>
                  <th className="pb-2.5 font-medium">สินทรัพย์ / พอร์ต</th>
                  <th className="pb-2.5 text-right font-medium">ยอดก่อนภาษี (Gross)</th>
                  <th className="pb-2.5 text-right font-medium">ภาษีหัก ณ ที่จ่าย</th>
                  <th className="pb-2.5 text-right font-medium">ยอดรับสุทธิ (Net)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/10 tabular-nums">
                {filteredDividends.map((tx) => {
                  const asset = tx.asset_id ? assetById.get(tx.asset_id) : null;
                  const portfolio = portfolioById.get(tx.portfolio_id);
                  const gross = toNum(tx.gross_amount, toNum(tx.net_amount, 0));
                  const wht = toNum(tx.withholding_tax, 0);
                  const net = toNum(tx.net_amount, Math.max(0, gross - wht));
                  return (
                    <tr key={tx.id} className="hover:bg-obsidian/40">
                      <td className="py-2.5 text-ink-secondary">{tx.trade_date}</td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2">
                          {asset ? (
                            <Link
                              href={`/assets/${asset.id}`}
                              className="font-semibold text-gold-soft hover:underline"
                            >
                              {asset.symbol}
                            </Link>
                          ) : (
                            <span className="font-semibold text-ink-primary">ปันผลทั่วไป</span>
                          )}
                          {portfolio ? (
                            <span className="text-[11px] text-ink-muted">({portfolio.name})</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 text-right text-ink-primary">
                        {formatCurrency(gross, tx.currency)}
                      </td>
                      <td className="py-2.5 text-right text-crimson-loss">
                        {wht > 0 ? `- ${formatCurrency(wht, tx.currency)}` : "0.00"}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-emerald-profit">
                        +▲ {formatCurrency(net, tx.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Clearly Separated Projected Dividends Section */}
      <section className="surface-card space-y-4 rounded-2xl border-gold/25 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-gold/10 text-gold">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-ink-primary">
                  ประมาณการปันผล 12 เดือนข้างหน้า (Projected Dividends)
                </h3>
                <span className="rounded-full border border-gold/35 bg-gold/15 px-2.5 py-0.5 text-[11px] font-semibold text-gold-soft">
                  Projection — แยกจากยอดรับจริง
                </span>
              </div>
              <p className="mt-0.5 text-xs text-ink-secondary">
                คำนวณจากมูลค่าสินทรัพย์ลงทุนปัจจุบัน ({formatCurrency(currentHoldingsValueBase, baseCurrency)}) คูณสมมติฐาน Yield
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 rounded-xl border border-gold/15 bg-obsidian/70 p-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="div-yield"
              className="flex items-center justify-between text-xs text-ink-secondary"
            >
              <span>สมมติฐาน Dividend Yield เฉลี่ย/ปี</span>
              <span className="font-semibold text-gold-soft tabular-nums">{assumedYieldPct}%</span>
            </label>
            <input
              id="div-yield"
              type="range"
              min={0}
              max={10}
              step={0.25}
              value={assumedYieldPct}
              onChange={(e) => setAssumedYieldPct(Number(e.target.value))}
              className="w-full accent-gold"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="div-wht"
              className="flex items-center justify-between text-xs text-ink-secondary"
            >
              <span>สมมติฐานภาษีหัก ณ ที่จ่าย (WHT)</span>
              <span className="font-semibold text-gold-soft tabular-nums">{assumedWhtPct}%</span>
            </label>
            <input
              id="div-wht"
              type="range"
              min={0}
              max={30}
              step={5}
              value={assumedWhtPct}
              onChange={(e) => setAssumedWhtPct(Number(e.target.value))}
              className="w-full accent-gold"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 tabular-nums">
          <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5">
            <p className="text-[11px] text-ink-secondary">คาดการณ์ปันผลก่อนภาษี/ปี</p>
            <p className="mt-1 text-base font-semibold text-ink-primary">
              {formatCurrency(projectedGrossAnnual, baseCurrency)}
            </p>
          </div>
          <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5">
            <p className="text-[11px] text-ink-secondary">คาดการณ์ปันผลสุทธิ/ปี</p>
            <p className="mt-1 text-base font-semibold text-gold-soft">
              {formatCurrency(projectedNetAnnual, baseCurrency)}
            </p>
          </div>
          <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5">
            <p className="text-[11px] text-ink-secondary">คาดการณ์เฉลี่ยต่อเดือน</p>
            <p className="mt-1 text-base font-semibold text-gold-soft">
              {formatCurrency(projectedNetMonthly, baseCurrency)}
            </p>
          </div>
        </div>

        <p className="flex items-start gap-2 text-[11px] text-ink-muted">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
          <span>
            ยอดประมาณการข้างต้นไม่ได้ถูกนำไปรวมกับยอดปันผลรับจริงหรือผลตอบแทนรวมของพอร์ต
          </span>
        </p>
      </section>
    </div>
  );
}

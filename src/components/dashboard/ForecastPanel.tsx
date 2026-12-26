"use client";

import React, { useMemo, useState } from "react";
import { Sparkles, AlertTriangle } from "lucide-react";
import type { CurrencyCode } from "@/types/database";

interface ForecastPanelProps {
  currentTotalValue: number;
  baseCurrency: CurrencyCode;
  defaultMonthlyContribution?: number;
}

interface ProjectionRow {
  year: number;
  calendarYear: number;
  principal: number;
  projectedValue: number;
  projectedGain: number;
}

function formatMoney(value: number, currency: CurrencyCode): string {
  const formatted = new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
  return currency === "USD" ? `$${formatted}` : `฿${formatted}`;
}

export function ForecastPanel({
  currentTotalValue,
  baseCurrency,
  defaultMonthlyContribution = 10000,
}: ForecastPanelProps) {
  const [annualReturnPct, setAnnualReturnPct] = useState<number>(8);
  const [monthlyContribution, setMonthlyContribution] = useState<number>(
    defaultMonthlyContribution
  );
  const [horizonYears, setHorizonYears] = useState<number>(10);

  const projections = useMemo<ProjectionRow[]>(() => {
    const startYear = new Date().getFullYear();
    const monthlyRate = annualReturnPct / 100 / 12;
    const rows: ProjectionRow[] = [];

    let value = Math.max(currentTotalValue, 0);
    let principal = Math.max(currentTotalValue, 0);

    for (let y = 1; y <= horizonYears; y += 1) {
      for (let m = 0; m < 12; m += 1) {
        value = value * (1 + monthlyRate) + Math.max(monthlyContribution, 0);
        principal += Math.max(monthlyContribution, 0);
      }
      rows.push({
        year: y,
        calendarYear: startYear + y,
        principal,
        projectedValue: value,
        projectedGain: value - principal,
      });
    }
    return rows;
  }, [currentTotalValue, annualReturnPct, monthlyContribution, horizonYears]);

  const maxProjected = useMemo(() => {
    const last = projections[projections.length - 1];
    return last && last.projectedValue > 0 ? last.projectedValue : 1;
  }, [projections]);

  const finalRow = projections[projections.length - 1];

  return (
    <section className="surface-card space-y-5 rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-gold/10 text-gold">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-ink-primary">
                ประมาณการเติบโตในอนาคต (Wealth Forecast)
              </h3>
              <span className="rounded-full border border-gold/35 bg-gold/15 px-2.5 py-0.5 text-[11px] font-semibold text-gold-soft">
                Projection — แยกจากประวัติจริง
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              จำลองมูลค่าพอร์ตทบต้นจากสมมติฐานที่ปรับเองได้ ไม่ถือเป็นการรับประกันผลตอบแทน
            </p>
          </div>
        </div>
      </div>

      {/* Assumptions Controls */}
      <div className="grid gap-3 rounded-xl border border-gold/15 bg-obsidian/70 p-4 sm:grid-cols-3">
        <div className="space-y-1">
          <label
            htmlFor="forecast-cagr"
            className="flex items-center justify-between text-xs font-medium text-ink-secondary"
          >
            <span>สมมติฐานผลตอบแทน/ปี</span>
            <span className="font-semibold text-gold-soft tabular-nums">{annualReturnPct}%</span>
          </label>
          <input
            id="forecast-cagr"
            type="range"
            min={0}
            max={20}
            step={0.5}
            value={annualReturnPct}
            onChange={(e) => setAnnualReturnPct(Number(e.target.value))}
            className="w-full accent-gold"
          />
          <div className="flex justify-between text-[10px] text-ink-muted">
            <span>0%</span>
            <span>8% (อ้างอิงระยะยาว)</span>
            <span>20%</span>
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="forecast-monthly"
            className="block text-xs font-medium text-ink-secondary"
          >
            เงินเติมรายเดือน ({baseCurrency})
          </label>
          <input
            id="forecast-monthly"
            type="number"
            min={0}
            step={1000}
            value={monthlyContribution}
            onChange={(e) => setMonthlyContribution(Math.max(0, Number(e.target.value) || 0))}
            className="w-full rounded-xl border border-gold/20 bg-slate-surface px-3 py-2 text-sm text-ink-primary tabular-nums focus:border-gold focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="forecast-years"
            className="block text-xs font-medium text-ink-secondary"
          >
            ระยะเวลาจำลอง
          </label>
          <select
            id="forecast-years"
            value={horizonYears}
            onChange={(e) => setHorizonYears(Number(e.target.value))}
            className="w-full rounded-xl border border-gold/20 bg-slate-surface px-3 py-2 text-sm text-ink-primary focus:border-gold focus:outline-none"
          >
            <option value={3}>3 ปี</option>
            <option value={5}>5 ปี</option>
            <option value={10}>10 ปี</option>
            <option value={15}>15 ปี</option>
            <option value={20}>20 ปี</option>
          </select>
        </div>
      </div>

      {/* Visual stacked bar timeline */}
      {finalRow ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5">
              <p className="text-[11px] text-ink-secondary">มูลค่าคาดการณ์ในปี {finalRow.calendarYear}</p>
              <p className="mt-1 text-lg font-semibold text-gold-soft tabular-nums">
                {formatMoney(finalRow.projectedValue, baseCurrency)}
              </p>
            </div>
            <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5">
              <p className="text-[11px] text-ink-secondary">เงินต้นตั้งต้น + เติมสะสม</p>
              <p className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                {formatMoney(finalRow.principal, baseCurrency)}
              </p>
            </div>
            <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-3.5">
              <p className="text-[11px] text-ink-secondary">ผลตอบแทนทบต้นตามสมมติฐาน</p>
              <p className="mt-1 text-lg font-semibold text-emerald-profit tabular-nums">
                +▲ {formatMoney(finalRow.projectedGain, baseCurrency)}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {projections.map((row) => {
              const totalPct = Math.max((row.projectedValue / maxProjected) * 100, 2);
              const principalPct =
                row.projectedValue > 0 ? (row.principal / row.projectedValue) * 100 : 100;
              return (
                <div key={row.year} className="flex items-center gap-3 text-xs">
                  <span className="w-12 shrink-0 font-medium text-ink-secondary tabular-nums">
                    ปี {row.calendarYear}
                  </span>
                  <div className="flex-1 overflow-hidden rounded-full bg-obsidian/80 p-0.5">
                    <div
                      className="flex h-3.5 overflow-hidden rounded-full transition-all"
                      style={{ width: `${totalPct}%` }}
                    >
                      <div
                        className="h-full bg-prussian"
                        style={{ width: `${principalPct}%` }}
                        title={`เงินต้นสะสม: ${formatMoney(row.principal, baseCurrency)}`}
                      />
                      <div
                        className="h-full flex-1 bg-gradient-to-r from-gold/80 to-emerald-profit/80"
                        title={`ผลตอบแทนทบต้น: ${formatMoney(row.projectedGain, baseCurrency)}`}
                      />
                    </div>
                  </div>
                  <span className="w-24 shrink-0 text-right font-medium text-ink-primary tabular-nums sm:w-28">
                    {formatMoney(row.projectedValue, baseCurrency)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-gold/15 bg-obsidian/50 px-3.5 py-2.5 text-[11px] text-ink-muted">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
            <span>
              หมายเหตุ: กราฟและตัวเลขข้างต้นเป็น<strong>การจำลองสมมติฐาน (Projection)</strong> โดยใช้ฐานมูลค่าปัจจุบัน{" "}
              {formatMoney(currentTotalValue, baseCurrency)} เติมเงินเดือนละ{" "}
              {formatMoney(monthlyContribution, baseCurrency)} ที่ผลตอบแทนทบต้น {annualReturnPct}% ต่อปี
              แยกออกจากประวัติผลการดำเนินงานจริง
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}

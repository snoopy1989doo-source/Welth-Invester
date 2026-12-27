"use client";

import React, { useMemo, useState } from "react";
import type { CurrencyCode } from "@/types/database";

export interface MonthlyMetricPoint {
  monthKey: string; // e.g. "2026-01"
  label: string; // e.g. "ม.ค. 69"
  netInvested: number; // Net external capital added in this month
  profitLoss: number; // Realized + Dividend + Valuation delta in this month
  dividends?: number;
}

interface MonthlyBarChartProps {
  data: MonthlyMetricPoint[];
  currency?: CurrencyCode;
  defaultMode?: "investment_vs_profit" | "monthly_pl";
}

function formatCompact(value: number, currency: CurrencyCode): string {
  const abs = Math.abs(value);
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  const prefix = currency === "USD" ? "$" : "฿";
  if (abs >= 1_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${prefix}${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}${prefix}${abs.toFixed(0)}`;
}

function formatMoney(value: number, currency: CurrencyCode, signed = false): string {
  const formatted = new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  const prefix = currency === "USD" ? "$" : "฿";
  if (signed && value > 0) return `+${prefix}${formatted}`;
  if (value < 0) return `-${prefix}${formatted}`;
  return `${prefix}${formatted}`;
}

export function MonthlyBarChart({
  data,
  currency = "THB",
  defaultMode = "investment_vs_profit",
}: MonthlyBarChartProps) {
  const [mode, setMode] = useState<"investment_vs_profit" | "monthly_pl">(defaultMode);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const visibleData = useMemo(() => data.slice(-12), [data]);

  const { maxPositive, maxNegative, hasNegative } = useMemo(() => {
    let maxPos = 0;
    let maxNeg = 0;
    for (const d of visibleData) {
      if (mode === "investment_vs_profit") {
        const invPos = Math.max(d.netInvested, 0);
        const invNeg = Math.max(-d.netInvested, 0);
        const profit = Math.max(d.profitLoss, 0);
        const loss = Math.max(-d.profitLoss, 0);
        maxPos = Math.max(maxPos, invPos + profit);
        maxNeg = Math.max(maxNeg, invNeg + loss);
      } else {
        maxPos = Math.max(maxPos, Math.max(d.profitLoss, 0));
        maxNeg = Math.max(maxNeg, Math.max(-d.profitLoss, 0));
      }
    }
    return {
      maxPositive: maxPos > 0 ? maxPos : 1,
      maxNegative: maxNeg > 0 ? maxNeg : 1,
      hasNegative: maxNeg > 0,
    };
  }, [visibleData, mode]);

  const activePoint = useMemo(() => {
    if (!visibleData.length) return null;
    if (selectedKey) {
      return (
        visibleData.find((d) => d.monthKey === selectedKey) ??
        visibleData[visibleData.length - 1]
      );
    }
    return visibleData[visibleData.length - 1];
  }, [visibleData, selectedKey]);

  const activeProfit = activePoint ? Math.max(activePoint.profitLoss, 0) : 0;
  const activeLoss = activePoint ? Math.max(-activePoint.profitLoss, 0) : 0;
  const activeTotal = activePoint ? activePoint.netInvested + activePoint.profitLoss : 0;

  return (
    <section className="surface-card animate-fade-up flex flex-col rounded-2xl p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink-primary">
            {mode === "investment_vs_profit"
              ? "เงินลงทุนรายเดือน vs กำไร/ขาดทุน (Stacked Bar)"
              : "กำไร/ขาดทุนรายเดือน (Monthly P/L)"}
          </h3>
          <p className="text-xs text-ink-secondary">
            แยกแท่งเงินลงทุนสุทธิ กำไร (ซ้อนขึ้นบน) และขาดทุน (แยกใต้เส้น 0) ชัดเจน
          </p>
        </div>

        {/* Sliding Pill Mode Switcher */}
        <div
          role="group"
          aria-label="โหมดกราฟรายเดือน"
          className="relative grid grid-cols-2 rounded-xl border border-gold/20 bg-obsidian/85 p-1 text-xs"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-gold/20 ring-1 ring-gold/40 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              transform: mode === "monthly_pl" ? "translate3d(100%, 0, 0)" : "translate3d(0, 0, 0)",
            }}
          />
          <button
            type="button"
            onClick={() => setMode("investment_vs_profit")}
            className={`relative z-10 rounded-lg px-2.5 py-1 font-medium transition-colors ${
              mode === "investment_vs_profit"
                ? "text-gold-soft"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            Stack แยกส่วน
          </button>
          <button
            type="button"
            onClick={() => setMode("monthly_pl")}
            className={`relative z-10 rounded-lg px-2.5 py-1 font-medium transition-colors ${
              mode === "monthly_pl"
                ? "text-gold-soft"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            Monthly P/L
          </button>
        </div>
      </div>

      {visibleData.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-gold/15 bg-obsidian/40 px-4 py-12 text-center">
          <p className="text-sm text-ink-secondary">
            ยังไม่มีข้อมูลธุรกรรมรายเดือนสำหรับสร้างกราฟแท่ง
          </p>
        </div>
      ) : (
        <>
          {/* Selected / hovered month breakdown strip */}
          {activePoint ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-gold/15 bg-obsidian/75 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-gold-soft">{activePoint.label}</span>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                  <span className="h-2 w-2 rounded-xs bg-prussian ring-1 ring-gold/50" />
                  เงินลงทุนสุทธิ:
                  <strong className="text-ink-primary">
                    {formatMoney(activePoint.netInvested, currency, true)}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                  <span className="h-2 w-2 rounded-xs bg-emerald-profit" />
                  กำไร:
                  <strong className="text-emerald-profit">
                    {activeProfit > 0
                      ? `+▲ ${formatMoney(activeProfit, currency)}`
                      : formatMoney(0, currency)}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                  <span className="h-2 w-2 rounded-xs bg-crimson-loss" />
                  ขาดทุน:
                  <strong className="text-crimson-loss">
                    {activeLoss > 0
                      ? `-▼ ${formatMoney(activeLoss, currency)}`
                      : formatMoney(0, currency)}
                  </strong>
                </span>
                {mode === "investment_vs_profit" ? (
                  <span className="text-ink-muted">
                    สุทธิรวม:{" "}
                    <strong className="text-gold-soft">
                      {formatMoney(activeTotal, currency, true)}
                    </strong>
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Diverging Stacked Bar Grid */}
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[320px] pt-2">
              <div className="flex items-stretch gap-2">
                {visibleData.map((point, index) => {
                  const isSelected = activePoint?.monthKey === point.monthKey;
                  const invPos = mode === "investment_vs_profit" ? Math.max(point.netInvested, 0) : 0;
                  const invNeg = mode === "investment_vs_profit" ? Math.max(-point.netInvested, 0) : 0;
                  const profit = Math.max(point.profitLoss, 0);
                  const loss = Math.max(-point.profitLoss, 0);

                  const invPosPct =
                    invPos > 0 ? Math.max((invPos / maxPositive) * 100, 5) : 0;
                  const profitPct =
                    profit > 0 ? Math.max((profit / maxPositive) * 100, 5) : 0;

                  // Cap stacked positive height at 100% cleanly while preserving proportion
                  const rawPosSum = invPosPct + profitPct;
                  const normInvPosPct = rawPosSum > 100 ? (invPosPct / rawPosSum) * 100 : invPosPct;
                  const normProfitPct = rawPosSum > 100 ? (profitPct / rawPosSum) * 100 : profitPct;

                  const invNegPct =
                    invNeg > 0 ? Math.max((invNeg / maxNegative) * 100, 10) : 0;
                  const lossPct =
                    loss > 0 ? Math.max((loss / maxNegative) * 100, 10) : 0;
                  const rawNegSum = invNegPct + lossPct;
                  const normInvNegPct = rawNegSum > 100 ? (invNegPct / rawNegSum) * 100 : invNegPct;
                  const normLossPct = rawNegSum > 100 ? (lossPct / rawNegSum) * 100 : lossPct;

                  const hasUpper = normInvPosPct > 0 || normProfitPct > 0;
                  const hasLower = normInvNegPct > 0 || normLossPct > 0;

                  return (
                    <button
                      key={point.monthKey}
                      type="button"
                      onClick={() => setSelectedKey(point.monthKey)}
                      onMouseEnter={() => setSelectedKey(point.monthKey)}
                      className={`group flex flex-1 flex-col items-center rounded-xl px-1.5 py-2 transition-all duration-200 ${
                        isSelected
                          ? "bg-slate-elevated/85 ring-1 ring-gold/35"
                          : "hover:bg-obsidian/55"
                      }`}
                    >
                      {/* Positive Zone (Above Zero Baseline): Profit stacked ON TOP of Net Invested */}
                      <div className="flex h-36 w-full flex-col items-center justify-end">
                        {hasUpper ? (
                          <div className="flex h-full w-6 flex-col justify-end sm:w-8">
                            {normProfitPct > 0 ? (
                              <div
                                title={`กำไร: +${formatMoney(profit, currency)}`}
                                className={`w-full bg-gradient-to-t from-emerald-profit/85 to-emerald-profit shadow-[0_0_12px_-3px_rgba(16,185,129,0.55)] transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                  normInvPosPct > 0
                                    ? "rounded-t-md border-b border-obsidian/60"
                                    : "rounded-t-md"
                                }`}
                                style={{
                                  height: `${normProfitPct}%`,
                                  transitionDelay: `${index * 20}ms`,
                                }}
                              />
                            ) : null}
                            {normInvPosPct > 0 ? (
                              <div
                                title={`เงินลงทุนสุทธิ: ${formatMoney(invPos, currency)}`}
                                className={`w-full border border-b-0 border-gold/40 bg-gradient-to-t from-prussian to-[#274b7d] transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                  normProfitPct > 0 ? "rounded-none" : "rounded-t-md"
                                }`}
                                style={{
                                  height: `${normInvPosPct}%`,
                                  transitionDelay: `${index * 20}ms`,
                                }}
                              />
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {/* Zero Baseline Divider */}
                      <div className="h-[2px] w-full bg-gold/25" />

                      {/* Negative Zone (Below Zero Baseline): Loss & Net Withdrawal */}
                      <div
                        className={`flex w-full flex-col items-center justify-start ${
                          hasNegative ? "h-20" : "h-3"
                        }`}
                      >
                        {hasLower ? (
                          <div className="flex h-full w-6 flex-col justify-start sm:w-8">
                            {normLossPct > 0 ? (
                              <div
                                title={`ขาดทุน: -${formatMoney(loss, currency)}`}
                                className={`w-full bg-gradient-to-b from-crimson-loss/90 to-crimson-loss shadow-[0_4px_12px_-4px_rgba(239,68,68,0.55)] transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                  normInvNegPct > 0
                                    ? "border-b border-obsidian/60"
                                    : "rounded-b-md"
                                }`}
                                style={{
                                  height: `${normLossPct}%`,
                                  transitionDelay: `${index * 20}ms`,
                                }}
                              />
                            ) : null}
                            {normInvNegPct > 0 ? (
                              <div
                                title={`ถอนเงินสุทธิ: -${formatMoney(invNeg, currency)}`}
                                className="w-full rounded-b-md border border-t-0 border-gold/30 bg-prussian/65 transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                style={{
                                  height: `${normInvNegPct}%`,
                                  transitionDelay: `${index * 20}ms`,
                                }}
                              />
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <span className="mt-2 truncate text-[10px] font-medium text-ink-secondary">
                        {point.label}
                      </span>
                      <span
                        className={`mt-0.5 text-[10px] tabular-nums ${
                          mode === "monthly_pl"
                            ? point.profitLoss > 0
                              ? "text-emerald-profit"
                              : point.profitLoss < 0
                                ? "text-crimson-loss"
                                : "text-ink-muted"
                            : "text-ink-muted"
                        }`}
                      >
                        {formatCompact(
                          mode === "monthly_pl"
                            ? point.profitLoss
                            : point.netInvested + point.profitLoss,
                          currency
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3-Part Clear Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-gold/10 pt-3 text-[11px] text-ink-secondary">
            {mode === "investment_vs_profit" ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs border border-gold/45 bg-prussian" />
                เงินลงทุนสุทธิ (ฐานแท่ง)
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-profit" />
              กำไร (ซ้อนขึ้นด้านบน +▲)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-crimson-loss" />
              ขาดทุน (แยกใต้เส้น 0 -▼)
            </span>
          </div>
        </>
      )}
    </section>
  );
}

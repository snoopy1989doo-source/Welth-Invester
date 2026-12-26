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

function formatFull(value: number, currency: CurrencyCode): string {
  const formatted = new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  const prefix = currency === "USD" ? "$" : "฿";
  if (value > 0) return `+${prefix}${formatted}`;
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

  const maxAbs = useMemo(() => {
    let max = 0;
    for (const d of visibleData) {
      if (mode === "investment_vs_profit") {
        max = Math.max(max, Math.abs(d.netInvested), Math.abs(d.profitLoss));
      } else {
        max = Math.max(max, Math.abs(d.profitLoss));
      }
    }
    return max > 0 ? max : 1;
  }, [visibleData, mode]);

  const activePoint = useMemo(() => {
    if (!visibleData.length) return null;
    if (selectedKey) {
      return visibleData.find((d) => d.monthKey === selectedKey) ?? visibleData[visibleData.length - 1];
    }
    return visibleData[visibleData.length - 1];
  }, [visibleData, selectedKey]);

  return (
    <section className="surface-card flex flex-col rounded-2xl p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink-primary">
            {mode === "investment_vs_profit"
              ? "เงินลงทุนรายเดือน vs กำไร/ขาดทุน"
              : "กำไร/ขาดทุนรายเดือน (Monthly P/L)"}
          </h3>
          <p className="text-xs text-ink-secondary">
            แยกเงินที่เติมเข้าพอร์ตออกจากผลตอบแทนอย่างชัดเจน
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-gold/20 bg-obsidian/80 p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("investment_vs_profit")}
            className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
              mode === "investment_vs_profit"
                ? "bg-gold/20 text-gold-soft"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            เงินลงทุน vs กำไร
          </button>
          <button
            type="button"
            onClick={() => setMode("monthly_pl")}
            className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
              mode === "monthly_pl"
                ? "bg-gold/20 text-gold-soft"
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
          {/* Selected month detail strip */}
          {activePoint ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/15 bg-obsidian/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-gold-soft">{activePoint.label}</span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="text-ink-secondary">
                  เงินลงทุนสุทธิ:{" "}
                  <strong className="text-ink-primary">
                    {formatFull(activePoint.netInvested, currency)}
                  </strong>
                </span>
                <span className="text-ink-secondary">
                  กำไร/ขาดทุน:{" "}
                  <strong
                    className={
                      activePoint.profitLoss > 0
                        ? "text-emerald-profit"
                        : activePoint.profitLoss < 0
                          ? "text-crimson-loss"
                          : "text-ink-primary"
                    }
                  >
                    {activePoint.profitLoss > 0
                      ? `▲ ${formatFull(activePoint.profitLoss, currency)}`
                      : activePoint.profitLoss < 0
                        ? `▼ ${formatFull(activePoint.profitLoss, currency)}`
                        : formatFull(0, currency)}
                  </strong>
                </span>
              </div>
            </div>
          ) : null}

          {/* Bar grid */}
          <div className="overflow-x-auto pb-1">
            <div className="flex min-w-[320px] items-end gap-2 pt-4">
              {visibleData.map((point) => {
                const isSelected = activePoint?.monthKey === point.monthKey;
                const invPct = Math.max((Math.abs(point.netInvested) / maxAbs) * 100, point.netInvested !== 0 ? 6 : 0);
                const plPct = Math.max((Math.abs(point.profitLoss) / maxAbs) * 100, point.profitLoss !== 0 ? 6 : 0);

                return (
                  <button
                    key={point.monthKey}
                    type="button"
                    onClick={() => setSelectedKey(point.monthKey)}
                    className={`group flex flex-1 flex-col items-center rounded-xl px-1 py-2 transition-colors ${
                      isSelected ? "bg-slate-elevated/80 ring-1 ring-gold/30" : "hover:bg-obsidian/50"
                    }`}
                  >
                    <div className="flex h-36 w-full items-end justify-center gap-1">
                      {mode === "investment_vs_profit" ? (
                        <>
                          <div
                            title={`เงินลงทุน: ${formatFull(point.netInvested, currency)}`}
                            className="w-3 rounded-t-md bg-prussian/90 ring-1 ring-gold/30 transition-all sm:w-4"
                            style={{ height: `${invPct}%` }}
                          />
                          <div
                            title={`กำไร/ขาดทุน: ${formatFull(point.profitLoss, currency)}`}
                            className={`w-3 rounded-t-md transition-all sm:w-4 ${
                              point.profitLoss >= 0 ? "bg-emerald-profit/85" : "bg-crimson-loss/85"
                            }`}
                            style={{ height: `${plPct}%` }}
                          />
                        </>
                      ) : (
                        <div
                          title={`Monthly P/L: ${formatFull(point.profitLoss, currency)}`}
                          className={`w-5 rounded-t-md transition-all sm:w-7 ${
                            point.profitLoss >= 0 ? "bg-emerald-profit/90" : "bg-crimson-loss/90"
                          }`}
                          style={{ height: `${plPct}%` }}
                        />
                      )}
                    </div>

                    <span className="mt-2 truncate text-[10px] font-medium text-ink-secondary">
                      {point.label}
                    </span>
                    <span className="mt-0.5 text-[10px] text-ink-muted tabular-nums">
                      {formatCompact(
                        mode === "monthly_pl" ? point.profitLoss : point.netInvested,
                        currency
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-gold/10 pt-3 text-[11px] text-ink-secondary">
            {mode === "investment_vs_profit" ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-prussian ring-1 ring-gold/40" />
                เงินลงทุนสุทธิ (ไม่ใช่กำไร)
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-profit" />
              กำไร (+▲)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-crimson-loss" />
              ขาดทุน (-▼)
            </span>
          </div>
        </>
      )}
    </section>
  );
}

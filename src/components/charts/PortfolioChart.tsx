"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  ColorType,
  createChart,
  LineSeries,
  LineStyle,
  type Time,
} from "lightweight-charts";
import type { CurrencyCode } from "@/types/database";
import type { ChartTimeframe } from "@/components/charts/AssetPriceChart";

export interface PortfolioChartPoint {
  date: string; // YYYY-MM-DD
  totalValue: number;
  netInvested: number;
  twrPercent: number;
}

export interface BenchmarkSeriesPoint {
  date: string;
  close: number;
}

interface PortfolioChartProps {
  points: PortfolioChartPoint[];
  sp500History?: BenchmarkSeriesPoint[];
  nasdaqHistory?: BenchmarkSeriesPoint[];
  currency?: CurrencyCode;
  timeframe: ChartTimeframe;
  onTimeframeChange: (tf: ChartTimeframe) => void;
  loadingBenchmarks?: boolean;
}

const TIMEFRAMES: { value: ChartTimeframe; label: string }[] = [
  { value: "1W", label: "1 สัปดาห์ (1W)" },
  { value: "1M", label: "1 เดือน (1M)" },
  { value: "3M", label: "3 เดือน (3M)" },
  { value: "6M", label: "6 เดือน (6M)" },
  { value: "1Y", label: "1 ปี (1Y)" },
  { value: "ALL", label: "ทั้งหมด (ALL)" },
];

function computeCutoffIso(lastDateStr: string, timeframe: ChartTimeframe): string | null {
  if (timeframe === "ALL") return null;
  const end = new Date(`${lastDateStr}T00:00:00Z`);
  const cutoff = new Date(end);
  switch (timeframe) {
    case "1W":
      cutoff.setUTCDate(cutoff.getUTCDate() - 7);
      break;
    case "1M":
      cutoff.setUTCMonth(cutoff.getUTCMonth() - 1);
      break;
    case "3M":
      cutoff.setUTCMonth(cutoff.getUTCMonth() - 3);
      break;
    case "6M":
      cutoff.setUTCMonth(cutoff.getUTCMonth() - 6);
      break;
    case "1Y":
      cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
      break;
  }
  return cutoff.toISOString().slice(0, 10);
}

function normalizeToPercentReturn(
  series: BenchmarkSeriesPoint[],
  startDate: string
): { time: Time; value: number }[] {
  const filtered = series
    .filter((pt) => pt.date >= startDate && Number.isFinite(pt.close) && pt.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (filtered.length === 0) return [];
  const base = filtered[0].close;
  const dedup = new Map<string, number>();
  for (const pt of filtered) {
    dedup.set(pt.date, ((pt.close - base) / base) * 100);
  }
  return Array.from(dedup.entries()).map(([date, value]) => ({
    time: date as Time,
    value: Number(value.toFixed(2)),
  }));
}

export function PortfolioChart({
  points,
  sp500History = [],
  nasdaqHistory = [],
  currency = "THB",
  timeframe,
  onTimeframeChange,
  loadingBenchmarks = false,
}: PortfolioChartProps) {
  const [mode, setMode] = useState<"value" | "twr">("value");
  const [showSp500, setShowSp500] = useState(true);
  const [showNasdaq, setShowNasdaq] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const filteredPoints = useMemo(() => {
    const dedup = new Map<string, PortfolioChartPoint>();
    for (const pt of points) {
      if (pt.date) dedup.set(pt.date, pt);
    }
    const sorted = Array.from(dedup.values()).sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 0) return [];
    const cutoff = computeCutoffIso(sorted[sorted.length - 1].date, timeframe);
    if (!cutoff) return sorted;
    const sliced = sorted.filter((p) => p.date >= cutoff);
    return sliced.length > 0 ? sliced : sorted;
  }, [points, timeframe]);

  // Rebase TWR % to 0% at the start of the selected timeframe so benchmark comparison shares the same window
  const rebasedTwr = useMemo(() => {
    if (filteredPoints.length === 0) return [];
    const baseFactor = 1 + filteredPoints[0].twrPercent / 100;
    return filteredPoints.map((pt) => {
      const currentFactor = 1 + pt.twrPercent / 100;
      const pct = baseFactor > 0 ? (currentFactor / baseFactor - 1) * 100 : pt.twrPercent;
      return {
        time: pt.date as Time,
        value: Number(pct.toFixed(2)),
      };
    });
  }, [filteredPoints]);

  const sp500ReturnSeries = useMemo(() => {
    if (!showSp500 || filteredPoints.length === 0) return [];
    return normalizeToPercentReturn(sp500History, filteredPoints[0].date);
  }, [showSp500, sp500History, filteredPoints]);

  const nasdaqReturnSeries = useMemo(() => {
    if (!showNasdaq || filteredPoints.length === 0) return [];
    return normalizeToPercentReturn(nasdaqHistory, filteredPoints[0].date);
  }, [showNasdaq, nasdaqHistory, filteredPoints]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || filteredPoints.length === 0) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 320,
      layout: {
        background: { type: ColorType.Solid, color: "#0A0D12" },
        textColor: "#94A3B8",
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(212, 175, 55, 0.06)" },
        horzLines: { color: "rgba(212, 175, 55, 0.08)" },
      },
      rightPriceScale: {
        borderColor: "rgba(212, 175, 55, 0.16)",
      },
      timeScale: {
        borderColor: "rgba(212, 175, 55, 0.16)",
        timeVisible: false,
      },
      crosshair: {
        vertLine: { color: "rgba(212, 175, 55, 0.45)", style: LineStyle.Dashed },
        horzLine: { color: "rgba(212, 175, 55, 0.45)", style: LineStyle.Dashed },
      },
    });

    if (mode === "value") {
      const valueSeries = chart.addSeries(AreaSeries, {
        lineColor: "#D4AF37",
        topColor: "rgba(212, 175, 55, 0.28)",
        bottomColor: "rgba(212, 175, 55, 0.01)",
        lineWidth: 2,
        title: `มูลค่าพอร์ต (${currency})`,
      });
      valueSeries.setData(
        filteredPoints.map((p) => ({
          time: p.date as Time,
          value: Number(p.totalValue.toFixed(2)),
        }))
      );

      const investedSeries = chart.addSeries(LineSeries, {
        color: "#64748B",
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        title: "เงินลงทุนสุทธิ",
      });
      investedSeries.setData(
        filteredPoints.map((p) => ({
          time: p.date as Time,
          value: Number(p.netInvested.toFixed(2)),
        }))
      );
    } else {
      const lastTwr = rebasedTwr[rebasedTwr.length - 1]?.value ?? 0;
      const twrSeries = chart.addSeries(AreaSeries, {
        lineColor: lastTwr >= 0 ? "#10B981" : "#EF4444",
        topColor: lastTwr >= 0 ? "rgba(16, 185, 129, 0.25)" : "rgba(239, 68, 68, 0.25)",
        bottomColor: "rgba(10, 13, 18, 0.01)",
        lineWidth: 2,
        title: "Portfolio TWR %",
        priceFormat: {
          type: "custom",
          formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}%`,
        },
      });
      twrSeries.setData(rebasedTwr);

      if (sp500ReturnSeries.length > 0) {
        const spSeries = chart.addSeries(LineSeries, {
          color: "#D4AF37",
          lineWidth: 2,
          title: "S&P 500 %",
          priceFormat: {
            type: "custom",
            formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}%`,
          },
        });
        spSeries.setData(sp500ReturnSeries);
      }

      if (nasdaqReturnSeries.length > 0) {
        const ndxSeries = chart.addSeries(LineSeries, {
          color: "#38BDF8",
          lineWidth: 2,
          title: "Nasdaq %",
          priceFormat: {
            type: "custom",
            formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}%`,
          },
        });
        ndxSeries.setData(nasdaqReturnSeries);
      }
    }

    chart.timeScale().fitContent();

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.width > 0) {
        chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [filteredPoints, mode, currency, rebasedTwr, sp500ReturnSeries, nasdaqReturnSeries]);

  return (
    <section className="surface-card space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink-primary">
            {mode === "value"
              ? "มูลค่าพอร์ต vs เงินลงทุนสุทธิ"
              : "ผลตอบแทน Time-Weighted Return (TWR %) เทียบดัชนี"}
          </h3>
          <p className="text-xs text-ink-secondary">
            {mode === "value"
              ? "เส้นประแสดงเงินลงทุนสุทธิที่เติมเข้าพอร์ต เพื่อแยกเงินต้นออกจากกำไร"
              : "TWR % ตัดผลของเงินฝาก/ถอนออก เพื่อเปรียบเทียบผลงานกับ S&P 500 และ Nasdaq อย่างยุติธรรม"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-gold/20 bg-obsidian/80 p-1 text-xs">
            <button
              type="button"
              onClick={() => setMode("value")}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                mode === "value"
                  ? "bg-gold/20 text-gold-soft"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              มูลค่า ({currency})
            </button>
            <button
              type="button"
              onClick={() => setMode("twr")}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                mode === "twr"
                  ? "bg-gold/20 text-gold-soft"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              TWR % vs ดัชนี
            </button>
          </div>

          <select
            aria-label="เลือกช่วงเวลากราฟพอร์ต"
            value={timeframe}
            onChange={(e) => onTimeframeChange(e.target.value as ChartTimeframe)}
            className="rounded-xl border border-gold/25 bg-obsidian/90 px-3 py-1.5 text-xs font-medium text-ink-primary focus:border-gold focus:outline-none"
          >
            {TIMEFRAMES.map((tf) => (
              <option key={tf.value} value={tf.value}>
                {tf.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {mode === "twr" ? (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gold/20 bg-obsidian/60 px-2.5 py-1 text-ink-secondary">
            <input
              type="checkbox"
              checked={showSp500}
              onChange={(e) => setShowSp500(e.target.checked)}
              className="accent-gold"
            />
            <span className="h-2 w-2 rounded-full bg-gold" />
            <span>S&amp;P 500 (^GSPC)</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gold/20 bg-obsidian/60 px-2.5 py-1 text-ink-secondary">
            <input
              type="checkbox"
              checked={showNasdaq}
              onChange={(e) => setShowNasdaq(e.target.checked)}
              className="accent-sky-400"
            />
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            <span>Nasdaq (^IXIC)</span>
          </label>
          {loadingBenchmarks ? (
            <span className="text-[11px] text-ink-muted">กำลังโหลดดัชนีอ้างอิง...</span>
          ) : null}
        </div>
      ) : null}

      {filteredPoints.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gold/15 bg-obsidian/40 px-4 py-14 text-center">
          <p className="text-sm text-ink-secondary">
            ยังไม่มีข้อมูลย้อนหลังสำหรับพล็อตกราฟมูลค่าพอร์ต
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            กราฟจะเริ่มสร้างอัตโนมัติทันทีที่มีการฝากเงิน ซื้อสินทรัพย์ หรือบันทึกมูลค่าประเมิน
          </p>
        </div>
      ) : (
        <>
          <div
            ref={containerRef}
            className="w-full overflow-hidden rounded-xl border border-gold/15 bg-obsidian"
            style={{ minHeight: "320px" }}
          />
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-secondary">
            {mode === "value" ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-gold" />
                  มูลค่าสินทรัพย์รวม
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-ink-muted" />
                  เงินลงทุนสุทธิ (Net Invested Capital)
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-profit" />
                  Portfolio TWR %
                </span>
                {showSp500 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-gold" />
                    S&amp;P 500
                  </span>
                ) : null}
                {showNasdaq ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                    Nasdaq
                  </span>
                ) : null}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

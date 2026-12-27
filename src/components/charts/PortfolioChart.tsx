"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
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

interface CrosshairReadout {
  date: string;
  totalValue?: number;
  netInvested?: number;
  twrPercent?: number;
  sp500Percent?: number;
  nasdaqPercent?: number;
}

const TIMEFRAMES: { value: ChartTimeframe; label: string }[] = [
  { value: "1W", label: "1 สัปดาห์ (1W)" },
  { value: "1M", label: "1 เดือน (1M)" },
  { value: "3M", label: "3 เดือน (3M)" },
  { value: "6M", label: "6 เดือน (6M)" },
  { value: "1Y", label: "1 ปี (1Y)" },
  { value: "ALL", label: "ทั้งหมด (ALL)" },
];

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
  const [hovered, setHovered] = useState<CrosshairReadout | null>(null);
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

  // Latest summary readout when crosshair is not hovered
  const latestReadout = useMemo<CrosshairReadout | null>(() => {
    if (filteredPoints.length === 0) return null;
    const last = filteredPoints[filteredPoints.length - 1];
    const lastTwr = rebasedTwr[rebasedTwr.length - 1]?.value ?? 0;
    const lastSp = sp500ReturnSeries[sp500ReturnSeries.length - 1]?.value;
    const lastNdx = nasdaqReturnSeries[nasdaqReturnSeries.length - 1]?.value;
    return {
      date: last.date,
      totalValue: last.totalValue,
      netInvested: last.netInvested,
      twrPercent: lastTwr,
      sp500Percent: lastSp,
      nasdaqPercent: lastNdx,
    };
  }, [filteredPoints, rebasedTwr, sp500ReturnSeries, nasdaqReturnSeries]);

  useEffect(() => {
    setHovered(null);
    const container = containerRef.current;
    if (!container || filteredPoints.length === 0) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 330,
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

    const showDots = filteredPoints.length <= 20;

    if (mode === "value") {
      // Pure Dual Line Chart: Portfolio Value (Solid Warm Gold) vs Net Invested Capital (Dashed Sky Blue)
      const valueSeries = chart.addSeries(LineSeries, {
        color: "#E5C158",
        lineWidth: 3,
        lineStyle: LineStyle.Solid,
        pointMarkersVisible: showDots,
        pointMarkersRadius: 4,
        crosshairMarkerRadius: 5,
        title: `มูลค่าพอร์ต (${currency})`,
      });
      valueSeries.setData(
        filteredPoints.map((p) => ({
          time: p.date as Time,
          value: Number(p.totalValue.toFixed(2)),
        }))
      );

      const investedSeries = chart.addSeries(LineSeries, {
        color: "#60A5FA",
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        pointMarkersVisible: showDots,
        pointMarkersRadius: 3,
        crosshairMarkerRadius: 4,
        title: "เงินลงทุนสุทธิ",
      });
      investedSeries.setData(
        filteredPoints.map((p) => ({
          time: p.date as Time,
          value: Number(p.netInvested.toFixed(2)),
        }))
      );

      chart.subscribeCrosshairMove((param) => {
        if (!param.time || !param.point) {
          setHovered(null);
          return;
        }
        const valPoint = param.seriesData.get(valueSeries) as { value?: number } | undefined;
        const invPoint = param.seriesData.get(investedSeries) as { value?: number } | undefined;
        setHovered({
          date: String(param.time),
          totalValue: valPoint?.value,
          netInvested: invPoint?.value,
        });
      });
    } else {
      const lastTwr = rebasedTwr[rebasedTwr.length - 1]?.value ?? 0;
      const twrSeries = chart.addSeries(LineSeries, {
        color: lastTwr >= 0 ? "#10B981" : "#EF4444",
        lineWidth: 3,
        pointMarkersVisible: showDots,
        pointMarkersRadius: 4,
        title: "Portfolio TWR %",
        priceFormat: {
          type: "custom",
          formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}%`,
        },
      });
      twrSeries.setData(rebasedTwr);

      const spSeries =
        sp500ReturnSeries.length > 0
          ? chart.addSeries(LineSeries, {
              color: "#D4AF37",
              lineWidth: 2,
              title: "S&P 500 %",
              priceFormat: {
                type: "custom",
                formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}%`,
              },
            })
          : null;
      if (spSeries) spSeries.setData(sp500ReturnSeries);

      const ndxSeries =
        nasdaqReturnSeries.length > 0
          ? chart.addSeries(LineSeries, {
              color: "#38BDF8",
              lineWidth: 2,
              title: "Nasdaq %",
              priceFormat: {
                type: "custom",
                formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}%`,
              },
            })
          : null;
      if (ndxSeries) ndxSeries.setData(nasdaqReturnSeries);

      chart.subscribeCrosshairMove((param) => {
        if (!param.time || !param.point) {
          setHovered(null);
          return;
        }
        const twrPt = param.seriesData.get(twrSeries) as { value?: number } | undefined;
        const spPt = spSeries
          ? (param.seriesData.get(spSeries) as { value?: number } | undefined)
          : undefined;
        const ndxPt = ndxSeries
          ? (param.seriesData.get(ndxSeries) as { value?: number } | undefined)
          : undefined;
        setHovered({
          date: String(param.time),
          twrPercent: twrPt?.value,
          sp500Percent: spPt?.value,
          nasdaqPercent: ndxPt?.value,
        });
      });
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

  const readout = hovered ?? latestReadout;
  const valueDiff =
    readout?.totalValue !== undefined && readout?.netInvested !== undefined
      ? readout.totalValue - readout.netInvested
      : null;
  const valueDiffPct =
    valueDiff !== null && readout?.netInvested && readout.netInvested > 0
      ? (valueDiff / readout.netInvested) * 100
      : null;

  return (
    <section className="surface-card animate-fade-up space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink-primary">
            {mode === "value"
              ? "มูลค่าพอร์ต vs เงินลงทุนสุทธิ (Line Chart)"
              : "ผลตอบแทน Time-Weighted Return (TWR %) เทียบดัชนี"}
          </h3>
          <p className="text-xs text-ink-secondary">
            {mode === "value"
              ? "กราฟเส้นคู่เปรียบเทียบมูลค่าพอร์ตกับเงินลงทุนสุทธิ ชี้บนกราฟเพื่อดูส่วนต่างรายวัน"
              : "TWR % ตัดผลของเงินฝาก/ถอนออก เพื่อเปรียบเทียบผลงานกับ S&P 500 และ Nasdaq อย่างยุติธรรม"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sliding Pill Mode Switcher */}
          <div
            role="group"
            aria-label="โหมดกราฟพอร์ต"
            className="relative grid grid-cols-2 rounded-xl border border-gold/20 bg-obsidian/85 p-1 text-xs"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-gold/20 ring-1 ring-gold/40 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform: mode === "twr" ? "translate3d(100%, 0, 0)" : "translate3d(0, 0, 0)",
              }}
            />
            <button
              type="button"
              onClick={() => setMode("value")}
              className={`relative z-10 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                mode === "value" ? "text-gold-soft" : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              มูลค่า ({currency})
            </button>
            <button
              type="button"
              onClick={() => setMode("twr")}
              className={`relative z-10 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                mode === "twr" ? "text-gold-soft" : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              TWR % vs ดัชนี
            </button>
          </div>

          <select
            aria-label="เลือกช่วงเวลากราฟพอร์ต"
            value={timeframe}
            onChange={(e) => onTimeframeChange(e.target.value as ChartTimeframe)}
            className="rounded-xl border border-gold/25 bg-obsidian/90 px-3 py-1.5 text-xs font-medium text-ink-primary transition-colors focus:border-gold focus:outline-none"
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
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gold/20 bg-obsidian/60 px-2.5 py-1 text-ink-secondary transition-colors hover:border-gold/40">
            <input
              type="checkbox"
              checked={showSp500}
              onChange={(e) => setShowSp500(e.target.checked)}
              className="accent-gold"
            />
            <span className="h-2 w-2 rounded-full bg-gold" />
            <span>S&amp;P 500 (^GSPC)</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gold/20 bg-obsidian/60 px-2.5 py-1 text-ink-secondary transition-colors hover:border-gold/40">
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

      {/* Live Crosshair Hover Readout Bar */}
      {readout && filteredPoints.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-gold/15 bg-obsidian/75 px-3.5 py-2 text-xs tabular-nums">
          <span className="font-semibold text-gold-soft">{readout.date}</span>
          {mode === "value" ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {readout.totalValue !== undefined ? (
                <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                  <span className="h-2 w-2 rounded-full bg-[#E5C158]" />
                  มูลค่าพอร์ต:{" "}
                  <strong className="text-ink-primary">
                    {formatMoney(readout.totalValue, currency)}
                  </strong>
                </span>
              ) : null}
              {readout.netInvested !== undefined ? (
                <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                  <span className="h-0.5 w-3 border-t-2 border-dashed border-[#60A5FA]" />
                  เงินลงทุนสุทธิ:{" "}
                  <strong className="text-sky-300">
                    {formatMoney(readout.netInvested, currency)}
                  </strong>
                </span>
              ) : null}
              {valueDiff !== null ? (
                <span
                  className={`font-semibold ${
                    valueDiff > 0
                      ? "text-emerald-profit"
                      : valueDiff < 0
                        ? "text-crimson-loss"
                        : "text-ink-secondary"
                  }`}
                >
                  {valueDiff > 0 ? "+▲ " : valueDiff < 0 ? "-▼ " : ""}
                  {formatMoney(Math.abs(valueDiff), currency)}
                  {valueDiffPct !== null
                    ? ` (${valueDiffPct >= 0 ? "+" : ""}${valueDiffPct.toFixed(2)}%)`
                    : ""}
                </span>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {readout.twrPercent !== undefined ? (
                <span className="text-ink-secondary">
                  Portfolio:{" "}
                  <strong
                    className={
                      readout.twrPercent >= 0 ? "text-emerald-profit" : "text-crimson-loss"
                    }
                  >
                    {readout.twrPercent >= 0 ? "+" : ""}
                    {readout.twrPercent.toFixed(2)}%
                  </strong>
                </span>
              ) : null}
              {readout.sp500Percent !== undefined ? (
                <span className="text-ink-secondary">
                  S&amp;P 500:{" "}
                  <strong className="text-gold-soft">
                    {readout.sp500Percent >= 0 ? "+" : ""}
                    {readout.sp500Percent.toFixed(2)}%
                  </strong>
                </span>
              ) : null}
              {readout.nasdaqPercent !== undefined ? (
                <span className="text-ink-secondary">
                  Nasdaq:{" "}
                  <strong className="text-sky-400">
                    {readout.nasdaqPercent >= 0 ? "+" : ""}
                    {readout.nasdaqPercent.toFixed(2)}%
                  </strong>
                </span>
              ) : null}
            </div>
          )}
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
            style={{ minHeight: "330px" }}
          />
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-secondary">
            {mode === "value" ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 rounded-full bg-[#E5C158]" />
                  มูลค่าพอร์ต (Line)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-[#60A5FA]" />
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

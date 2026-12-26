"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  LineStyle,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import { BarChart3, LineChart } from "lucide-react";
import { TradingViewWidget } from "@/components/charts/TradingViewWidget";
import type { CurrencyCode } from "@/types/database";

export type ChartTimeframe = "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";

export interface AssetPricePoint {
  date: string; // YYYY-MM-DD
  close: number;
}

export interface AssetTradeMarker {
  date: string; // YYYY-MM-DD
  type: "buy" | "sell" | "dividend" | "stock_split" | "stock_bonus";
  price?: number;
  label?: string;
}

interface AssetPriceChartProps {
  symbol: string;
  assetName?: string;
  exchange?: string | null;
  currency?: CurrencyCode;
  history: AssetPricePoint[];
  markers?: AssetTradeMarker[];
  averageCost?: number | null;
  allowTradingViewWidget?: boolean;
  height?: number;
}

const TIMEFRAMES: ChartTimeframe[] = ["1W", "1M", "3M", "6M", "1Y", "ALL"];

function filterHistoryByTimeframe(
  points: AssetPricePoint[],
  timeframe: ChartTimeframe
): AssetPricePoint[] {
  if (timeframe === "ALL" || points.length === 0) return points;
  const lastDateStr = points[points.length - 1]?.date;
  if (!lastDateStr) return points;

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
  const cutoffIso = cutoff.toISOString().slice(0, 10);
  const filtered = points.filter((p) => p.date >= cutoffIso);
  return filtered.length > 0 ? filtered : points;
}

export function AssetPriceChart({
  symbol,
  assetName,
  exchange,
  currency = "USD",
  history,
  markers = [],
  averageCost = null,
  allowTradingViewWidget = true,
  height = 460,
}: AssetPriceChartProps) {
  const [tab, setTab] = useState<"ledger" | "tradingview">("ledger");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("6M");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const sortedHistory = useMemo(() => {
    const dedup = new Map<string, number>();
    for (const pt of history) {
      if (pt.date && Number.isFinite(pt.close) && pt.close > 0) {
        dedup.set(pt.date, pt.close);
      }
    }
    return Array.from(dedup.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, close]) => ({ date, close }));
  }, [history]);

  const filteredHistory = useMemo(
    () => filterHistoryByTimeframe(sortedHistory, timeframe),
    [sortedHistory, timeframe]
  );

  const visibleMarkers = useMemo(() => {
    if (filteredHistory.length === 0) return [];
    const minDate = filteredHistory[0].date;
    const maxDate = filteredHistory[filteredHistory.length - 1].date;
    const availableDates = filteredHistory.map((p) => p.date);

    // Snap marker date to nearest available trading date <= marker.date (or first date)
    const snapDate = (target: string): string => {
      let best = availableDates[0];
      for (const d of availableDates) {
        if (d <= target) best = d;
        else break;
      }
      return best;
    };

    const result: SeriesMarker<Time>[] = markers
      .filter((m) => m.date >= minDate && m.date <= maxDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((m) => {
        const snapped = snapDate(m.date) as Time;
        if (m.type === "buy") {
          return {
            time: snapped,
            position: "belowBar",
            color: "#10B981",
            shape: "arrowUp",
            text: m.label ?? "BUY",
          };
        }
        if (m.type === "sell") {
          return {
            time: snapped,
            position: "aboveBar",
            color: "#EF4444",
            shape: "arrowDown",
            text: m.label ?? "SELL",
          };
        }
        if (m.type === "dividend") {
          return {
            time: snapped,
            position: "belowBar",
            color: "#D4AF37",
            shape: "circle",
            text: m.label ?? "DIV",
          };
        }
        return {
          time: snapped,
          position: "aboveBar",
          color: "#38BDF8",
          shape: "square",
          text: m.label ?? "ADJ",
        };
      });

    return result;
  }, [filteredHistory, markers]);

  useEffect(() => {
    if (tab !== "ledger") return;
    const container = containerRef.current;
    if (!container || filteredHistory.length === 0) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight || height,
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
        vertLine: {
          color: "rgba(212, 175, 55, 0.45)",
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: "rgba(212, 175, 55, 0.45)",
          style: LineStyle.Dashed,
        },
      },
    });

    const firstVal = filteredHistory[0]?.close ?? 0;
    const lastVal = filteredHistory[filteredHistory.length - 1]?.close ?? 0;
    const isPositive = lastVal >= firstVal;

    const series = chart.addSeries(AreaSeries, {
      lineColor: isPositive ? "#10B981" : "#EF4444",
      topColor: isPositive ? "rgba(16, 185, 129, 0.28)" : "rgba(239, 68, 68, 0.28)",
      bottomColor: isPositive ? "rgba(16, 185, 129, 0.01)" : "rgba(239, 68, 68, 0.01)",
      lineWidth: 2,
      priceFormat: {
        type: "price",
        precision: 2,
        minMove: 0.01,
      },
    });

    series.setData(
      filteredHistory.map((pt) => ({
        time: pt.date as Time,
        value: pt.close,
      }))
    );

    if (visibleMarkers.length > 0) {
      createSeriesMarkers(series, visibleMarkers);
    }

    if (averageCost && averageCost > 0) {
      series.createPriceLine({
        price: averageCost,
        color: "#D4AF37",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "ต้นทุนเฉลี่ย",
      });
    }

    chart.timeScale().fitContent();

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.width > 0) {
        chart.applyOptions({
          width: Math.floor(entry.contentRect.width),
          height: Math.floor(entry.contentRect.height) || height,
        });
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [tab, filteredHistory, visibleMarkers, averageCost, height]);

  return (
    <section className="surface-card space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink-primary">
            กราฟราคา {symbol}
            {assetName ? <span className="ml-2 text-xs font-normal text-ink-secondary">{assetName}</span> : null}
          </h3>
          <p className="text-xs text-ink-secondary">
            ปักหมุดจุดซื้อ (BUY), ขาย (SELL) และปันผล (DIV) บนประวัติราคาจริง ({currency})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowTradingViewWidget ? (
            <div className="inline-flex rounded-xl border border-gold/20 bg-obsidian/80 p-1 text-xs">
              <button
                type="button"
                onClick={() => setTab("ledger")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  tab === "ledger"
                    ? "bg-gold/20 text-gold-soft"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <LineChart className="h-3.5 w-3.5" />
                หมุดธุรกรรม
              </button>
              <button
                type="button"
                onClick={() => setTab("tradingview")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  tab === "tradingview"
                    ? "bg-gold/20 text-gold-soft"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                TradingView
              </button>
            </div>
          ) : null}

          {tab === "ledger" ? (
            <select
              aria-label="เลือกช่วงเวลากราฟราคา"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as ChartTimeframe)}
              className="rounded-xl border border-gold/25 bg-obsidian/90 px-3 py-1.5 text-xs font-medium text-ink-primary focus:border-gold focus:outline-none"
            >
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {tab === "tradingview" ? (
        <TradingViewWidget symbol={symbol} exchange={exchange} />
      ) : filteredHistory.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gold/15 bg-obsidian/40 px-4 py-14 text-center">
          <p className="text-sm text-ink-secondary">
            ยังไม่มีข้อมูลประวัติราคาย้อนหลังสำหรับ {symbol}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            กดรีเฟรชราคาตลาดเพื่อดึงประวัติราคาย้อนหลัง หรือสลับไปดูแท็บ TradingView Technical Chart
          </p>
        </div>
      ) : (
        <>
          <div
            ref={containerRef}
            className="h-[420px] w-full overflow-hidden rounded-xl border border-gold/15 bg-obsidian sm:h-[480px]"
          />
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-profit" />
              ▲ ซื้อ (BUY)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-crimson-loss" />
              ▼ ขาย (SELL)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-gold" />
              ● ปันผล (DIV)
            </span>
            {averageCost && averageCost > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-gold-soft tabular-nums">
                --- ต้นทุนเฉลี่ย: {averageCost.toFixed(2)} {currency}
              </span>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

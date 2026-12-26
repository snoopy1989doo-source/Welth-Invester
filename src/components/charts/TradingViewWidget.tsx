"use client";

import React, { useEffect, useRef } from "react";

interface TradingViewWidgetProps {
  symbol: string;
  exchange?: string | null;
  height?: number;
}

function normalizeTradingViewSymbol(symbol: string, exchange?: string | null): string {
  const clean = symbol.trim().toUpperCase();
  if (clean.includes(":")) return clean;
  if (clean === "^GSPC") return "SP:SPX";
  if (clean === "^IXIC") return "NASDAQ:IXIC";
  if (clean === "GC=F" || clean.startsWith("GTA_")) return "TVC:GOLD";
  if (clean === "SI=F") return "TVC:SILVER";
  if (clean === "USDTHB=X") return "FX_IDC:USDTHB";

  if (exchange) {
    const ex = exchange.trim().toUpperCase();
    if (ex.includes("NASDAQ")) return `NASDAQ:${clean}`;
    if (ex.includes("NYSE")) return `NYSE:${clean}`;
    if (ex.includes("ARCA") || ex.includes("AMEX")) return `AMEX:${clean}`;
  }
  return clean;
}

export function TradingViewWidget({
  symbol,
  exchange,
  height,
}: TradingViewWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tvSymbol = normalizeTradingViewSymbol(symbol, exchange);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = "";

    const widgetWrapper = document.createElement("div");
    widgetWrapper.className = "tradingview-widget-container__widget";
    widgetWrapper.style.height = "100%";
    widgetWrapper.style.width = "100%";

    const script = document.createElement("script");
    script.src =
      "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: tvSymbol,
      interval: "D",
      timezone: "Asia/Bangkok",
      theme: "dark",
      style: "1",
      locale: "th_TH",
      backgroundColor: "#0A0D12",
      gridColor: "rgba(212, 175, 55, 0.08)",
      allow_symbol_change: false,
      calendar: false,
      hide_top_toolbar: false,
      hide_legend: false,
      save_image: false,
      support_host: "https://www.tradingview.com",
    });

    container.appendChild(widgetWrapper);
    container.appendChild(script);

    return () => {
      container.innerHTML = "";
    };
  }, [tvSymbol]);

  return (
    <div className="overflow-hidden rounded-xl border border-gold/15 bg-obsidian">
      <div
        ref={containerRef}
        className="tradingview-widget-container h-[460px] w-full sm:h-[540px]"
        style={height ? { height: `${height}px` } : undefined}
      />
      <div className="flex items-center justify-between border-t border-gold/10 bg-slate-surface/80 px-3 py-1.5 text-[11px] text-ink-muted">
        <span>TradingView Technical Chart ({tvSymbol})</span>
        <span>ข้อมูลอ้างอิงจาก TradingView Embed</span>
      </div>
    </div>
  );
}

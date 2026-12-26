"use client";

import React, { useMemo, useState } from "react";
import type { CurrencyCode } from "@/types/database";

export interface AllocationSlice {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  color?: string;
}

interface AllocationDonutProps {
  slices: AllocationSlice[];
  currency?: CurrencyCode;
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
}

const DEFAULT_PALETTE = [
  "#D4AF37", // Gold
  "#10B981", // Emerald
  "#38BDF8", // Sky
  "#A78BFA", // Violet
  "#F59E0B", // Amber
  "#FB7185", // Rose
  "#2DD4BF", // Teal
  "#818CF8", // Indigo
  "#94A3B8", // Slate
];

function formatMoney(value: number, currency: CurrencyCode): string {
  const formatted = new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return currency === "USD" ? `$${formatted}` : `฿${formatted}`;
}

export function AllocationDonut({
  slices,
  currency = "THB",
  title = "สัดส่วนการจัดสรรสินทรัพย์",
  subtitle = "Asset Allocation",
  emptyMessage = "ยังไม่มีมูลค่าสินทรัพย์สำหรับแสดงสัดส่วน",
}: AllocationDonutProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const normalized = useMemo(() => {
    const positive = slices
      .filter((s) => Number.isFinite(s.value) && s.value > 0)
      .sort((a, b) => b.value - a.value);
    const total = positive.reduce((sum, s) => sum + s.value, 0);
    return {
      total,
      items: positive.map((s, idx) => ({
        ...s,
        color: s.color ?? DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length],
        percent: total > 0 ? (s.value / total) * 100 : 0,
      })),
    };
  }, [slices]);

  const activeSlice = useMemo(
    () => normalized.items.find((i) => i.id === hoveredId) ?? null,
    [hoveredId, normalized.items]
  );

  // SVG donut geometry
  const size = 200;
  const strokeWidth = 28;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;

  return (
    <section className="surface-card flex flex-col rounded-2xl p-5">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-ink-primary">{title}</h3>
          <p className="text-xs text-ink-secondary">{subtitle}</p>
        </div>
        {normalized.items.length > 0 ? (
          <span className="rounded-full border border-gold/20 bg-obsidian/70 px-2.5 py-0.5 text-[11px] text-gold-soft tabular-nums">
            {normalized.items.length} หมวด
          </span>
        ) : null}
      </div>

      {normalized.total <= 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-gold/15 bg-obsidian/40 px-4 py-10 text-center">
          <p className="text-sm text-ink-secondary">{emptyMessage}</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
          {/* Donut Chart */}
          <div className="relative h-48 w-48 shrink-0">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="h-full w-full -rotate-90"
              role="img"
              aria-label={title}
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#182030"
                strokeWidth={strokeWidth}
              />
              {normalized.items.map((item) => {
                const dashLength = (item.percent / 100) * circumference;
                const dashOffset = -(cumulativePercent / 100) * circumference;
                cumulativePercent += item.percent;
                const isHovered = hoveredId === item.id;
                const isDimmed = hoveredId !== null && !isHovered;

                return (
                  <circle
                    key={item.id}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${Math.max(dashLength - 1.5, 0)} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.35 : 1}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() =>
                      setHoveredId((prev) => (prev === item.id ? null : item.id))
                    }
                  />
                );
              })}
            </svg>

            {/* Center readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
              <p className="max-w-full truncate text-[11px] font-medium text-ink-secondary">
                {activeSlice ? activeSlice.label : "มูลค่ารวม"}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-ink-primary tabular-nums">
                {activeSlice
                  ? `${activeSlice.percent.toFixed(1)}%`
                  : formatMoney(normalized.total, currency)}
              </p>
              {activeSlice ? (
                <p className="mt-0.5 text-[11px] text-gold-soft tabular-nums">
                  {formatMoney(activeSlice.value, currency)}
                </p>
              ) : null}
            </div>
          </div>

          {/* Legend */}
          <ul className="w-full min-w-0 flex-1 space-y-2">
            {normalized.items.map((item) => {
              const isHovered = hoveredId === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() =>
                      setHoveredId((prev) => (prev === item.id ? null : item.id))
                    }
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isHovered
                        ? "border-gold/40 bg-slate-elevated/80"
                        : "border-transparent bg-obsidian/50 hover:border-gold/20"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-ink-primary">
                          {item.label}
                        </p>
                        {item.sublabel ? (
                          <p className="truncate text-[11px] text-ink-muted">{item.sublabel}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-xs font-semibold text-ink-primary">
                        {item.percent.toFixed(1)}%
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        {formatMoney(item.value, currency)}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Target, Settings2 } from "lucide-react";
import type { CurrencyCode } from "@/types/database";

interface GoalProgressCardProps {
  baseCurrency: CurrencyCode;
  ytdNetInvested: number;
  totalAssetsValue: number;
  annualInvestmentGoal: number | null;
  annualWealthGoal: number | null;
  defaultOpen?: boolean;
}

function formatMoney(value: number, currency: CurrencyCode): string {
  const formatted = new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
  return currency === "USD" ? `$${formatted}` : `฿${formatted}`;
}

export function GoalProgressCard({
  baseCurrency,
  ytdNetInvested,
  totalAssetsValue,
  annualInvestmentGoal,
  annualWealthGoal,
  defaultOpen = true,
}: GoalProgressCardProps) {
  const [expanded, setExpanded] = useState(defaultOpen);

  const hasInvestmentGoal = annualInvestmentGoal !== null && annualInvestmentGoal > 0;
  const hasWealthGoal = annualWealthGoal !== null && annualWealthGoal > 0;

  const invPct = hasInvestmentGoal
    ? Math.min(Math.max((ytdNetInvested / annualInvestmentGoal) * 100, 0), 100)
    : 0;
  const wealthPct = hasWealthGoal
    ? Math.min(Math.max((totalAssetsValue / annualWealthGoal) * 100, 0), 100)
    : 0;

  return (
    <section className="surface-card rounded-2xl p-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex flex-1 items-center gap-2.5 text-left"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-gold">
            <Target className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-primary">
              เป้าหมายสะสมรายปี (Annual Goal Progress)
            </h3>
            <p className="truncate text-xs text-ink-secondary">
              {hasInvestmentGoal || hasWealthGoal
                ? "ติดตามความคืบหน้าเงินลงทุนปีนี้และเป้าหมายมูลค่าสินทรัพย์"
                : "ยังไม่ได้ตั้งเป้าหมายรายปี — สามารถกำหนดได้ที่หน้าตั้งค่า"}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <Link
            href="/settings"
            className="inline-flex items-center gap-1 rounded-lg border border-gold/20 bg-obsidian/70 px-2.5 py-1.5 text-xs text-ink-secondary transition-colors hover:border-gold/40 hover:text-gold-soft"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">ตั้งเป้าหมาย</span>
          </Link>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={expanded ? "พับการ์ดเป้าหมาย" : "ขยายการ์ดเป้าหมาย"}
            className="rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-slate-elevated hover:text-ink-primary"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="mt-4 grid gap-4 border-t border-gold/10 pt-4 sm:grid-cols-2">
          {/* Annual Investment Goal */}
          <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-ink-secondary">เป้าเงินลงทุนเพิ่มปีนี้ (YTD)</span>
              <span className="font-semibold text-gold-soft tabular-nums">
                {hasInvestmentGoal ? `${invPct.toFixed(1)}%` : "ยังไม่กำหนด"}
              </span>
            </div>
            <p className="mt-2 text-lg font-semibold text-ink-primary tabular-nums">
              {formatMoney(ytdNetInvested, baseCurrency)}
              {hasInvestmentGoal ? (
                <span className="ml-1.5 text-xs font-normal text-ink-muted">
                  / {formatMoney(annualInvestmentGoal, baseCurrency)}
                </span>
              ) : null}
            </p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-elevated">
              <div
                className="h-full rounded-full bg-gradient-to-r from-gold to-gold-soft transition-all"
                style={{ width: `${invPct}%` }}
              />
            </div>
            {hasInvestmentGoal && annualInvestmentGoal > ytdNetInvested ? (
              <p className="mt-2 text-[11px] text-ink-muted tabular-nums">
                ขาดอีก {formatMoney(annualInvestmentGoal - ytdNetInvested, baseCurrency)}
              </p>
            ) : hasInvestmentGoal ? (
              <p className="mt-2 text-[11px] font-medium text-emerald-profit">
                ▲ บรรลุเป้าหมายเงินลงทุนปีนี้แล้ว
              </p>
            ) : null}
          </div>

          {/* Annual Wealth Goal */}
          <div className="rounded-xl border border-gold/15 bg-obsidian/60 p-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-ink-secondary">เป้ามูลค่าสินทรัพย์รวม (Wealth)</span>
              <span className="font-semibold text-emerald-profit tabular-nums">
                {hasWealthGoal ? `${wealthPct.toFixed(1)}%` : "ยังไม่กำหนด"}
              </span>
            </div>
            <p className="mt-2 text-lg font-semibold text-ink-primary tabular-nums">
              {formatMoney(totalAssetsValue, baseCurrency)}
              {hasWealthGoal ? (
                <span className="ml-1.5 text-xs font-normal text-ink-muted">
                  / {formatMoney(annualWealthGoal, baseCurrency)}
                </span>
              ) : null}
            </p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-elevated">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-profit/80 to-emerald-profit transition-all"
                style={{ width: `${wealthPct}%` }}
              />
            </div>
            {hasWealthGoal && annualWealthGoal > totalAssetsValue ? (
              <p className="mt-2 text-[11px] text-ink-muted tabular-nums">
                ขาดอีก {formatMoney(annualWealthGoal - totalAssetsValue, baseCurrency)}
              </p>
            ) : hasWealthGoal ? (
              <p className="mt-2 text-[11px] font-medium text-emerald-profit">
                ▲ บรรลุเป้าหมายมูลค่าสินทรัพย์แล้ว
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

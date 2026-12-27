"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  TrendingUp,
  TrendingDown,
  Wallet,
  Target,
  Coins,
  ArrowUpRight,
  Sparkles,
  Pause,
  Play,
} from "lucide-react";
import {
  formatCurrency,
  formatPercent,
  getSignIndicator,
  type PortfolioSummary,
  type PositionSummary,
} from "@/lib/finance";
import { AssetLogo } from "@/components/ui/AssetLogo";
import { PortfolioIconDisplay } from "@/components/ui/PortfolioIconPicker";
import type { CurrencyCode } from "@/types/database";

export interface DashboardCarouselProps {
  displayCurrency: CurrencyCode;
  usdToThb: number;
  lastPriceFetchAt: string | null;
  totalAssetsValue: number;
  holdingsAndManualValue: number;
  cashValueBase: number;
  netInvestedCapital: number;
  totalProfitBase: number;
  simpleReturnPercent: number | null;
  todayPlBase: number;
  portfolios: PortfolioSummary[];
  portfolioIcons: Record<string, string | null>;
  bestPerformers: PositionSummary[];
  worstPerformers: PositionSummary[];
  cashThb: number;
  cashUsd: number;
  ytdNetInvested: number;
  annualInvestmentGoal: number | null;
  annualWealthGoal: number | null;
  ytdNetDividendsBase: number;
}

const AUTO_SLIDE_MS = 7000;

const SLIDE_META = [
  { id: "overview", shortLabel: "ภาพรวม", title: "ภาพรวมความมั่งคั่ง & วันนี้" },
  { id: "portfolios", shortLabel: "รายพอร์ต", title: "สรุปรายพอร์ต (Portfolios Pulse)" },
  { id: "movers", shortLabel: "หุ้นเด่น/ด้อย", title: "หุ้นเด่น & ตัวที่ต้องจับตา" },
  { id: "cash", shortLabel: "เงินสด & FX", title: "เงินสดพร้อมใช้ & เรตแลกเงิน" },
  { id: "goals", shortLabel: "เป้าหมาย & ปันผล", title: "เป้าหมายรายปี & ปันผลปีนี้" },
] as const;

export function DashboardCarousel({
  displayCurrency,
  usdToThb,
  lastPriceFetchAt,
  totalAssetsValue,
  holdingsAndManualValue,
  cashValueBase,
  netInvestedCapital,
  totalProfitBase,
  simpleReturnPercent,
  todayPlBase,
  portfolios,
  portfolioIcons,
  bestPerformers,
  worstPerformers,
  cashThb,
  cashUsd,
  ytdNetInvested,
  annualInvestmentGoal,
  annualWealthGoal,
  ytdNetDividendsBase,
}: DashboardCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isTouching, setIsTouching] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const isHorizontalLock = useRef<boolean | null>(null);

  const slideCount = SLIDE_META.length;
  const isAutoPlaying = !isHovered && !isTouching && !isFocused && !isTabHidden && !userPaused;

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + slideCount) % slideCount);
  }, [slideCount]);

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % slideCount);
  }, [slideCount]);

  // Pause auto-slide when browser tab is hidden
  useEffect(() => {
    function handleVisibility() {
      setIsTabHidden(document.hidden);
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Auto-slide every 7 seconds; resets cleanly whenever activeIndex changes or pauses immediately on interaction
  useEffect(() => {
    if (!isAutoPlaying) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % slideCount);
    }, AUTO_SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isAutoPlaying, slideCount]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      goNext();
    }
  }

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    const touch = e.touches[0];
    if (!touch) return;
    setIsTouching(true);
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
    isHorizontalLock.current = null;
    setDragOffsetPx(0);
  }

  function handleTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const touch = e.touches[0];
    if (!touch) return;

    const dx = touch.clientX - touchStartX.current;
    const dy = touch.clientY - touchStartY.current;

    if (isHorizontalLock.current === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      isHorizontalLock.current = Math.abs(dx) > Math.abs(dy) * 1.15;
    }

    if (isHorizontalLock.current) {
      setIsDragging(true);
      // Soft elastic resistance at edges
      const atLeftEdge = activeIndex === 0 && dx > 0;
      const atRightEdge = activeIndex === slideCount - 1 && dx < 0;
      const resistedDx = atLeftEdge || atRightEdge ? dx * 0.32 : dx;
      setDragOffsetPx(resistedDx);
    }
  }

  function finishTouchDrag() {
    if (isHorizontalLock.current && Math.abs(dragOffsetPx) >= 44) {
      if (dragOffsetPx < 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
    touchStartY.current = null;
    isHorizontalLock.current = null;
    setIsDragging(false);
    setDragOffsetPx(0);
    setIsTouching(false);
  }

  const totalPlSign = getSignIndicator(totalProfitBase);
  const todayPlSign = getSignIndicator(todayPlBase);

  const hasInvGoal = annualInvestmentGoal !== null && annualInvestmentGoal > 0;
  const hasWealthGoal = annualWealthGoal !== null && annualWealthGoal > 0;
  const invGoalPct = hasInvGoal
    ? Math.min(Math.max((ytdNetInvested / annualInvestmentGoal) * 100, 0), 100)
    : 0;
  const wealthGoalPct = hasWealthGoal
    ? Math.min(Math.max((totalAssetsValue / annualWealthGoal) * 100, 0), 100)
    : 0;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="สรุปภาพรวมความมั่งคั่ง 5 มุมมอง"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
      className="surface-card animate-fade-up relative overflow-hidden rounded-2xl focus:outline-none focus:ring-2 focus:ring-gold/35"
    >
      {/* Bespoke impasto oil painting texture with subtle slide parallax */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-right opacity-35 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          backgroundImage: "url('/images/hero-impasto.jpg')",
          transform: `scale(1.08) translate3d(${activeIndex * -1.8}%, 0, 0)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-surface/95 via-slate-surface/85 to-obsidian/50"
      />

      <div className="relative flex flex-col gap-4 p-4 sm:p-6">
        {/* Top Bar: Slide Pill Tabs + Play/Pause & Prev/Next Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="เลือกสไลด์ภาพรวม"
            className="flex max-w-full flex-wrap items-center gap-1.5"
          >
            {SLIDE_META.map((slide, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveIndex(idx)}
                  className={`btn-tactile rounded-xl border px-2.5 py-1 text-[11px] font-semibold sm:text-xs ${
                    selected
                      ? "border-gold/55 bg-gold/20 text-gold-soft shadow-[0_0_16px_-6px_rgba(212,175,55,0.65)]"
                      : "border-gold/15 bg-obsidian/65 text-ink-secondary hover:border-gold/35 hover:text-ink-primary"
                  }`}
                >
                  {slide.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="mr-1 hidden text-[11px] text-ink-muted tabular-nums sm:inline">
              {activeIndex + 1} / {slideCount}
            </span>
            <button
              type="button"
              onClick={() => setUserPaused((p) => !p)}
              aria-label={userPaused ? "เล่นเลื่อนสไลด์อัตโนมัติ" : "หยุดเลื่อนสไลด์อัตโนมัติ"}
              title={
                userPaused
                  ? "เล่นเลื่อนอัตโนมัติ (ทุก 7 วินาที)"
                  : isHovered || isTouching
                    ? "หยุดชั่วคราวขณะชี้/แตะ"
                    : "หยุดเลื่อนอัตโนมัติ"
              }
              className={`btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors ${
                userPaused
                  ? "border-gold/45 bg-gold/15 text-gold-soft"
                  : "border-gold/20 bg-obsidian/75 text-ink-secondary hover:border-gold/45 hover:text-gold-soft"
              }`}
            >
              {userPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={goPrev}
              aria-label="สไลด์ก่อนหน้า"
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-xl border border-gold/20 bg-obsidian/75 text-ink-secondary hover:border-gold/45 hover:text-gold-soft"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="สไลด์ถัดไป"
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-xl border border-gold/20 bg-obsidian/75 text-ink-secondary hover:border-gold/45 hover:text-gold-soft"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Horizontal Sliding Track Viewport (Real-time finger drag + smooth spring snap) */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={finishTouchDrag}
          onTouchCancel={finishTouchDrag}
          className="w-full overflow-hidden"
        >
          <div
            className="flex w-full will-change-transform"
            style={{
              transform: `translate3d(calc(-${activeIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
              transition: isDragging
                ? "none"
                : "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            {/* SLIDE 1: Wealth Overview & Today */}
            <div
              role="tabpanel"
              aria-hidden={activeIndex !== 0}
              aria-label={SLIDE_META[0].title}
              className="w-full shrink-0 space-y-4 pr-0.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-gold" />
                    <p className="text-xs font-semibold tracking-wide text-gold-soft uppercase">
                      {SLIDE_META[0].title}
                    </p>
                    <span className="rounded-md border border-gold/25 bg-obsidian/70 px-1.5 py-0.5 text-[10px] font-semibold text-gold-soft">
                      {displayCurrency}
                    </span>
                  </div>
                  <p
                    key={`val-${displayCurrency}`}
                    className="animate-number-pop mt-2 text-3xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-4xl"
                  >
                    {formatCurrency(totalAssetsValue, displayCurrency)}
                  </p>
                  <p className="mt-1.5 text-xs text-ink-secondary tabular-nums">
                    สินทรัพย์ลงทุน {formatCurrency(holdingsAndManualValue, displayCurrency)} • เงินสด{" "}
                    {formatCurrency(cashValueBase, displayCurrency)}
                  </p>
                </div>

                <div className="rounded-xl border border-gold/15 bg-obsidian/70 px-3.5 py-2.5 text-right tabular-nums">
                  <p className="text-[11px] text-ink-secondary">กำไร/ขาดทุนวันนี้ (Today P/L)</p>
                  <p
                    key={`today-${displayCurrency}`}
                    className={`animate-number-pop mt-1 text-lg font-bold ${todayPlSign.textClass}`}
                  >
                    {todayPlSign.symbol} {formatCurrency(Math.abs(todayPlBase), displayCurrency)}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-gold/15 bg-obsidian/60 px-4 py-3">
                  <p className="text-[11px] text-ink-secondary">เงินลงทุนสุทธิ (Net Invested Capital)</p>
                  <p className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                    {formatCurrency(netInvestedCapital, displayCurrency)}
                  </p>
                </div>

                <div className="rounded-xl border border-gold/15 bg-obsidian/60 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-ink-secondary">ผลตอบแทนรวม (Simple Return)</p>
                    <span className={`text-xs font-semibold tabular-nums ${totalPlSign.textClass}`}>
                      {totalPlSign.symbol}{" "}
                      {simpleReturnPercent !== null
                        ? formatPercent(Math.abs(simpleReturnPercent))
                        : "N/A"}
                    </span>
                  </div>
                  <p className={`mt-1 text-lg font-semibold tabular-nums ${totalPlSign.textClass}`}>
                    {totalPlSign.symbol} {formatCurrency(Math.abs(totalProfitBase), displayCurrency)}
                  </p>
                </div>
              </div>
            </div>

            {/* SLIDE 2: Portfolios Pulse */}
            <div
              role="tabpanel"
              aria-hidden={activeIndex !== 1}
              aria-label={SLIDE_META[1].title}
              className="w-full shrink-0 space-y-3 pr-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold tracking-wide text-gold-soft uppercase">
                  {SLIDE_META[1].title} ({portfolios.length} พอร์ต)
                </p>
                <Link
                  href="/portfolios"
                  tabIndex={activeIndex === 1 ? 0 : -1}
                  className="inline-flex items-center gap-1 text-xs font-medium text-gold-soft hover:underline"
                >
                  ดูพอร์ตทั้งหมด
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {portfolios.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gold/15 bg-obsidian/40 py-10 text-center text-xs text-ink-secondary">
                  ยังไม่มีพอร์ตที่แสดงบน Dashboard
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {portfolios.slice(0, 4).map((p) => {
                    const ind = getSignIndicator(p.totalProfitBase);
                    const icon = portfolioIcons[p.portfolioId];
                    return (
                      <Link
                        key={p.portfolioId}
                        href={`/portfolios/${p.portfolioId}`}
                        tabIndex={activeIndex === 1 ? 0 : -1}
                        className="surface-card-interactive flex items-center justify-between gap-3 rounded-xl bg-obsidian/70 px-3.5 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <PortfolioIconDisplay
                            icon={icon}
                            fallback={<Layers className="h-4 w-4 text-gold" />}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink-primary">
                              {p.name}
                            </p>
                            <p className="truncate text-[11px] text-ink-muted">
                              {p.positions.filter((pos) => pos.quantity > 0).length} สินทรัพย์
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-sm font-semibold text-ink-primary">
                            {formatCurrency(p.totalAssetsValue, displayCurrency)}
                          </p>
                          <p className={`text-[11px] font-medium ${ind.textClass}`}>
                            {ind.symbol}{" "}
                            {p.simpleReturnPercent !== null
                              ? formatPercent(Math.abs(p.simpleReturnPercent))
                              : formatCurrency(Math.abs(p.totalProfitBase), displayCurrency)}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* SLIDE 3: Top Movers (Best & Worst Performers) */}
            <div
              role="tabpanel"
              aria-hidden={activeIndex !== 2}
              aria-label={SLIDE_META[2].title}
              className="w-full shrink-0 space-y-3 pr-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold tracking-wide text-gold-soft uppercase">
                  {SLIDE_META[2].title}
                </p>
                <Link
                  href="/assets"
                  tabIndex={activeIndex === 2 ? 0 : -1}
                  className="inline-flex items-center gap-1 text-xs font-medium text-gold-soft hover:underline"
                >
                  ดูสินทรัพย์ทั้งหมด
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {bestPerformers.length === 0 && worstPerformers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gold/15 bg-obsidian/40 py-10 text-center text-xs text-ink-secondary">
                  ยังไม่มีสินทรัพย์ที่ถือครองสำหรับจัดอันดับ
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-profit">
                      <TrendingUp className="h-3.5 w-3.5" /> เด่นสุด (Top Gainers)
                    </p>
                    {bestPerformers.length === 0 ? (
                      <p className="text-xs text-ink-muted">ยังไม่มีสินทรัพย์ที่เป็นบวก</p>
                    ) : (
                      bestPerformers.slice(0, 3).map((pos) => (
                        <Link
                          key={`c-best-${pos.portfolioId}-${pos.assetId}`}
                          href={`/assets/${pos.assetId}`}
                          tabIndex={activeIndex === 2 ? 0 : -1}
                          className="surface-card-interactive flex items-center justify-between gap-2 rounded-xl bg-obsidian/70 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <AssetLogo
                              symbol={pos.symbol}
                              assetClass={pos.assetClass}
                              logoUrl={pos.logoUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-ink-primary">
                                {pos.symbol}
                              </p>
                              <p className="truncate text-[10px] text-ink-muted">{pos.name}</p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="text-xs font-semibold text-emerald-profit">
                              +▲ {formatPercent(Math.abs(pos.unrealizedPlPercent ?? 0))}
                            </p>
                            <p className="text-[10px] text-ink-secondary">
                              {formatCurrency(pos.marketValueBase, displayCurrency)}
                            </p>
                          </div>
                        </Link>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-crimson-loss">
                      <TrendingDown className="h-3.5 w-3.5" /> ตัวที่ต้องจับตา (Top Losers)
                    </p>
                    {worstPerformers.length === 0 ? (
                      <p className="text-xs text-ink-muted">ไม่มีสินทรัพย์ที่ขาดทุนในขณะนี้</p>
                    ) : (
                      worstPerformers.slice(0, 3).map((pos) => (
                        <Link
                          key={`c-worst-${pos.portfolioId}-${pos.assetId}`}
                          href={`/assets/${pos.assetId}`}
                          tabIndex={activeIndex === 2 ? 0 : -1}
                          className="surface-card-interactive flex items-center justify-between gap-2 rounded-xl bg-obsidian/70 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <AssetLogo
                              symbol={pos.symbol}
                              assetClass={pos.assetClass}
                              logoUrl={pos.logoUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-ink-primary">
                                {pos.symbol}
                              </p>
                              <p className="truncate text-[10px] text-ink-muted">{pos.name}</p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="text-xs font-semibold text-crimson-loss">
                              -▼ {formatPercent(Math.abs(pos.unrealizedPlPercent ?? 0))}
                            </p>
                            <p className="text-[10px] text-ink-secondary">
                              {formatCurrency(pos.marketValueBase, displayCurrency)}
                            </p>
                          </div>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* SLIDE 4: Cash Ready & Live FX Rate */}
            <div
              role="tabpanel"
              aria-hidden={activeIndex !== 3}
              aria-label={SLIDE_META[3].title}
              className="w-full shrink-0 space-y-4 pr-0.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-gold" />
                  <p className="text-xs font-semibold tracking-wide text-gold-soft uppercase">
                    {SLIDE_META[3].title}
                  </p>
                </div>
                <Link
                  href="/cash"
                  tabIndex={activeIndex === 3 ? 0 : -1}
                  className="btn-tactile inline-flex items-center gap-1 rounded-xl border border-gold/25 bg-obsidian/75 px-3 py-1 text-xs font-medium text-gold-soft hover:border-gold/50"
                >
                  จัดการกระเป๋าเงินสด
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-gold/15 bg-obsidian/70 p-4">
                  <p className="text-[11px] text-ink-secondary">
                    เงินสดรวมทุกพอร์ต ({displayCurrency})
                  </p>
                  <p className="mt-1.5 text-xl font-bold text-ink-primary tabular-nums">
                    {formatCurrency(cashValueBase, displayCurrency)}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">พร้อมใช้งานทันที</p>
                </div>

                <div className="rounded-xl border border-gold/15 bg-obsidian/70 p-4">
                  <p className="text-[11px] text-ink-secondary">แยกตามสกุลเงิน (THB / USD)</p>
                  <p className="mt-1.5 text-sm font-semibold text-ink-primary tabular-nums">
                    THB: {formatCurrency(cashThb, "THB")}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-gold-soft tabular-nums">
                    USD: {formatCurrency(cashUsd, "USD")}
                  </p>
                </div>

                <div className="rounded-xl border border-gold/25 bg-prussian/35 p-4">
                  <p className="text-[11px] text-gold-soft">เรตแลกเปลี่ยนสด (USD/THB)</p>
                  <p className="mt-1.5 text-xl font-bold text-ink-primary tabular-nums">
                    ฿{usdToThb.toFixed(2)}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
                    {lastPriceFetchAt
                      ? `อัปเดต ${new Date(lastPriceFetchAt).toLocaleTimeString("th-TH", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}`
                      : "อัตราแลกเปลี่ยนล่าสุด"}
                  </p>
                </div>
              </div>
            </div>

            {/* SLIDE 5: Annual Goals & YTD Dividends */}
            <div
              role="tabpanel"
              aria-hidden={activeIndex !== 4}
              aria-label={SLIDE_META[4].title}
              className="w-full shrink-0 space-y-4 pr-0.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-gold" />
                  <p className="text-xs font-semibold tracking-wide text-gold-soft uppercase">
                    {SLIDE_META[4].title}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/settings"
                    tabIndex={activeIndex === 4 ? 0 : -1}
                    className="text-xs font-medium text-ink-secondary hover:text-gold-soft"
                  >
                    ตั้งเป้าหมาย
                  </Link>
                  <span className="text-gold/30">•</span>
                  <Link
                    href="/dividends"
                    tabIndex={activeIndex === 4 ? 0 : -1}
                    className="inline-flex items-center gap-1 text-xs font-medium text-gold-soft hover:underline"
                  >
                    ศูนย์ปันผล
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-gold/15 bg-obsidian/70 p-4">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-secondary">เป้าเงินลงทุนเพิ่มปีนี้</span>
                      <span className="font-semibold text-gold-soft tabular-nums">
                        {hasInvGoal ? `${invGoalPct.toFixed(1)}%` : "ยังไม่กำหนด"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-ink-primary tabular-nums">
                      {formatCurrency(ytdNetInvested, displayCurrency)}
                      {hasInvGoal ? (
                        <span className="ml-1 text-xs font-normal text-ink-muted">
                          / {formatCurrency(annualInvestmentGoal, displayCurrency)}
                        </span>
                      ) : null}
                    </p>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-elevated">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-gold to-gold-soft transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ width: `${invGoalPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-secondary">เป้ามูลค่าสินทรัพย์รวม</span>
                      <span className="font-semibold text-emerald-profit tabular-nums">
                        {hasWealthGoal ? `${wealthGoalPct.toFixed(1)}%` : "ยังไม่กำหนด"}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-elevated">
                      <div
                        className="h-full rounded-full bg-emerald-profit transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ width: `${wealthGoalPct}%` }}
                      />
                    </div>
                  </div>

                  {!hasInvGoal && !hasWealthGoal ? (
                    <Link
                      href="/settings"
                      tabIndex={activeIndex === 4 ? 0 : -1}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-gold-soft hover:underline"
                    >
                      ไปตั้งเป้าหมายรายปีในหน้าตั้งค่า →
                    </Link>
                  ) : null}
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-gold/15 bg-obsidian/70 p-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-ink-secondary">
                      <Coins className="h-4 w-4 text-gold" />
                      <span>ปันผลรับจริงสุทธิปี {new Date().getFullYear()} (YTD Actual)</span>
                    </div>
                    <p className="mt-2 text-2xl font-bold text-emerald-profit tabular-nums">
                      +▲ {formatCurrency(ytdNetDividendsBase, displayCurrency)}
                    </p>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      ยอดรับจริงหลังหักภาษี ณ ที่จ่าย (แยกจากประมาณการ)
                    </p>
                  </div>
                  <Link
                    href="/dividends"
                    tabIndex={activeIndex === 4 ? 0 : -1}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-gold-soft hover:underline"
                  >
                    ดูปฏิทินและประวัติปันผลทั้งหมด
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Indicator Pills with Live 7s Auto-Slide Progress Fill */}
        <div className="flex items-center justify-center gap-2 pt-1">
          {SLIDE_META.map((slide, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={`dot-${slide.id}`}
                type="button"
                aria-label={`ไปยังสไลด์ ${idx + 1}: ${slide.shortLabel}`}
                onClick={() => setActiveIndex(idx)}
                className={`relative h-2 overflow-hidden rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  active ? "w-10 bg-gold/25" : "w-2 bg-gold/25 hover:bg-gold/50"
                }`}
              >
                {active ? (
                  <span
                    key={`progress-${activeIndex}-${isAutoPlaying ? "play" : "pause"}`}
                    aria-hidden="true"
                    className="absolute inset-0 origin-left rounded-full bg-gradient-to-r from-gold to-gold-soft"
                    style={
                      isAutoPlaying
                        ? { animation: `wi-fill-x ${AUTO_SLIDE_MS}ms linear forwards` }
                        : { transform: "scaleX(1)" }
                    }
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

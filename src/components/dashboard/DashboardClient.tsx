"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Wallet,
  ArrowUpRight,
  Calendar,
  Layers,
  Eye,
  EyeOff,
  Radio,
  Plus,
} from "lucide-react";
import {
  buildMarketPriceMap,
  computeTWRSeries,
  computeWealthSummary,
  convertCurrency,
  formatCurrency,
  formatPercent,
  getSignIndicator,
  toNum,
  type AssetRow,
  type CashAccountRow,
  type ManualValuationRow,
  type MarketPriceRow,
  type PortfolioRow,
  type TransactionRow,
} from "@/lib/finance";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { useToast } from "@/components/ui/ToastProvider";
import { EmptyState } from "@/components/ui/StateViews";
import { AssetLogo } from "@/components/ui/AssetLogo";
import {
  PortfolioChart,
  type BenchmarkSeriesPoint,
  type PortfolioChartPoint,
} from "@/components/charts/PortfolioChart";
import type { ChartTimeframe } from "@/components/charts/AssetPriceChart";
import { MonthlyBarChart, type MonthlyMetricPoint } from "@/components/charts/MonthlyBarChart";
import { AllocationDonut, type AllocationSlice } from "@/components/charts/AllocationDonut";
import { GoalProgressCard } from "@/components/dashboard/GoalProgressCard";
import { ForecastPanel } from "@/components/dashboard/ForecastPanel";
import type { CurrencyCode } from "@/types/database";

export interface DashboardInitialData {
  profile: {
    display_name: string;
    base_currency: CurrencyCode;
    timezone: string;
    price_refresh_minutes: 5 | 15 | 60;
    annual_investment_goal: number | null;
    annual_wealth_goal: number | null;
    show_goal_card: boolean;
  };
  portfolios: PortfolioRow[];
  cashAccounts: CashAccountRow[];
  assets: AssetRow[];
  transactions: TransactionRow[];
  manualValuations: ManualValuationRow[];
  marketPrices: MarketPriceRow[];
  supabaseConfigured: boolean;
}

const ASSET_CLASS_LABELS: Record<string, string> = {
  us_stock: "หุ้นสหรัฐฯ (US Stocks)",
  us_etf: "กองทุน ETF (US ETFs)",
  gold_bar: "ทองคำแท่ง",
  gold_ornament: "ทองรูปพรรณ",
  silver: "เงิน (Silver)",
  manual_asset: "สินทรัพย์ประเมินเอง",
};

const TX_TYPE_LABELS: Record<string, string> = {
  deposit: "ฝากเงิน",
  withdrawal: "ถอนเงิน",
  internal_transfer: "โอนภายใน",
  fx_exchange: "แลกเงิน FX",
  buy: "ซื้อ",
  sell: "ขาย",
  dividend: "ปันผล",
  fee: "ค่าธรรมเนียม",
  tax: "ภาษี",
  stock_split: "แตกพาร์",
  stock_bonus: "หุ้นปันผล",
  asset_transfer: "โอนสินทรัพย์",
};

function formatThaiMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const months = [
    "ม.ค.",
    "ก.พ.",
    "มี.ค.",
    "เม.ย.",
    "พ.ค.",
    "มิ.ย.",
    "ก.ค.",
    "ส.ค.",
    "ก.ย.",
    "ต.ค.",
    "พ.ย.",
    "ธ.ค.",
  ];
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  const shortYear = String((Number(y) + 543) % 100).padStart(2, "0");
  return `${months[idx]} ${shortYear}`;
}

export function DashboardClient({ initialData }: { initialData: DashboardInitialData }) {
  const { showToast } = useToast();
  const { profile, portfolios, cashAccounts, assets, transactions, manualValuations } =
    initialData;

  const [marketPrices, setMarketPrices] = useState<MarketPriceRow[]>(initialData.marketPrices);
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [lastPriceFetchAt, setLastPriceFetchAt] = useState<string | null>(() => {
    if (initialData.marketPrices.length === 0) return null;
    return initialData.marketPrices.reduce(
      (latest, row) => (row.fetched_at > latest ? row.fetched_at : latest),
      initialData.marketPrices[0].fetched_at
    );
  });
  const [priceSourcesSummary, setPriceSourcesSummary] = useState<string>(() => {
    const providers = Array.from(new Set(initialData.marketPrices.map((p) => p.provider)));
    return providers.length > 0 ? providers.join(", ") : "ยังไม่มีราคาล่าสุด";
  });

  const [includeHiddenOptions, setIncludeHiddenOptions] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>(profile.base_currency);
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("6M");

  // Hydration-safe restore of user's preferred Dashboard display currency
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("wealth_investor_display_currency");
      if (saved === "THB" || saved === "USD") {
        setDisplayCurrency(saved);
      }
    } catch {
      // Ignore storage access errors in restricted environments
    }
  }, []);

  const handleCurrencyToggle = useCallback((next: CurrencyCode) => {
    setDisplayCurrency(next);
    try {
      window.localStorage.setItem("wealth_investor_display_currency", next);
    } catch {
      // Ignore storage access errors
    }
  }, []);
  const [sp500History, setSp500History] = useState<BenchmarkSeriesPoint[]>([]);
  const [nasdaqHistory, setNasdaqHistory] = useState<BenchmarkSeriesPoint[]>([]);
  const [loadingBenchmarks, setLoadingBenchmarks] = useState(false);

  const hasAnyData =
    portfolios.length > 0 ||
    transactions.length > 0 ||
    cashAccounts.length > 0 ||
    manualValuations.length > 0;

  // Realtime Sync across devices
  const { isConnected } = useRealtimeSync({
    enabled: initialData.supabaseConfigured,
    debounceMs: 700,
  });

  // Sync updated SSR market prices when router.refresh() fires
  useEffect(() => {
    setMarketPrices(initialData.marketPrices);
  }, [initialData.marketPrices]);

  // Refresh market prices via /api/market/prices
  const refreshPrices = useCallback(
    async (force = false, silent = false) => {
      if (!initialData.supabaseConfigured) return;
      setRefreshingPrices(true);
      try {
        const res = await fetch("/api/market/prices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force }),
        });
        if (!res.ok) {
          if (!silent) {
            showToast({
              variant: "warning",
              title: "ไม่สามารถอัปเดตราคาตลาดได้",
              description: "ระบบจะแสดงราคาล่าสุดที่บันทึกไว้แทน",
            });
          }
          return;
        }
        const json = await res.json();
        if (Array.isArray(json.list)) {
          const updated: MarketPriceRow[] = json.list.map(
            (q: {
              symbol: string;
              provider: "finnhub" | "yahoo" | "gta_th";
              price: number;
              previousClose: number | null;
              currency: CurrencyCode;
              asOf: string;
              fetchedAt: string;
              isDelayed: boolean;
              status: "ok" | "stale" | "error";
              errorMessage: string | null;
            }) => ({
              id: q.symbol,
              symbol: q.symbol,
              provider: q.provider,
              price: String(q.price),
              previous_close: q.previousClose !== null ? String(q.previousClose) : null,
              currency: q.currency,
              as_of: q.asOf,
              fetched_at: q.fetchedAt,
              is_delayed: q.isDelayed,
              status: q.status,
              error_message: q.errorMessage,
            })
          );
          if (updated.length > 0) {
            setMarketPrices(updated);
            const providers = Array.from(new Set(updated.map((u) => u.provider)));
            setPriceSourcesSummary(providers.join(", "));
          }
        }
        if (json.fetchedAt) {
          setLastPriceFetchAt(json.fetchedAt);
        }
        if (!silent) {
          showToast({
            variant: "success",
            title: "อัปเดตราคาตลาดล่าสุดแล้ว",
            description: "คำนวณมูลค่าพอร์ตและอัตราแลกเปลี่ยน USD/THB ใหม่เรียบร้อย",
          });
        }
      } catch {
        if (!silent) {
          showToast({
            variant: "error",
            title: "เชื่อมต่อบริการราคาตลาดไม่สำเร็จ",
            description: "กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่",
          });
        }
      } finally {
        setRefreshingPrices(false);
      }
    },
    [initialData.supabaseConfigured, showToast]
  );

  // Auto-refresh on open + interval (5 / 15 / 60 min)
  const didInitialFetch = useRef(false);
  useEffect(() => {
    if (!initialData.supabaseConfigured || !hasAnyData) return;
    if (!didInitialFetch.current) {
      didInitialFetch.current = true;
      void refreshPrices(false, true);
    }
    const intervalMs = profile.price_refresh_minutes * 60 * 1000;
    const timer = window.setInterval(() => {
      void refreshPrices(false, true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [initialData.supabaseConfigured, hasAnyData, profile.price_refresh_minutes, refreshPrices]);

  // Fetch S&P 500 & Nasdaq benchmark series when timeframe changes
  useEffect(() => {
    if (!initialData.supabaseConfigured || !hasAnyData) return;
    let cancelled = false;
    async function loadBenchmarks() {
      setLoadingBenchmarks(true);
      try {
        const [spRes, ndxRes] = await Promise.all([
          fetch(`/api/market/history?symbol=${encodeURIComponent("^GSPC")}&timeframe=${timeframe}`),
          fetch(`/api/market/history?symbol=${encodeURIComponent("^IXIC")}&timeframe=${timeframe}`),
        ]);
        if (!cancelled && spRes.ok) {
          const spJson = await spRes.json();
          if (Array.isArray(spJson.bars)) {
            setSp500History(
              spJson.bars.map((b: { time: string; close: number }) => ({
                date: b.time,
                close: b.close,
              }))
            );
          }
        }
        if (!cancelled && ndxRes.ok) {
          const ndxJson = await ndxRes.json();
          if (Array.isArray(ndxJson.bars)) {
            setNasdaqHistory(
              ndxJson.bars.map((b: { time: string; close: number }) => ({
                date: b.time,
                close: b.close,
              }))
            );
          }
        }
      } catch {
        // Silently degrade if benchmark history unavailable
      } finally {
        if (!cancelled) setLoadingBenchmarks(false);
      }
    }
    void loadBenchmarks();
    return () => {
      cancelled = true;
    };
  }, [initialData.supabaseConfigured, hasAnyData, timeframe]);

  // Build market price lookup & FX rate
  const priceMap = useMemo(() => buildMarketPriceMap(marketPrices), [marketPrices]);
  const usdToThb = useMemo(() => {
    const fx = priceMap["USDTHB=X"]?.price;
    return fx && fx > 0 ? fx : 34.5;
  }, [priceMap]);

  const hiddenOptionsPortfolios = useMemo(
    () =>
      portfolios.filter(
        (p) => !p.is_archived && p.portfolio_type === "options_lightweight" && !p.include_in_dashboard
      ),
    [portfolios]
  );

  // Core Wealth Summary from @/lib/finance (memoized on displayCurrency for instant THB/USD toggle)
  const wealth = useMemo(
    () =>
      computeWealthSummary({
        portfolios,
        cashAccounts,
        assets,
        transactions,
        manualValuations,
        marketPrices: priceMap,
        baseCurrency: displayCurrency,
        usdToThb,
        respectDashboardToggle: !includeHiddenOptions,
      }),
    [
      portfolios,
      cashAccounts,
      assets,
      transactions,
      manualValuations,
      priceMap,
      displayCurrency,
      usdToThb,
      includeHiddenOptions,
    ]
  );

  // Convert stored annual goals (saved in profile.base_currency) to displayCurrency if toggled
  const displayAnnualInvestmentGoal = useMemo(() => {
    if (profile.annual_investment_goal === null) return null;
    return convertCurrency(
      profile.annual_investment_goal,
      profile.base_currency,
      displayCurrency,
      usdToThb
    );
  }, [profile.annual_investment_goal, profile.base_currency, displayCurrency, usdToThb]);

  const displayAnnualWealthGoal = useMemo(() => {
    if (profile.annual_wealth_goal === null) return null;
    return convertCurrency(
      profile.annual_wealth_goal,
      profile.base_currency,
      displayCurrency,
      usdToThb
    );
  }, [profile.annual_wealth_goal, profile.base_currency, displayCurrency, usdToThb]);

  const includedPortfolioIds = useMemo(
    () => new Set(wealth.portfolios.map((p) => p.portfolioId)),
    [wealth.portfolios]
  );

  const activeTransactions = useMemo(
    () =>
      transactions.filter(
        (tx) => !tx.is_deleted && includedPortfolioIds.has(tx.portfolio_id)
      ),
    [transactions, includedPortfolioIds]
  );

  // Build historical Portfolio Value & TWR series from chronological ledger events + current mark-to-market
  const portfolioChartPoints = useMemo<PortfolioChartPoint[]>(() => {
    if (activeTransactions.length === 0 && wealth.totalAssetsValue <= 0) return [];

    const byDate = new Map<string, { externalFlow: number; realizedAndDiv: number }>();
    const sortedTxs = [...activeTransactions].sort((a, b) =>
      a.trade_date.localeCompare(b.trade_date)
    );

    for (const tx of sortedTxs) {
      const fx =
        tx.currency === displayCurrency
          ? 1
          : displayCurrency === profile.base_currency && toNum(tx.fx_rate_to_base, 0) > 0
            ? toNum(tx.fx_rate_to_base, 0)
            : tx.currency === "USD" && displayCurrency === "THB"
              ? usdToThb
              : 1 / usdToThb;

      const cur = byDate.get(tx.trade_date) ?? { externalFlow: 0, realizedAndDiv: 0 };
      if (tx.tx_type === "deposit") {
        cur.externalFlow += toNum(tx.net_amount, toNum(tx.gross_amount, 0)) * fx;
      } else if (tx.tx_type === "withdrawal") {
        cur.externalFlow -= toNum(tx.net_amount, toNum(tx.gross_amount, 0)) * fx;
      } else if (tx.tx_type === "dividend") {
        cur.realizedAndDiv += toNum(tx.net_amount, toNum(tx.gross_amount, 0)) * fx;
      }
      byDate.set(tx.trade_date, cur);
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    if (!byDate.has(todayIso)) {
      byDate.set(todayIso, { externalFlow: 0, realizedAndDiv: 0 });
    }

    const dates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
    let cumulativeInvested = 0;
    let cumulativeGain = 0;

    const twrInputs: { date: string; totalValue: number; externalCashFlow: number }[] = [];
    const rawPoints: { date: string; totalValue: number; netInvested: number }[] = [];

    for (let i = 0; i < dates.length; i += 1) {
      const date = dates[i];
      const delta = byDate.get(date)!;
      cumulativeInvested += delta.externalFlow;
      cumulativeGain += delta.realizedAndDiv;

      const isLast = i === dates.length - 1;
      const estimatedValue = isLast
        ? wealth.totalAssetsValue
        : Math.max(0, cumulativeInvested + cumulativeGain);

      twrInputs.push({
        date,
        totalValue: estimatedValue,
        externalCashFlow: delta.externalFlow,
      });
      rawPoints.push({
        date,
        totalValue: estimatedValue,
        netInvested: Math.max(0, isLast ? wealth.netInvestedCapital : cumulativeInvested),
      });
    }

    const twrSeries = computeTWRSeries(twrInputs);
    return rawPoints.map((pt, idx) => ({
      date: pt.date,
      totalValue: pt.totalValue,
      netInvested: pt.netInvested,
      twrPercent: twrSeries[idx]?.cumulativeTwrPercent ?? 0,
    }));
  }, [activeTransactions, wealth.totalAssetsValue, wealth.netInvestedCapital, profile.base_currency, displayCurrency, usdToThb]);

  // Monthly Investment vs Profit bar series
  const monthlySeries = useMemo<MonthlyMetricPoint[]>(() => {
    const map = new Map<string, { netInvested: number; profitLoss: number; dividends: number }>();

    for (const tx of activeTransactions) {
      const monthKey = tx.trade_date.slice(0, 7);
      const entry = map.get(monthKey) ?? { netInvested: 0, profitLoss: 0, dividends: 0 };
      const fx =
        tx.currency === displayCurrency
          ? 1
          : displayCurrency === profile.base_currency && toNum(tx.fx_rate_to_base, 0) > 0
            ? toNum(tx.fx_rate_to_base, 0)
            : tx.currency === "USD" && displayCurrency === "THB"
              ? usdToThb
              : 1 / usdToThb;

      const netAmt = toNum(tx.net_amount, toNum(tx.gross_amount, 0)) * fx;
      if (tx.tx_type === "deposit") {
        entry.netInvested += netAmt;
      } else if (tx.tx_type === "withdrawal") {
        entry.netInvested -= netAmt;
      } else if (tx.tx_type === "dividend") {
        entry.dividends += netAmt;
        entry.profitLoss += netAmt;
      }
      map.set(monthKey, entry);
    }

    // Attribute current unrealized + realized P/L delta to current month if active
    const currentMonth = new Date().toISOString().slice(0, 7);
    if (map.size > 0 || wealth.totalProfitBase !== 0) {
      const cur = map.get(currentMonth) ?? { netInvested: 0, profitLoss: 0, dividends: 0 };
      cur.profitLoss = wealth.unrealizedPlBase + wealth.realizedPlBase + cur.dividends;
      map.set(currentMonth, cur);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, val]) => ({
        monthKey,
        label: formatThaiMonth(monthKey),
        netInvested: val.netInvested,
        profitLoss: val.profitLoss,
        dividends: val.dividends,
      }));
  }, [activeTransactions, profile.base_currency, displayCurrency, usdToThb, wealth.unrealizedPlBase, wealth.realizedPlBase, wealth.totalProfitBase]);

  // YTD Net Invested for GoalProgressCard
  const ytdNetInvested = useMemo(() => {
    const yearPrefix = `${new Date().getFullYear()}-`;
    let sum = 0;
    for (const tx of activeTransactions) {
      if (!tx.trade_date.startsWith(yearPrefix)) continue;
      const amt = convertCurrency(
        toNum(tx.net_amount, toNum(tx.gross_amount, 0)),
        tx.currency,
        displayCurrency,
        usdToThb
      );
      if (tx.tx_type === "deposit") sum += amt;
      if (tx.tx_type === "withdrawal") sum -= amt;
    }
    return Math.max(0, sum);
  }, [activeTransactions, displayCurrency, usdToThb]);

  // Allocation Donut slices by Asset Class + Cash
  const allocationSlices = useMemo<AllocationSlice[]>(() => {
    const classTotals = new Map<string, number>();
    for (const pos of wealth.allPositions) {
      if (pos.marketValueBase <= 0) continue;
      const key = pos.assetClass;
      classTotals.set(key, (classTotals.get(key) ?? 0) + pos.marketValueBase);
    }
    if (wealth.manualValuationBase > 0) {
      classTotals.set(
        "manual_asset",
        (classTotals.get("manual_asset") ?? 0) + wealth.manualValuationBase
      );
    }

    const slices: AllocationSlice[] = Array.from(classTotals.entries()).map(([cls, value]) => ({
      id: cls,
      label: ASSET_CLASS_LABELS[cls] ?? cls,
      value,
    }));

    if (wealth.cashValueBase > 0) {
      slices.push({
        id: "cash",
        label: "เงินสดและเงินไว้ช้อน",
        sublabel: `THB + USD`,
        value: wealth.cashValueBase,
        color: "#64748B",
      });
    }
    return slices;
  }, [wealth.allPositions, wealth.manualValuationBase, wealth.cashValueBase]);

  // Best & Worst performers
  const { bestPerformers, worstPerformers } = useMemo(() => {
    const active = wealth.allPositions.filter(
      (p) => p.quantity > 0 && p.unrealizedPlPercent !== null
    );
    const sorted = [...active].sort(
      (a, b) => (b.unrealizedPlPercent ?? 0) - (a.unrealizedPlPercent ?? 0)
    );
    return {
      bestPerformers: sorted.filter((p) => (p.unrealizedPlPercent ?? 0) >= 0).slice(0, 3),
      worstPerformers: sorted
        .filter((p) => (p.unrealizedPlPercent ?? 0) < 0)
        .reverse()
        .slice(0, 3),
    };
  }, [wealth.allPositions]);

  // Recent Transactions (latest 6)
  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const portfolioById = useMemo(() => new Map(portfolios.map((p) => [p.id, p])), [portfolios]);

  const recentTransactions = useMemo(
    () =>
      [...activeTransactions]
        .sort((a, b) => b.trade_date.localeCompare(a.trade_date) || b.executed_at.localeCompare(a.executed_at))
        .slice(0, 6),
    [activeTransactions]
  );

  // Recent Dividends preview
  const recentDividends = useMemo(
    () =>
      activeTransactions
        .filter((tx) => tx.tx_type === "dividend")
        .sort((a, b) => b.trade_date.localeCompare(a.trade_date))
        .slice(0, 4),
    [activeTransactions]
  );

  // Empty State for brand-new user with zero data
  if (!hasAnyData) {
    return (
      <div className="space-y-6">
        <section className="surface-card relative overflow-hidden rounded-2xl p-6">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-prussian/45 via-transparent to-gold/10" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium tracking-wide text-gold-soft uppercase">
                Wealth Overview • {profile.base_currency}
              </p>
              <p className="text-3xl font-semibold tracking-tight text-ink-primary tabular-nums">
                {formatCurrency(0, profile.base_currency)}
              </p>
              <p className="text-xs text-ink-secondary">
                บัญชีใหม่เริ่มต้นแบบว่างสะอาด ไม่มีข้อมูลตัวอย่างตกค้าง
              </p>
            </div>
            <Link
              href="/portfolios"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-4 py-2.5 text-sm font-semibold text-obsidian shadow-sm transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              สร้างพอร์ตแรกของคุณ
            </Link>
          </div>
        </section>

        <EmptyState
          badge="เริ่มต้นใช้งาน Wealth Investor"
          title="ยังไม่มีพอร์ตหรือรายการธุรกรรมในบัญชีนี้"
          description="เริ่มสร้างพอร์ตลงทุน (เช่น Zero1, Zero2 หรือพอร์ตทองคำ) เปิดกระเป๋าเงินสด THB/USD และบันทึกธุรกรรมแรกของคุณ กราฟและตัวชี้วัดทั้งหมดจะคำนวณจากบัญชีธุรกรรมจริงโดยอัตโนมัติ"
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/portfolios"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-4 py-2 text-sm font-semibold text-obsidian transition-opacity hover:opacity-90"
              >
                ไปที่หน้าพอร์ตลงทุน
              </Link>
              <Link
                href="/settings"
                className="inline-flex items-center gap-2 rounded-xl border border-gold/25 bg-obsidian/80 px-4 py-2 text-sm font-medium text-ink-primary transition-colors hover:border-gold/50"
              >
                ตั้งค่าสกุลเงินและเป้าหมาย
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const totalPlSign = getSignIndicator(wealth.totalProfitBase);
  const todayPlSign = getSignIndicator(wealth.todayPlBase);

  return (
    <div className="space-y-6">
      {/* Top Status & Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/15 bg-slate-surface/90 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-ink-secondary">
            <Radio
              className={`h-3.5 w-3.5 ${
                isConnected ? "text-emerald-profit" : "text-ink-muted"
              }`}
            />
            <span>{isConnected ? "Realtime Sync เชื่อมต่อแล้ว" : "โหมดปกติ"}</span>
          </span>
          <span className="hidden text-gold/30 sm:inline">•</span>
          <span className="text-ink-secondary tabular-nums">
            USD/THB: <strong className="text-gold-soft">{usdToThb.toFixed(2)}</strong>
          </span>
          <span className="hidden text-gold/30 sm:inline">•</span>
          <span className="text-ink-muted">
            แหล่งราคา: <span className="text-ink-secondary">{priceSourcesSummary}</span>
            {lastPriceFetchAt
              ? ` (${new Date(lastPriceFetchAt).toLocaleTimeString("th-TH", {
                  hour: "2-digit",
                  minute: "2-digit",
                })})`
              : ""}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* THB / USD Display Currency Segmented Toggle */}
          <div
            role="group"
            aria-label="เลือกสกุลเงินแสดงผลบน Dashboard"
            className="inline-flex rounded-xl border border-gold/25 bg-obsidian/85 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => handleCurrencyToggle("THB")}
              aria-pressed={displayCurrency === "THB"}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                displayCurrency === "THB"
                  ? "bg-gradient-to-r from-gold to-gold-soft text-obsidian shadow-xs"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              THB (฿)
            </button>
            <button
              type="button"
              onClick={() => handleCurrencyToggle("USD")}
              aria-pressed={displayCurrency === "USD"}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                displayCurrency === "USD"
                  ? "bg-gradient-to-r from-gold to-gold-soft text-obsidian shadow-xs"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              USD ($)
            </button>
          </div>

          {hiddenOptionsPortfolios.length > 0 ? (
            <button
              type="button"
              onClick={() => setIncludeHiddenOptions((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                includeHiddenOptions
                  ? "border-gold/50 bg-gold/15 text-gold-soft"
                  : "border-gold/20 bg-obsidian/70 text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {includeHiddenOptions ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              <span>
                {includeHiddenOptions
                  ? `กำลังรวม Options (${hiddenOptionsPortfolios.length})`
                  : `แยก Options ออก (${hiddenOptionsPortfolios.length})`}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void refreshPrices(true, false)}
            disabled={refreshingPrices}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gold/30 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold-soft transition-colors hover:bg-gold/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingPrices ? "animate-spin" : ""}`} />
            <span>{refreshingPrices ? "กำลังอัปเดต..." : "อัปเดตราคา"}</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Total Assets Value */}
        <div className="surface-card relative overflow-hidden rounded-2xl p-5">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-prussian/35 via-transparent to-gold/10" />
          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-gold-soft">มูลค่าสินทรัพย์รวม (Total Assets)</p>
              <span className="rounded-md border border-gold/25 bg-obsidian/70 px-1.5 py-0.5 text-[10px] font-semibold text-gold-soft">
                {displayCurrency}
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
              {formatCurrency(wealth.totalAssetsValue, displayCurrency)}
            </p>
            <p className="mt-2 text-xs text-ink-secondary tabular-nums">
              ลงทุน {formatCurrency(wealth.holdingsValueBase + wealth.manualValuationBase, displayCurrency)} • เงินสด{" "}
              {formatCurrency(wealth.cashValueBase, displayCurrency)}
            </p>
          </div>
        </div>

        {/* Net Invested Capital */}
        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-ink-secondary">เงินลงทุนสุทธิ (Net Invested)</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-ink-primary tabular-nums">
            {formatCurrency(wealth.netInvestedCapital, displayCurrency)}
          </p>
          <p className="mt-2 text-xs text-ink-muted tabular-nums">
            ฝากรวม {formatCurrency(wealth.totalDepositsBase, displayCurrency)} • ถอน{" "}
            {formatCurrency(wealth.totalWithdrawalsBase, displayCurrency)}
          </p>
        </div>

        {/* Total Return & Simple Return % */}
        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink-secondary">ผลตอบแทนรวม (Simple Return)</p>
            <span className={`text-xs font-semibold tabular-nums ${totalPlSign.textClass}`}>
              {totalPlSign.symbol}{" "}
              {wealth.simpleReturnPercent !== null
                ? formatPercent(Math.abs(wealth.simpleReturnPercent))
                : "N/A"}
            </span>
          </div>
          <p className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${totalPlSign.textClass}`}>
            {totalPlSign.symbol}{" "}
            {formatCurrency(Math.abs(wealth.totalProfitBase), displayCurrency)}
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            ไม่นับเงินฝาก/ถอน และไม่นับปันผลซ้ำ
          </p>
        </div>

        {/* Today P/L & Cash Summary */}
        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink-secondary">กำไร/ขาดทุนวันนี้ (Today P/L)</p>
            <Wallet className="h-4 w-4 text-gold" />
          </div>
          <p className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${todayPlSign.textClass}`}>
            {todayPlSign.symbol}{" "}
            {formatCurrency(Math.abs(wealth.todayPlBase), displayCurrency)}
          </p>
          <p className="mt-2 text-xs text-ink-secondary tabular-nums">
            เงินไว้ช้อน: {formatCurrency(wealth.cash.dipReserveBase, displayCurrency)}
          </p>
        </div>
      </div>

      {/* Explicit P/L Attribution Strip (Realized / Unrealized / Net Dividends / FX P/L) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Realized P/L (ขายจริง)", value: wealth.realizedPlBase },
          { label: "Unrealized P/L (ราคาตลาด)", value: wealth.unrealizedPlBase },
          { label: "Net Dividends (ปันผลสุทธิ)", value: wealth.netDividendsBase },
          { label: "FX P/L (ผลต่างค่าเงิน)", value: wealth.fxPlBase },
        ].map((item) => {
          const ind = getSignIndicator(item.value);
          return (
            <div
              key={item.label}
              className="rounded-xl border border-gold/15 bg-slate-surface/80 px-4 py-3"
            >
              <p className="text-[11px] font-medium text-ink-secondary">{item.label}</p>
              <p className={`mt-1 text-base font-semibold tabular-nums ${ind.textClass}`}>
                {ind.symbol} {formatCurrency(Math.abs(item.value), displayCurrency)}
              </p>
            </div>
          );
        })}
      </div>

      {/* Cash Breakdown Strip */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-gold">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">สรุปเงินสดคงเหลือทุกบัญชี</h3>
            <p className="text-xs text-ink-secondary tabular-nums">
              THB: {formatCurrency(wealth.cash.totalThb, "THB")} • USD:{" "}
              {formatCurrency(wealth.cash.totalUsd, "USD")} • เงินไว้ช้อน:{" "}
              {formatCurrency(wealth.cash.dipReserveBase, displayCurrency)}
            </p>
          </div>
        </div>
        <Link
          href="/cash"
          className="inline-flex items-center gap-1 rounded-xl border border-gold/25 bg-obsidian/70 px-3 py-1.5 text-xs font-medium text-gold-soft transition-colors hover:border-gold/50"
        >
          จัดการกระเป๋าเงินสด
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Main Portfolio Chart (Value & TWR % vs S&P 500 / Nasdaq) */}
      <PortfolioChart
        points={portfolioChartPoints}
        sp500History={sp500History}
        nasdaqHistory={nasdaqHistory}
        currency={displayCurrency}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        loadingBenchmarks={loadingBenchmarks}
      />

      {/* Secondary Charts: Monthly Investment/PL + Allocation Donut */}
      <div className="grid gap-6 lg:grid-cols-2">
        <MonthlyBarChart data={monthlySeries} currency={displayCurrency} />
        <AllocationDonut slices={allocationSlices} currency={displayCurrency} />
      </div>

      {/* Collapsible Annual Goal Progress Card */}
      {profile.show_goal_card ? (
        <GoalProgressCard
          baseCurrency={displayCurrency}
          ytdNetInvested={ytdNetInvested}
          totalAssetsValue={wealth.totalAssetsValue}
          annualInvestmentGoal={displayAnnualInvestmentGoal}
          annualWealthGoal={displayAnnualWealthGoal}
          defaultOpen={true}
        />
      ) : null}

      {/* Best & Worst Performers + Portfolios Overview */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Best / Worst Performers */}
        <section className="surface-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-ink-primary">สินทรัพย์เด่น &amp; สินทรัพย์ด้อย</h3>
              <p className="text-xs text-ink-secondary">เรียงตาม Unrealized Return (%)</p>
            </div>
            <Link
              href="/assets"
              className="text-xs font-medium text-gold-soft hover:underline"
            >
              ดูทั้งหมด
            </Link>
          </div>

          {bestPerformers.length === 0 && worstPerformers.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gold/15 bg-obsidian/40 py-8 text-center text-xs text-ink-secondary">
              ยังไม่มีสินทรัพย์ที่ถือครองสำหรับจัดอันดับ
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-profit">
                  <TrendingUp className="h-3.5 w-3.5" /> เด่นสุด (Top Gainers)
                </p>
                {bestPerformers.length === 0 ? (
                  <p className="text-xs text-ink-muted">ยังไม่มีรายการที่เป็นบวก</p>
                ) : (
                  bestPerformers.map((pos) => (
                    <Link
                      key={`${pos.portfolioId}-${pos.assetId}`}
                      href={`/assets/${pos.assetId}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-gold/10 bg-obsidian/60 px-3 py-2 transition-colors hover:border-gold/35"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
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
                          <p className="truncate text-[11px] text-ink-muted">{pos.name}</p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-xs font-semibold text-emerald-profit">
                          +▲ {formatPercent(Math.abs(pos.unrealizedPlPercent ?? 0))}
                        </p>
                        <p className="text-[11px] text-ink-secondary">
                          {formatCurrency(pos.marketValueBase, displayCurrency)}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <p className="inline-flex items-center gap-1 text-xs font-semibold text-crimson-loss">
                  <TrendingDown className="h-3.5 w-3.5" /> อ่อนสุด (Top Losers)
                </p>
                {worstPerformers.length === 0 ? (
                  <p className="text-xs text-ink-muted">ไม่มีรายการที่ขาดทุนในขณะนี้</p>
                ) : (
                  worstPerformers.map((pos) => (
                    <Link
                      key={`${pos.portfolioId}-${pos.assetId}`}
                      href={`/assets/${pos.assetId}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-gold/10 bg-obsidian/60 px-3 py-2 transition-colors hover:border-gold/35"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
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
                          <p className="truncate text-[11px] text-ink-muted">{pos.name}</p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-xs font-semibold text-crimson-loss">
                          -▼ {formatPercent(Math.abs(pos.unrealizedPlPercent ?? 0))}
                        </p>
                        <p className="text-[11px] text-ink-secondary">
                          {formatCurrency(pos.marketValueBase, displayCurrency)}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          )}
        </section>

        {/* Dividend Calendar Preview & Portfolios List */}
        <section className="surface-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-gold" />
              <div>
                <h3 className="text-base font-semibold text-ink-primary">ปันผลล่าสุด &amp; พอร์ตทั้งหมด</h3>
                <p className="text-xs text-ink-secondary">
                  ปันผลสุทธิสะสม {formatCurrency(wealth.netDividendsBase, displayCurrency)}
                </p>
              </div>
            </div>
            <Link
              href="/dividends"
              className="text-xs font-medium text-gold-soft hover:underline"
            >
              ศูนย์ปันผล
            </Link>
          </div>

          {recentDividends.length > 0 ? (
            <div className="space-y-2">
              {recentDividends.map((div) => {
                const asset = div.asset_id ? assetById.get(div.asset_id) : null;
                return (
                  <div
                    key={div.id}
                    className="flex items-center justify-between rounded-xl border border-gold/10 bg-obsidian/60 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink-primary">
                        {asset ? asset.symbol : "ปันผล"}
                      </p>
                      <p className="text-[11px] text-ink-muted">{div.trade_date}</p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-emerald-profit">
                        +▲ {formatCurrency(toNum(div.net_amount, 0), div.currency)}
                      </p>
                      {toNum(div.withholding_tax, 0) > 0 ? (
                        <p className="text-[10px] text-ink-muted">
                          หักภาษี {formatCurrency(toNum(div.withholding_tax, 0), div.currency)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-medium text-ink-secondary">สรุปรายพอร์ต ({wealth.portfolios.length})</p>
              {wealth.portfolios.slice(0, 4).map((p) => {
                const ind = getSignIndicator(p.totalProfitBase);
                const portfolioRow = portfolioById.get(p.portfolioId);
                return (
                  <Link
                    key={p.portfolioId}
                    href={`/portfolios/${p.portfolioId}`}
                    className="flex items-center justify-between rounded-xl border border-gold/10 bg-obsidian/60 px-3 py-2 text-xs transition-colors hover:border-gold/35"
                  >
                    <div className="flex items-center gap-2">
                      {portfolioRow?.icon ? (
                        <span className="text-base leading-none" aria-hidden="true">
                          {portfolioRow.icon}
                        </span>
                      ) : (
                        <Layers className="h-3.5 w-3.5 text-gold" />
                      )}
                      <span className="font-semibold text-ink-primary">{p.name}</span>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-ink-primary">
                        {formatCurrency(p.totalAssetsValue, displayCurrency)}
                      </p>
                      <p className={`text-[11px] ${ind.textClass}`}>
                        {ind.symbol} {formatCurrency(Math.abs(p.totalProfitBase), displayCurrency)}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Transactions (linked to source) */}
      <section className="surface-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink-primary">รายการธุรกรรมล่าสุด</h3>
            <p className="text-xs text-ink-secondary">
              ทุกตัวเลขบน Dashboard เชื่อมกลับไปตรวจสอบรายการต้นทางได้ทันที
            </p>
          </div>
          <Link
            href="/transactions"
            className="inline-flex items-center gap-1 text-xs font-medium text-gold-soft hover:underline"
          >
            ดูธุรกรรมทั้งหมด
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentTransactions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gold/15 bg-obsidian/40 py-8 text-center text-xs text-ink-secondary">
            ยังไม่มีรายการธุรกรรม
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-gold/10 text-ink-muted">
                  <th className="pb-2.5 font-medium">วันที่</th>
                  <th className="pb-2.5 font-medium">ประเภท</th>
                  <th className="pb-2.5 font-medium">พอร์ต / สินทรัพย์</th>
                  <th className="pb-2.5 text-right font-medium">ยอดสุทธิ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/10">
                {recentTransactions.map((tx) => {
                  const asset = tx.asset_id ? assetById.get(tx.asset_id) : null;
                  const portfolio = portfolioById.get(tx.portfolio_id);
                  return (
                    <tr key={tx.id} className="hover:bg-obsidian/40">
                      <td className="py-2.5 text-ink-secondary tabular-nums">{tx.trade_date}</td>
                      <td className="py-2.5">
                        <span className="rounded-md border border-gold/20 bg-obsidian/80 px-2 py-0.5 font-medium text-gold-soft">
                          {TX_TYPE_LABELS[tx.tx_type] ?? tx.tx_type}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2">
                          {portfolio ? (
                            <Link
                              href={`/portfolios/${portfolio.id}`}
                              className="font-medium text-ink-primary hover:text-gold-soft"
                            >
                              {portfolio.name}
                            </Link>
                          ) : null}
                          {asset ? (
                            <Link
                              href={`/assets/${asset.id}`}
                              className="inline-flex items-center gap-1.5 rounded bg-prussian/50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-primary hover:text-gold-soft"
                            >
                              <AssetLogo
                                symbol={asset.symbol}
                                assetClass={asset.asset_class}
                                logoUrl={asset.logo_url}
                                size="sm"
                                className="h-4 w-4 rounded"
                              />
                              <span>{asset.symbol}</span>
                            </Link>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-semibold text-ink-primary tabular-nums">
                        {formatCurrency(toNum(tx.net_amount, toNum(tx.gross_amount, 0)), tx.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Forecast Panel (Clearly separated as Projection) */}
      <ForecastPanel
        currentTotalValue={wealth.totalAssetsValue}
        baseCurrency={displayCurrency}
        defaultMonthlyContribution={
          displayAnnualInvestmentGoal
            ? Math.round(displayAnnualInvestmentGoal / 12)
            : displayCurrency === "USD"
              ? 300
              : 10000
        }
      />
    </div>
  );
}

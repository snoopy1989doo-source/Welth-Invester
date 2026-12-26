"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Coins,
  PiggyBank,
  Plus,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import type { AssetClass, CurrencyCode, PriceProvider, WeightUnit } from "@/types/database";
import {
  formatCurrency,
  formatPercent,
  formatQuantity,
  getSignIndicator,
  type AssetRow,
  type PositionSummary,
} from "@/lib/finance";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import { createAssetAction } from "@/app/(app)/assets/actions";

interface AssetsClientProps {
  assets: AssetRow[];
  positionsByAsset: Record<string, PositionSummary>;
  baseCurrency: CurrencyCode;
  isConfigured: boolean;
}

const ASSET_CLASS_META: Record<
  AssetClass,
  {
    label: string;
    defaultCurrency: CurrencyCode;
    defaultProvider: PriceProvider;
    isPrecious: boolean;
  }
> = {
  us_stock: {
    label: "หุ้นสหรัฐฯ (US Stock)",
    defaultCurrency: "USD",
    defaultProvider: "finnhub",
    isPrecious: false,
  },
  us_etf: {
    label: "US ETF",
    defaultCurrency: "USD",
    defaultProvider: "finnhub",
    isPrecious: false,
  },
  gold_bar: {
    label: "ทองคำแท่ง (Gold Bar)",
    defaultCurrency: "THB",
    defaultProvider: "gta_th",
    isPrecious: true,
  },
  gold_ornament: {
    label: "ทองคำรูปพรรณ (Ornament)",
    defaultCurrency: "THB",
    defaultProvider: "gta_th",
    isPrecious: true,
  },
  silver: {
    label: "แร่เงิน (Silver)",
    defaultCurrency: "THB",
    defaultProvider: "yahoo",
    isPrecious: true,
  },
  manual_asset: {
    label: "สินทรัพย์ประเมินเอง (Manual)",
    defaultCurrency: "THB",
    defaultProvider: "manual",
    isPrecious: false,
  },
};

export function AssetsClient({
  assets,
  positionsByAsset,
  baseCurrency,
  isConfigured,
}: AssetsClientProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<AssetClass | "all">("all");
  const [modalOpen, setModalOpen] = useState(false);

  // Create Asset Form
  const [symbol, setSymbol] = useState("");
  const [name, setName] = useState("");
  const [assetClass, setAssetClass] = useState<AssetClass>("us_stock");
  const [exchange, setExchange] = useState("NASDAQ");
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [priceProvider, setPriceProvider] = useState<PriceProvider>("finnhub");
  const [purity, setPurity] = useState("0.965");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("baht_gold");
  const [logoUrl, setLogoUrl] = useState("");

  function handleAssetClassChange(next: AssetClass) {
    setAssetClass(next);
    const meta = ASSET_CLASS_META[next];
    setCurrency(meta.defaultCurrency);
    setPriceProvider(meta.defaultProvider);
    if (next === "us_stock" || next === "us_etf") {
      setExchange("NASDAQ");
    } else if (next === "gold_bar" || next === "gold_ornament") {
      setExchange("GTA");
      setPurity("0.965");
      setWeightUnit("baht_gold");
    } else if (next === "silver") {
      setExchange("SPOT");
      setPurity("0.999");
      setWeightUnit("troy_oz");
    } else {
      setExchange("");
    }
  }

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (a.is_archived) return false;
      if (classFilter !== "all" && a.asset_class !== classFilter) return false;
      if (!q) return true;
      return (
        a.symbol.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.exchange ?? "").toLowerCase().includes(q)
      );
    });
  }, [assets, classFilter, search]);

  function handleCreateAsset(e: React.FormEvent) {
    e.preventDefault();
    const isPrecious = ASSET_CLASS_META[assetClass].isPrecious;

    startTransition(async () => {
      const res = await createAssetAction({
        symbol,
        name,
        asset_class: assetClass,
        exchange: exchange || null,
        currency,
        logo_url: logoUrl || null,
        purity: isPrecious ? Number(purity) : null,
        weight_unit: isPrecious ? weightUnit : null,
        price_provider: priceProvider,
      });
      if (!res.ok) {
        showToast({ variant: "error", title: res.message });
        return;
      }
      showToast({ variant: "success", title: res.message });
      setSymbol("");
      setName("");
      setLogoUrl("");
      setModalOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            สินทรัพย์ทั้งหมด (Assets)
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            รองรับหุ้นสหรัฐฯ / ETF เศษหุ้น 8 ตำแหน่ง ทองคำแท่ง-รูปพรรณ แร่เงิน และสินทรัพย์ประเมินเอง
          </p>
        </div>
        <button
          type="button"
          disabled={!isConfigured}
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          เพิ่มสินทรัพย์
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อหรือสัญลักษณ์ เช่น AAPL, VOO, GOLD965..."
            className="w-full rounded-xl border border-gold/20 bg-slate-surface py-2.5 pr-3.5 pl-10 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "ทั้งหมด" },
              { id: "us_stock", label: "หุ้น US" },
              { id: "us_etf", label: "ETF" },
              { id: "gold_bar", label: "ทองแท่ง" },
              { id: "gold_ornament", label: "ทองรูปพรรณ" },
              { id: "silver", label: "แร่เงิน" },
              { id: "manual_asset", label: "ประเมินเอง" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setClassFilter(tab.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                classFilter === tab.id
                  ? "bg-gold text-obsidian font-semibold"
                  : "border border-gold/15 bg-slate-surface text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredAssets.length === 0 ? (
        <EmptyState
          badge={isConfigured ? "คลังสินทรัพย์" : "รอเชื่อมต่อฐานข้อมูล"}
          title={assets.length === 0 ? "ยังไม่มีรายการสินทรัพย์" : "ไม่พบสินทรัพย์ตามเงื่อนไขที่ค้นหา"}
          description={
            assets.length === 0
              ? "เพิ่มสินทรัพย์ที่คุณติดตามหรือถือครอง เช่น AAPL, NVDA, VOO, ทองคำแท่ง 96.5% หรือกองทุนสำรองเลี้ยงชีพ (PVD)"
              : "ลองเปลี่ยนคำค้นหาหรือเลือกหมวดสินทรัพย์อื่น"
          }
          action={
            isConfigured && assets.length === 0 ? (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-soft"
              >
                <Plus className="h-4 w-4" />
                เพิ่มสินทรัพย์แรก
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredAssets.map((asset) => {
            const pos = positionsByAsset[asset.id];
            const sign = getSignIndicator(pos?.unrealizedPlBase ?? 0);
            const meta = ASSET_CLASS_META[asset.asset_class];
            const Icon = meta.isPrecious
              ? Coins
              : asset.asset_class === "manual_asset"
                ? PiggyBank
                : TrendingUp;

            return (
              <Link
                key={asset.id}
                href={`/assets/${asset.id}`}
                className="surface-card group flex flex-col justify-between rounded-2xl p-4 transition-colors hover:border-gold/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {asset.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.logo_url}
                          alt={asset.symbol}
                          className="h-10 w-10 shrink-0 rounded-xl border border-gold/20 bg-obsidian object-contain p-1"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-xs font-bold text-gold-soft">
                          {asset.symbol.slice(0, 4)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="truncate text-base font-semibold text-ink-primary group-hover:text-gold-soft">
                            {asset.symbol}
                          </h2>
                          {asset.exchange ? (
                            <span className="rounded bg-slate-elevated px-1.5 py-0.5 text-[10px] text-ink-muted">
                              {asset.exchange}
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-ink-secondary">{asset.name}</p>
                      </div>
                    </div>
                    <Icon className="h-4 w-4 shrink-0 text-gold/70" />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-obsidian/60 p-3 text-xs tabular-nums">
                    <div>
                      <p className="text-ink-muted">จำนวนที่ถือ</p>
                      <p className="mt-0.5 font-semibold text-ink-primary">
                        {pos ? formatQuantity(pos.quantity) : "0"}
                        {asset.weight_unit ? ` ${asset.weight_unit}` : ""}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        ต้นทุนเฉลี่ย:{" "}
                        {pos && pos.avgCostNative > 0
                          ? formatCurrency(pos.avgCostNative, asset.currency)
                          : "—"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-ink-muted">มูลค่า ({baseCurrency})</p>
                      <p className="mt-0.5 font-semibold text-ink-primary">
                        {formatCurrency(pos?.marketValueBase ?? 0, baseCurrency)}
                      </p>
                      <p className={`mt-0.5 text-[11px] font-medium ${sign.textClass}`}>
                        {pos && pos.totalCostNative > 0
                          ? `${sign.symbol ? `${sign.symbol} ` : ""}${formatPercent(pos.unrealizedPlPercent)}`
                          : "ยังไม่ถือครอง"}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-ink-muted">
                  <span>{meta.label}</span>
                  <span className="inline-flex items-center gap-0.5 text-gold-soft">
                    รายละเอียด <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Asset Modal */}
      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="เพิ่มสินทรัพย์ใหม่"
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-gold/15 pb-3">
              <h2 className="text-lg font-semibold text-ink-primary">เพิ่มสินทรัพย์ใหม่</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAsset} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    ประเภทสินทรัพย์
                  </label>
                  <select
                    value={assetClass}
                    onChange={(e) => handleAssetClassChange(e.target.value as AssetClass)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    {(Object.keys(ASSET_CLASS_META) as AssetClass[]).map((k) => (
                      <option key={k} value={k}>
                        {ASSET_CLASS_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    สกุลเงินหลัก
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    <option value="USD">USD</option>
                    <option value="THB">THB</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    สัญลักษณ์ (Symbol) <span className="text-crimson-loss">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value)}
                    placeholder="เช่น AAPL, VOO, GOLD965-BAR, PVD"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm uppercase text-ink-primary focus:border-gold/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    ตลาด / แหล่ง (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={exchange}
                    onChange={(e) => setExchange(e.target.value)}
                    placeholder="NASDAQ, NYSE, GTA"
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-primary">
                  ชื่อสินทรัพย์ <span className="text-crimson-loss">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น Apple Inc., ทองคำแท่ง 96.5%, กองทุนสำรองเลี้ยงชีพ"
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                />
              </div>

              {ASSET_CLASS_META[assetClass].isPrecious ? (
                <div className="grid gap-3 rounded-xl border border-gold/20 bg-obsidian/50 p-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-primary">
                      ความบริสุทธิ์ (Purity 0-1)
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      max="1"
                      value={purity}
                      onChange={(e) => setPurity(e.target.value)}
                      className="w-full rounded-lg border border-gold/20 bg-obsidian px-3 py-2 text-sm text-ink-primary tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-primary">
                      หน่วยน้ำหนัก
                    </label>
                    <select
                      value={weightUnit}
                      onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
                      className="w-full rounded-lg border border-gold/20 bg-obsidian px-3 py-2 text-sm text-ink-primary"
                    >
                      <option value="baht_gold">บาททองคำ (15.244g)</option>
                      <option value="gram">กรัม (Gram)</option>
                      <option value="troy_oz">ทรอยออนซ์ (Troy Oz)</option>
                    </select>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    ผู้ให้บริการราคา
                  </label>
                  <select
                    value={priceProvider}
                    onChange={(e) => setPriceProvider(e.target.value as PriceProvider)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    <option value="finnhub">Finnhub (US Stocks/ETF)</option>
                    <option value="yahoo">Yahoo Finance</option>
                    <option value="gta_th">สมาคมค้าทองคำ (GTA 96.5%)</option>
                    <option value="manual">ประเมินราคาเอง (Manual)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-primary">
                    URL โลโก้ (ไม่บังคับ)
                  </label>
                  <input
                    type="url"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-gold/20 px-4 py-2 text-xs font-medium text-ink-secondary"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-soft disabled:opacity-50"
                >
                  {isPending ? "กำลังบันทึก..." : "เพิ่มสินทรัพย์"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

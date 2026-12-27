"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  ChevronRight,
  Coins,
  Eye,
  EyeOff,
  FileBarChart2,
  GripVertical,
  Pencil,
  PiggyBank,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { CurrencyCode, PortfolioType } from "@/types/database";
import {
  formatCurrency,
  formatPercent,
  getSignIndicator,
  type PortfolioRow,
  type PortfolioSummary,
} from "@/lib/finance";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";
import {
  getRandomPortfolioIcon,
  PortfolioIconDisplay,
  PortfolioIconPicker,
} from "@/components/ui/PortfolioIconPicker";
import {
  createPortfolioAction,
  reorderPortfoliosAction,
  updatePortfolioAction,
} from "@/app/(app)/portfolios/actions";

interface PortfoliosClientProps {
  portfolios: PortfolioRow[];
  summaries: Record<string, PortfolioSummary>;
  baseCurrency: CurrencyCode;
  isConfigured: boolean;
}

const PORTFOLIO_TYPE_META: Record<
  PortfolioType,
  { label: string; description: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  investment: {
    label: "พอร์ตลงทุน (หุ้น/ETF)",
    description: "รองรับหุ้นสหรัฐฯ เศษหุ้น 8 ตำแหน่ง และกระเป๋าเงินสด THB/USD",
    Icon: Briefcase,
  },
  gold_precious: {
    label: "ทองคำ / โลหะมีค่า",
    description: "ทองคำแท่ง รูปพรรณ (แยกราคารับซื้อคืนกับค่ากำเหน็จ) และแร่เงิน",
    Icon: Coins,
  },
  manual_savings: {
    label: "ออมทรัพย์ / ประเมินมูลค่าเอง",
    description: "เงินฝากประจำ กอช. ประกันสังคม PVD บันทึกยอดตามวันประเมิน",
    Icon: PiggyBank,
  },
  options_lightweight: {
    label: "Options (Lightweight)",
    description: "ติดตามฝาก/ถอน และมูลค่าเป็นงวด แยกสวิตช์ Dashboard & ไตรมาสได้",
    Icon: Sparkles,
  },
};

export function PortfoliosClient({
  portfolios,
  summaries,
  baseCurrency,
  isConfigured,
}: PortfoliosClientProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [showArchived, setShowArchived] = useState(false);

  // Optimistic local portfolio order for smooth drag-and-drop & 1-tap reordering
  const [orderedPortfolios, setOrderedPortfolios] = useState<PortfolioRow[]>(portfolios);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  useEffect(() => {
    setOrderedPortfolios(portfolios);
  }, [portfolios]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PortfolioRow | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [icon, setIcon] = useState("📈");
  const [portfolioType, setPortfolioType] = useState<PortfolioType>("investment");
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>(baseCurrency);
  const [includeInDashboard, setIncludeInDashboard] = useState(true);
  const [includeInQuarterly, setIncludeInQuarterly] = useState(true);
  const [description, setDescription] = useState("");
  const [createDefaultWallet, setCreateDefaultWallet] = useState(true);

  const visiblePortfolios = orderedPortfolios.filter((p) =>
    showArchived ? true : !p.is_archived
  );
  const archivedCount = orderedPortfolios.filter((p) => p.is_archived).length;

  function persistNewOrder(nextList: PortfolioRow[], previousList: PortfolioRow[]) {
    setOrderedPortfolios(nextList);
    setIsSavingOrder(true);
    startTransition(async () => {
      const res = await reorderPortfoliosAction(nextList.map((p) => p.id));
      setIsSavingOrder(false);
      if (!res.ok) {
        setOrderedPortfolios(previousList);
        showToast({ variant: "error", title: res.message });
        return;
      }
      showToast({
        variant: "success",
        title: "บันทึกลำดับพอร์ตเรียบร้อยแล้ว",
        durationMs: 2200,
      });
      router.refresh();
    });
  }

  function handleMoveVisible(portfolioId: string, direction: -1 | 1) {
    const visibleIdx = visiblePortfolios.findIndex((p) => p.id === portfolioId);
    const targetVisibleIdx = visibleIdx + direction;
    if (visibleIdx < 0 || targetVisibleIdx < 0 || targetVisibleIdx >= visiblePortfolios.length) {
      return;
    }

    const targetId = visiblePortfolios[targetVisibleIdx].id;
    const prev = orderedPortfolios;
    const fromFullIdx = prev.findIndex((p) => p.id === portfolioId);
    const toFullIdx = prev.findIndex((p) => p.id === targetId);
    if (fromFullIdx < 0 || toFullIdx < 0) return;

    const next = [...prev];
    const [moved] = next.splice(fromFullIdx, 1);
    next.splice(toFullIdx, 0, moved);
    persistNewOrder(next, prev);
  }

  function handleDropOnCard(targetId: string) {
    const sourceId = draggedId;
    setDraggedId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;

    const prev = orderedPortfolios;
    const fromIdx = prev.findIndex((p) => p.id === sourceId);
    const toIdx = prev.findIndex((p) => p.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...prev];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    persistNewOrder(next, prev);
  }

  function openCreate() {
    setEditing(null);
    setConflictMsg(null);
    setName("");
    setIcon(getRandomPortfolioIcon());
    setPortfolioType("investment");
    setDefaultCurrency(baseCurrency);
    setIncludeInDashboard(true);
    setIncludeInQuarterly(true);
    setDescription("");
    setCreateDefaultWallet(true);
    setModalOpen(true);
  }

  function openEdit(portfolio: PortfolioRow) {
    setEditing(portfolio);
    setConflictMsg(null);
    setName(portfolio.name);
    setIcon(portfolio.icon ?? "📈");
    setPortfolioType(portfolio.portfolio_type);
    setDefaultCurrency(portfolio.default_currency);
    setIncludeInDashboard(portfolio.include_in_dashboard);
    setIncludeInQuarterly(portfolio.include_in_quarterly_snapshot);
    setDescription(portfolio.description ?? "");
    setModalOpen(true);
  }

  function handleTypeChange(nextType: PortfolioType) {
    setPortfolioType(nextType);
    if (!editing && nextType === "options_lightweight") {
      setIncludeInQuarterly(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setConflictMsg(null);

    startTransition(async () => {
      if (editing) {
        const res = await updatePortfolioAction({
          id: editing.id,
          name,
          icon: icon.trim() || null,
          portfolio_type: portfolioType,
          default_currency: defaultCurrency,
          include_in_dashboard: includeInDashboard,
          include_in_quarterly_snapshot: includeInQuarterly,
          description: description || null,
          version: editing.version,
        });
        if (!res.ok) {
          if (res.conflict) setConflictMsg(res.message);
          showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
          return;
        }
        showToast({ variant: "success", title: res.message });
        setModalOpen(false);
        router.refresh();
      } else {
        const res = await createPortfolioAction({
          name,
          icon: icon.trim() || null,
          portfolio_type: portfolioType,
          default_currency: defaultCurrency,
          include_in_dashboard: includeInDashboard,
          include_in_quarterly_snapshot: includeInQuarterly,
          description: description || null,
          create_default_wallet: createDefaultWallet,
        });
        if (!res.ok) {
          showToast({ variant: "error", title: res.message });
          return;
        }
        showToast({ variant: "success", title: res.message });
        setModalOpen(false);
        router.refresh();
      }
    });
  }

  function handleToggleArchive(portfolio: PortfolioRow) {
    startTransition(async () => {
      const res = await updatePortfolioAction({
        id: portfolio.id,
        name: portfolio.name,
        icon: portfolio.icon,
        portfolio_type: portfolio.portfolio_type,
        default_currency: portfolio.default_currency,
        include_in_dashboard: portfolio.include_in_dashboard,
        include_in_quarterly_snapshot: portfolio.include_in_quarterly_snapshot,
        description: portfolio.description,
        is_archived: !portfolio.is_archived,
        version: portfolio.version,
      });
      if (!res.ok) {
        showToast({ variant: res.conflict ? "warning" : "error", title: res.message });
        return;
      }
      showToast({
        variant: "success",
        title: portfolio.is_archived ? "กู้คืนพอร์ตเรียบร้อยแล้ว" : "เก็บพอร์ตเข้าคลังแล้ว",
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">พอร์ตการลงทุนทั้งหมด</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            จัดการหลายพอร์ต ลากการ์ดหรือกดปุ่มลูกศรเพื่อจัดลำดับการแสดงผล (ซิงค์ไปยังหน้า Dashboard ด้วย)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSavingOrder ? (
            <span className="rounded-xl border border-gold/25 bg-gold/10 px-3 py-1.5 text-xs text-gold-soft">
              กำลังบันทึกลำดับ...
            </span>
          ) : null}
          {archivedCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gold/20 bg-slate-surface px-3 py-2 text-xs font-medium text-ink-secondary hover:border-gold/40 hover:text-ink-primary"
            >
              <Archive className="h-3.5 w-3.5" />
              {showArchived ? "ซ่อนพอร์ตที่เก็บเข้าคลัง" : `แสดงคลัง (${archivedCount})`}
            </button>
          ) : null}
          <button
            type="button"
            disabled={!isConfigured}
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            สร้างพอร์ตใหม่
          </button>
        </div>
      </div>

      {visiblePortfolios.length === 0 ? (
        <EmptyState
          badge={isConfigured ? "เริ่มต้นใช้งาน" : "รอเชื่อมต่อฐานข้อมูล"}
          title="ยังไม่มีพอร์ตการลงทุน"
          description={
            isConfigured
              ? "สร้างพอร์ตแรกของคุณ (เช่น Zero1, Zero2, พอร์ตทองคำ หรือ Options Lightweight) เพื่อเริ่มบันทึกเงินสดและสินทรัพย์"
              : "กรุณาตั้งค่า Supabase ใน .env.local เพื่อเริ่มสร้างพอร์ตและบันทึกข้อมูลจริง"
          }
          action={
            isConfigured ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-soft"
              >
                <Plus className="h-4 w-4" />
                สร้างพอร์ตแรก
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visiblePortfolios.map((portfolio, idx) => {
            const summary = summaries[portfolio.id];
            const meta = PORTFOLIO_TYPE_META[portfolio.portfolio_type];
            const Icon = meta.Icon;
            const totalValue = summary?.totalAssetsValue ?? 0;
            const netInvested = summary?.netInvestedCapital ?? 0;
            const totalProfit = summary?.totalProfitBase ?? 0;
            const simpleRet = summary?.simpleReturnPercent ?? null;
            const sign = getSignIndicator(totalProfit);
            const isDraggingThis = draggedId === portfolio.id;
            const isDropTarget = dragOverId === portfolio.id && draggedId !== portfolio.id;
            const canReorder = visiblePortfolios.length > 1 && isConfigured;

            return (
              <div
                key={portfolio.id}
                draggable={canReorder}
                onDragStart={(e) => {
                  setDraggedId(portfolio.id);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", portfolio.id);
                }}
                onDragOver={(e) => {
                  if (!draggedId || draggedId === portfolio.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverId !== portfolio.id) setDragOverId(portfolio.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === portfolio.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnCard(portfolio.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`surface-card-interactive animate-fade-up flex flex-col justify-between rounded-2xl p-5 ${
                  portfolio.is_archived ? "opacity-65" : ""
                } ${canReorder ? "cursor-grab active:cursor-grabbing" : ""} ${
                  isDraggingThis ? "scale-[0.98] opacity-45 ring-1 ring-gold/40" : ""
                } ${
                  isDropTarget
                    ? "scale-[1.015] border-gold/80 ring-2 ring-gold/60 shadow-[0_0_24px_-6px_rgba(212,175,55,0.45)]"
                    : ""
                }`}
                style={{ animationDelay: `${Math.min(idx * 45, 220)}ms` }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {canReorder ? (
                        <span
                          title="ลากเพื่อสลับตำแหน่งการ์ดพอร์ต"
                          className="hidden shrink-0 text-ink-muted/70 transition-colors group-hover:text-gold sm:inline-flex"
                        >
                          <GripVertical className="h-4 w-4" />
                        </span>
                      ) : null}
                      <PortfolioIconDisplay
                        icon={portfolio.icon}
                        fallback={<Icon className="h-5 w-5" />}
                        size="lg"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="truncate text-base font-semibold text-ink-primary">
                            {portfolio.name}
                          </h2>
                          {portfolio.is_archived ? (
                            <span className="rounded-md bg-slate-elevated px-1.5 py-0.5 text-[10px] text-ink-muted">
                              เก็บเข้าคลัง
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-ink-secondary">{meta.label}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {canReorder ? (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0 || isSavingOrder}
                            onClick={() => handleMoveVisible(portfolio.id, -1)}
                            aria-label={`ย้ายพอร์ต ${portfolio.name} ไปก่อนหน้า`}
                            title="ย้ายไปก่อนหน้า"
                            className="btn-tactile rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-gold disabled:cursor-not-allowed disabled:opacity-25"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === visiblePortfolios.length - 1 || isSavingOrder}
                            onClick={() => handleMoveVisible(portfolio.id, 1)}
                            aria-label={`ย้ายพอร์ต ${portfolio.name} ไปถัดไป`}
                            title="ย้ายไปถัดไป"
                            className="btn-tactile rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-gold disabled:cursor-not-allowed disabled:opacity-25"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openEdit(portfolio)}
                        aria-label={`แก้ไขพอร์ต ${portfolio.name}`}
                        className="btn-tactile rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-gold"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleArchive(portfolio)}
                        aria-label={portfolio.is_archived ? "กู้คืนพอร์ต" : "เก็บพอร์ตเข้าคลัง"}
                        className="btn-tactile rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-ink-primary"
                      >
                        <Archive className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        portfolio.include_in_dashboard
                          ? "bg-emerald-profit/15 text-emerald-profit"
                          : "bg-slate-elevated text-ink-muted"
                      }`}
                    >
                      {portfolio.include_in_dashboard ? (
                        <Eye className="h-3 w-3" />
                      ) : (
                        <EyeOff className="h-3 w-3" />
                      )}
                      {portfolio.include_in_dashboard ? "รวมใน Dashboard" : "แยกจาก Dashboard"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        portfolio.include_in_quarterly_snapshot
                          ? "bg-gold/15 text-gold-soft"
                          : "bg-slate-elevated text-ink-muted"
                      }`}
                    >
                      <FileBarChart2 className="h-3 w-3" />
                      {portfolio.include_in_quarterly_snapshot
                        ? "รวมในไตรมาส"
                        : "แยกจากไตรมาส"}
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-obsidian/60 p-3.5">
                    <div>
                      <p className="text-[11px] text-ink-muted">มูลค่ารวม</p>
                      <p className="mt-0.5 text-lg font-semibold text-ink-primary tabular-nums">
                        {formatCurrency(totalValue, baseCurrency)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-ink-muted">กำไร/ขาดทุนรวม</p>
                      <p className={`mt-0.5 text-sm font-semibold tabular-nums ${sign.textClass}`}>
                        {sign.symbol ? `${sign.symbol} ` : ""}
                        {formatCurrency(Math.abs(totalProfit), baseCurrency)}
                      </p>
                      <p className={`text-[11px] tabular-nums ${sign.textClass}`}>
                        {formatPercent(simpleRet)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-ink-secondary tabular-nums">
                    <span>เงินลงทุนสุทธิ: {formatCurrency(netInvested, baseCurrency)}</span>
                    <span>
                      เงินสด: {formatCurrency(summary?.cashValueBase ?? 0, baseCurrency)}
                    </span>
                  </div>
                </div>

                <Link
                  href={`/portfolios/${portfolio.id}`}
                  className="mt-4 flex items-center justify-between rounded-xl border border-gold/15 bg-slate-elevated/60 px-3.5 py-2.5 text-xs font-medium text-gold-soft transition-colors hover:border-gold/40 hover:bg-slate-elevated"
                >
                  <span>ดูรายละเอียดพอร์ต ({summary?.positions.length ?? 0} สินทรัพย์)</span>
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editing ? "แก้ไขพอร์ต" : "สร้างพอร์ตใหม่"}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card animate-scale-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-gold/15 pb-3">
              <h2 className="text-lg font-semibold text-ink-primary">
                {editing ? `แก้ไขพอร์ต: ${editing.name}` : "สร้างพอร์ตการลงทุนใหม่"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-ink-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {conflictMsg ? (
              <div className="mt-4 rounded-xl border border-gold/50 bg-gold/10 p-3 text-xs text-gold-soft">
                {conflictMsg}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                  ชื่อพอร์ต <span className="text-crimson-loss">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น Zero1, Zero2, ทองคำสะสม, Options"
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
                />
              </div>

              <PortfolioIconPicker value={icon} onChange={setIcon} />

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                    ประเภทพอร์ต
                  </label>
                  <select
                    value={portfolioType}
                    onChange={(e) => handleTypeChange(e.target.value as PortfolioType)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    {(Object.keys(PORTFOLIO_TYPE_META) as PortfolioType[]).map((key) => (
                      <option key={key} value={key}>
                        {PORTFOLIO_TYPE_META[key].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                    สกุลเงินหลักของพอร์ต
                  </label>
                  <select
                    value={defaultCurrency}
                    onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none"
                  >
                    <option value="THB">THB (บาทไทย)</option>
                    <option value="USD">USD (ดอลลาร์สหรัฐ)</option>
                  </select>
                </div>
              </div>

              <p className="rounded-xl bg-obsidian/60 px-3 py-2 text-xs text-ink-secondary">
                {PORTFOLIO_TYPE_META[portfolioType].description}
              </p>

              <div className="space-y-2.5 rounded-xl border border-gold/15 bg-obsidian/50 p-3.5">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-ink-primary">รวมในภาพรวม Dashboard</p>
                    <p className="text-xs text-ink-muted">
                      ปิดได้หากต้องการแยกพอร์ตความเสี่ยงสูง (เช่น Options) ออกจากยอดรวมหลัก
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={includeInDashboard}
                    onChange={(e) => setIncludeInDashboard(e.target.checked)}
                    className="h-4 w-4 accent-gold"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-gold/10 pt-2.5">
                  <div>
                    <p className="text-sm font-medium text-ink-primary">
                      รวมใน Quarterly Snapshot (QInvestment.md)
                    </p>
                    <p className="text-xs text-ink-muted">
                      กำหนดให้พอร์ตนี้ถูกรวมในสรุปผลรายไตรมาสหรือไม่
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={includeInQuarterly}
                    onChange={(e) => setIncludeInQuarterly(e.target.checked)}
                    className="h-4 w-4 accent-gold"
                  />
                </label>
              </div>

              {!editing ? (
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={createDefaultWallet}
                    onChange={(e) => setCreateDefaultWallet(e.target.checked)}
                    className="h-4 w-4 accent-gold"
                  />
                  สร้างกระเป๋าเงินสดหลัก ({defaultCurrency}) ให้พอร์ตนี้อัตโนมัติ
                </label>
              ) : null}

              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-primary">
                  หมายเหตุ (ไม่บังคับ)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="เป้าหมายหรือกลยุทธ์ของพอร์ตนี้..."
                  className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-gold/20 px-4 py-2 text-sm font-medium text-ink-secondary hover:bg-slate-elevated"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-gold px-5 py-2 text-sm font-semibold text-obsidian hover:bg-gold-soft disabled:opacity-50"
                >
                  {isPending ? "กำลังบันทึก..." : editing ? "บันทึกการแก้ไข" : "สร้างพอร์ต"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

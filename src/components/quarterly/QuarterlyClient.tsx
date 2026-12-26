"use client";

import React, { useMemo, useState, useTransition } from "react";
import {
  Camera,
  Download,
  FileText,
  RefreshCw,
  TrendingUp,
  Eye,
  X,
} from "lucide-react";
import {
  formatCurrency,
  formatPercent,
  getSignIndicator,
  toNum,
} from "@/lib/finance";
import { useToast } from "@/components/ui/ToastProvider";
import { EmptyState } from "@/components/ui/StateViews";
import { createQuarterlySnapshotAction } from "@/app/(app)/quarterly/actions";
import { buildQInvestmentMarkdown } from "@/components/quarterly/qinvestment-markdown";
import type { CurrencyCode, Database } from "@/types/database";

type SnapshotRow = Database["public"]["Tables"]["quarterly_snapshots"]["Row"];

interface QuarterlyClientProps {
  snapshots: SnapshotRow[];
  baseCurrency: CurrencyCode;
  supabaseConfigured: boolean;
  excludedOptionsCount: number;
}

function getCurrentQuarterKey(): string {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `${now.getFullYear()}-Q${q}`;
}

function getQuarterOptions(): string[] {
  const now = new Date();
  const year = now.getFullYear();
  const options: string[] = [];
  for (let y = year; y >= year - 2; y -= 1) {
    for (let q = 4; q >= 1; q -= 1) {
      options.push(`${y}-Q${q}`);
    }
  }
  return options;
}

function getSnapshotMarkdown(snap: SnapshotRow): string {
  if (snap.markdown_report && snap.markdown_report.trim().length > 0) {
    return snap.markdown_report;
  }
  const totalAssets = toNum(snap.total_assets_value, 0);
  const netInvested = toNum(snap.net_invested_capital, 0);
  const realized = toNum(snap.realized_pl, 0);
  const unrealized = toNum(snap.unrealized_pl, 0);
  const dividends = toNum(snap.net_dividends, 0);
  const fxPl = toNum(snap.fx_pl, 0);
  const totalPl = realized + unrealized + dividends + fxPl;

  return buildQInvestmentMarkdown({
    periodKey: snap.period_key,
    snapshotDate: snap.snapshot_date,
    baseCurrency: snap.base_currency,
    fxUsdThb: toNum(snap.fx_usd_thb, 34.5),
    totalAssetsValue: totalAssets,
    netInvestedCapital: netInvested,
    realizedPl: realized,
    unrealizedPl: unrealized,
    netDividends: dividends,
    fxPl,
    simpleReturnPercent: netInvested > 0 ? (totalPl / netInvested) * 100 : 0,
    twrPercent: snap.twr_percent !== null ? toNum(snap.twr_percent, 0) : null,
    sp500ReturnPercent:
      snap.sp500_return_percent !== null ? toNum(snap.sp500_return_percent, 0) : null,
    nasdaqReturnPercent:
      snap.nasdaq_return_percent !== null ? toNum(snap.nasdaq_return_percent, 0) : null,
    portfolios: [],
    holdings: [],
  });
}

export function QuarterlyClient({
  snapshots,
  baseCurrency,
  supabaseConfigured,
  excludedOptionsCount,
}: QuarterlyClientProps) {
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [selectedPeriod, setSelectedPeriod] = useState<string>(getCurrentQuarterKey);
  const [previewSnapshot, setPreviewSnapshot] = useState<SnapshotRow | null>(null);

  const sortedAsc = useMemo(
    () => [...snapshots].sort((a, b) => a.period_key.localeCompare(b.period_key)),
    [snapshots]
  );

  const sortedDesc = useMemo(() => [...sortedAsc].reverse(), [sortedAsc]);

  // Q/Q and Y/Y calculations on latest snapshot
  const growthMetrics = useMemo(() => {
    if (sortedAsc.length === 0) {
      return { latest: null, qoqPct: null, qoqDiff: null, yoyPct: null, yoyDiff: null };
    }
    const latest = sortedAsc[sortedAsc.length - 1];
    const latestVal = toNum(latest.total_assets_value, 0);

    const prev = sortedAsc.length >= 2 ? sortedAsc[sortedAsc.length - 2] : null;
    const prevVal = prev ? toNum(prev.total_assets_value, 0) : 0;
    const qoqDiff = prev ? latestVal - prevVal : null;
    const qoqPct = prev && prevVal > 0 ? ((latestVal - prevVal) / prevVal) * 100 : null;

    const [yStr, qStr] = latest.period_key.split("-");
    const yoyKey = `${Number(yStr) - 1}-${qStr}`;
    const yoySnap = sortedAsc.find((s) => s.period_key === yoyKey) ?? null;
    const yoyVal = yoySnap ? toNum(yoySnap.total_assets_value, 0) : 0;
    const yoyDiff = yoySnap ? latestVal - yoyVal : null;
    const yoyPct = yoySnap && yoyVal > 0 ? ((latestVal - yoyVal) / yoyVal) * 100 : null;

    return { latest, qoqPct, qoqDiff, yoyPct, yoyDiff };
  }, [sortedAsc]);

  function handleCreateSnapshot() {
    startTransition(async () => {
      const isPast = selectedPeriod < getCurrentQuarterKey();
      const result = await createQuarterlySnapshotAction({
        periodKey: selectedPeriod,
        source: isPast ? "catchup" : "manual",
      });

      if (result.ok) {
        showToast({
          variant: "success",
          title: "บันทึก Quarterly Snapshot สำเร็จ",
          description: result.message,
        });
      } else {
        showToast({
          variant: "error",
          title: "ไม่สามารถสร้าง Snapshot ได้",
          description: result.message,
        });
      }
    });
  }

  function handleDownloadMarkdown(snap: SnapshotRow) {
    const md = getSnapshotMarkdown(snap);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `QInvestment_${snap.period_key}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast({
      variant: "success",
      title: `ดาวน์โหลด QInvestment_${snap.period_key}.md แล้ว`,
      description: "พร้อมวางใน Obsidian Vault (YAML frontmatter ครบถ้วน)",
    });
  }

  const maxSnapshotValue = useMemo(
    () => Math.max(...sortedAsc.map((s) => toNum(s.total_assets_value, 0)), 1),
    [sortedAsc]
  );

  return (
    <div className="space-y-6">
      {/* Header & Manual/Catch-up Snapshot Trigger */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-ink-primary">
            สรุปผลรายไตรมาส (Quarterly Snapshots)
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            เปรียบเทียบการเติบโต Q/Q, Y/Y บันทึกภาพถ่ายยอดแบบ Idempotent และส่งออก{" "}
            <code className="font-mono text-gold-soft">QInvestment.md</code> สำหรับ Obsidian
          </p>
          {excludedOptionsCount > 0 ? (
            <p className="mt-1 text-xs text-ink-muted">
              หมายเหตุ: มีพอร์ตความเสี่ยงสูง/Options {excludedOptionsCount} พอร์ตที่ตั้งค่าแยกออกจาก Snapshot หลัก
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="เลือกไตรมาสที่ต้องการสร้าง Snapshot"
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="rounded-xl border border-gold/25 bg-slate-surface px-3 py-2 text-xs font-semibold text-ink-primary focus:border-gold focus:outline-none"
          >
            {getQuarterOptions().map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreateSnapshot}
            disabled={isPending || !supabaseConfigured}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-4 py-2 text-xs font-semibold text-obsidian shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            <span>{isPending ? "กำลังบันทึก..." : "สร้าง Snapshot ไตรมาส"}</span>
          </button>
        </div>
      </div>

      {sortedAsc.length === 0 ? (
        <EmptyState
          badge="Idempotent Quarterly Snapshot"
          title="ยังไม่มีภาพถ่ายยอดรายไตรมาสในบัญชีนี้"
          description="กดปุ่ม 'สร้าง Snapshot ไตรมาส' ด้านบนเพื่อบันทึกภาพรวมพอร์ต ณ ปัจจุบัน (หรือย้อนหลังแบบ Catch-up) และดาวน์โหลดรายงาน QInvestment.md สำหรับ Obsidian"
        />
      ) : (
        <>
          {/* Q/Q and Y/Y Comparison KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="surface-card rounded-2xl p-5">
              <p className="text-xs font-medium text-gold-soft">
                Snapshot ล่าสุด ({growthMetrics.latest?.period_key})
              </p>
              <p className="mt-2 text-2xl font-bold text-ink-primary tabular-nums">
                {formatCurrency(
                  toNum(growthMetrics.latest?.total_assets_value, 0),
                  growthMetrics.latest?.base_currency ?? baseCurrency
                )}
              </p>
              <p className="mt-1.5 text-[11px] text-ink-secondary tabular-nums">
                เงินลงทุนสุทธิ{" "}
                {formatCurrency(
                  toNum(growthMetrics.latest?.net_invested_capital, 0),
                  growthMetrics.latest?.base_currency ?? baseCurrency
                )}
              </p>
            </div>

            <div className="surface-card rounded-2xl p-5">
              <p className="text-xs font-medium text-ink-secondary">
                การเติบโตเทียบไตรมาสก่อน (Q/Q Growth)
              </p>
              {growthMetrics.qoqPct !== null && growthMetrics.qoqDiff !== null ? (
                <>
                  <p
                    className={`mt-2 text-2xl font-bold tabular-nums ${
                      getSignIndicator(growthMetrics.qoqPct).textClass
                    }`}
                  >
                    {getSignIndicator(growthMetrics.qoqPct).symbol}{" "}
                    {formatPercent(Math.abs(growthMetrics.qoqPct))}
                  </p>
                  <p className="mt-1.5 text-[11px] text-ink-secondary tabular-nums">
                    เปลี่ยนแปลง{" "}
                    {formatCurrency(growthMetrics.qoqDiff, baseCurrency, { signed: true })}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-ink-muted">ต้องมีอย่างน้อย 2 ไตรมาสเพื่อเทียบ Q/Q</p>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5">
              <p className="text-xs font-medium text-ink-secondary">
                การเติบโตเทียบปีก่อน (Y/Y Growth)
              </p>
              {growthMetrics.yoyPct !== null && growthMetrics.yoyDiff !== null ? (
                <>
                  <p
                    className={`mt-2 text-2xl font-bold tabular-nums ${
                      getSignIndicator(growthMetrics.yoyPct).textClass
                    }`}
                  >
                    {getSignIndicator(growthMetrics.yoyPct).symbol}{" "}
                    {formatPercent(Math.abs(growthMetrics.yoyPct))}
                  </p>
                  <p className="mt-1.5 text-[11px] text-ink-secondary tabular-nums">
                    เปลี่ยนแปลง{" "}
                    {formatCurrency(growthMetrics.yoyDiff, baseCurrency, { signed: true })}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-ink-muted">รอข้อมูลไตรมาสเดียวกันของปีก่อน</p>
              )}
            </div>
          </div>

          {/* Quarterly Growth Visual Bar Timeline */}
          <section className="surface-card space-y-4 rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-gold" />
              <div>
                <h3 className="text-base font-semibold text-ink-primary">
                  แนวโน้มมูลค่าสินทรัพย์รายไตรมาส (Total Assets vs Net Invested)
                </h3>
                <p className="text-xs text-ink-secondary">
                  เปรียบเทียบมูลค่ารวมกับเงินลงทุนสุทธิในแต่ละไตรมาส
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {sortedAsc.map((snap) => {
                const total = toNum(snap.total_assets_value, 0);
                const invested = toNum(snap.net_invested_capital, 0);
                const totalPct = Math.max((total / maxSnapshotValue) * 100, 3);
                const investedPct = Math.max((invested / maxSnapshotValue) * 100, 2);

                return (
                  <div key={snap.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-semibold text-gold-soft">{snap.period_key}</span>
                      <span className="text-ink-primary">
                        {formatCurrency(total, snap.base_currency)}{" "}
                        <span className="text-ink-muted">
                          (ทุน {formatCurrency(invested, snap.base_currency)})
                        </span>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-obsidian/80">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-gold to-emerald-profit"
                          style={{ width: `${totalPct}%` }}
                        />
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-obsidian/60">
                        <div
                          className="h-full rounded-full bg-prussian"
                          style={{ width: `${investedPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Snapshots History Table with QInvestment.md Export */}
          <section className="surface-card space-y-4 rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-gold" />
              <div>
                <h3 className="text-base font-semibold text-ink-primary">
                  ประวัติ Quarterly Snapshots ({sortedDesc.length} ไตรมาส)
                </h3>
                <p className="text-xs text-ink-secondary">
                  ดาวน์โหลดไฟล์ QInvestment.md (Obsidian-ready) หรือเปิดดูตัวอย่างเนื้อหา
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-gold/10 text-ink-muted">
                    <th className="pb-2.5 font-medium">ไตรมาส</th>
                    <th className="pb-2.5 font-medium">วันที่บันทึก</th>
                    <th className="pb-2.5 text-right font-medium">มูลค่ารวม</th>
                    <th className="pb-2.5 text-right font-medium">เงินลงทุนสุทธิ</th>
                    <th className="pb-2.5 text-right font-medium">TWR %</th>
                    <th className="pb-2.5 font-medium">ที่มา</th>
                    <th className="pb-2.5 text-right font-medium">QInvestment.md</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gold/10 tabular-nums">
                  {sortedDesc.map((snap) => {
                    const twr = snap.twr_percent !== null ? toNum(snap.twr_percent, 0) : null;
                    const twrInd = getSignIndicator(twr ?? 0);
                    return (
                      <tr key={snap.id} className="hover:bg-obsidian/40">
                        <td className="py-3 font-semibold text-gold-soft">{snap.period_key}</td>
                        <td className="py-3 text-ink-secondary">{snap.snapshot_date}</td>
                        <td className="py-3 text-right font-semibold text-ink-primary">
                          {formatCurrency(toNum(snap.total_assets_value, 0), snap.base_currency)}
                        </td>
                        <td className="py-3 text-right text-ink-secondary">
                          {formatCurrency(toNum(snap.net_invested_capital, 0), snap.base_currency)}
                        </td>
                        <td className={`py-3 text-right font-semibold ${twrInd.textClass}`}>
                          {twr !== null ? `${twrInd.symbol} ${formatPercent(Math.abs(twr))}` : "—"}
                        </td>
                        <td className="py-3">
                          <span className="rounded-md border border-gold/20 bg-obsidian/80 px-2 py-0.5 text-[11px] text-ink-secondary uppercase">
                            {snap.source}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewSnapshot(snap)}
                              className="inline-flex items-center gap-1 rounded-lg border border-gold/20 bg-obsidian/70 px-2.5 py-1 text-[11px] text-ink-secondary transition-colors hover:border-gold/40 hover:text-ink-primary"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              ดูตัวอย่าง
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadMarkdown(snap)}
                              className="inline-flex items-center gap-1 rounded-lg border border-gold/30 bg-gold/10 px-2.5 py-1 text-[11px] font-semibold text-gold-soft transition-colors hover:bg-gold/20"
                            >
                              <Download className="h-3.5 w-3.5" />
                              QInvestment.md
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Markdown Preview Modal */}
      {previewSnapshot ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`ตัวอย่าง QInvestment_${previewSnapshot.period_key}.md`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
        >
          <div className="surface-card flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-gold/15 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-ink-primary">
                  QInvestment_{previewSnapshot.period_key}.md
                </h3>
                <p className="text-[11px] text-ink-secondary">
                  Obsidian-ready Markdown พร้อม YAML Frontmatter
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadMarkdown(previewSnapshot)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-gold to-gold-soft px-3 py-1.5 text-xs font-semibold text-obsidian"
                >
                  <Download className="h-3.5 w-3.5" />
                  ดาวน์โหลด
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSnapshot(null)}
                  aria-label="ปิดหน้าต่างตัวอย่าง"
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-ink-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto bg-obsidian/90 p-5 font-mono text-xs leading-relaxed text-ink-secondary">
              {getSnapshotMarkdown(previewSnapshot)}
            </pre>
          </div>
        </div>
      ) : null}
    </div>
  );
}

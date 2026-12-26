"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import {
  Save,
  RefreshCw,
  ShieldCheck,
  Download,
  Activity,
  History,
  Database as DatabaseIcon,
  Camera,
  Trash2,
} from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { DatePicker, getTodayIsoInTimezone } from "@/components/ui/DatePicker";
import { updateProfileSettingsAction } from "@/app/(app)/settings/actions";
import type { CurrencyCode, Database } from "@/types/database";

type AuditLogRow = Database["public"]["Tables"]["audit_logs"]["Row"];
type MarketPriceRow = Database["public"]["Tables"]["market_prices"]["Row"];

interface ProviderStatusItem {
  provider: "finnhub" | "yahoo" | "gta_th";
  configured: boolean;
  status: "ok" | "degraded" | "stale" | "error" | "unconfigured";
  lastFetchedAt: string | null;
  message?: string;
}

interface SettingsFormProps {
  initialValues: {
    display_name: string;
    avatar_url: string | null;
    base_currency: CurrencyCode;
    timezone: string;
    price_refresh_minutes: 5 | 15 | 60;
    annual_investment_goal: string;
    annual_wealth_goal: string;
    show_goal_card: boolean;
    version: number;
  };
  userEmail: string | null;
  supabaseConfigured: boolean;
  auditLogs?: AuditLogRow[];
  cachedPrices?: MarketPriceRow[];
}

const TIMEZONE_OPTIONS = [
  { value: "Asia/Bangkok", label: "Asia/Bangkok (GMT+7)" },
  { value: "America/New_York", label: "America/New_York (US Market)" },
  { value: "UTC", label: "UTC (GMT+0)" },
];

const PROVIDER_LABELS: Record<ProviderStatusItem["provider"], { name: string; scope: string }> = {
  finnhub: { name: "Finnhub Official API", scope: "ราคาหุ้น US & โลโก้บริษัท" },
  yahoo: { name: "Yahoo Finance Proxy", scope: "ประวัติราคา, FX USD/THB, S&P 500/Nasdaq" },
  gta_th: { name: "สมาคมค้าทองคำ (GTA)", scope: "ราคารับซื้อทองแท่ง/รูปพรรณ 96.5%" },
};

function statusBadgeClass(status: ProviderStatusItem["status"]): string {
  switch (status) {
    case "ok":
      return "border-emerald-profit/35 bg-emerald-profit/15 text-emerald-profit";
    case "stale":
    case "degraded":
      return "border-gold/35 bg-gold/15 text-gold-soft";
    case "error":
      return "border-crimson-loss/35 bg-crimson-loss/15 text-crimson-loss";
    default:
      return "border-gold/15 bg-obsidian/70 text-ink-muted";
  }
}

export function SettingsForm({
  initialValues,
  userEmail,
  supabaseConfigured,
  auditLogs = [],
  cachedPrices = [],
}: SettingsFormProps) {
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [displayName, setDisplayName] = useState(initialValues.display_name);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialValues.avatar_url);
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(initialValues.base_currency);
  const [timezone, setTimezone] = useState(initialValues.timezone);
  const [priceRefreshMinutes, setPriceRefreshMinutes] = useState<5 | 15 | 60>(
    initialValues.price_refresh_minutes
  );
  const [annualInvestmentGoal, setAnnualInvestmentGoal] = useState(
    initialValues.annual_investment_goal
  );
  const [annualWealthGoal, setAnnualWealthGoal] = useState(initialValues.annual_wealth_goal);
  const [showGoalCard, setShowGoalCard] = useState(initialValues.show_goal_card);
  const [version, setVersion] = useState(initialValues.version);
  const [sampleDate, setSampleDate] = useState(() =>
    getTodayIsoInTimezone(initialValues.timezone)
  );

  // Market provider status & manual refresh
  const initialProviders = useMemo<ProviderStatusItem[]>(() => {
    const providers: ProviderStatusItem["provider"][] = ["finnhub", "yahoo", "gta_th"];
    return providers.map((prov) => {
      const rows = cachedPrices.filter((p) => p.provider === prov);
      if (rows.length === 0) {
        return {
          provider: prov,
          configured: prov !== "finnhub",
          status: "unconfigured",
          lastFetchedAt: null,
          message: "ยังไม่มีข้อมูลราคาล่าสุดในแคช",
        };
      }
      const latest = rows[0];
      return {
        provider: prov,
        configured: true,
        status: latest.status,
        lastFetchedAt: latest.fetched_at,
        message: latest.error_message ?? `แคชล่าสุด ${rows.length} สัญลักษณ์`,
      };
    });
  }, [cachedPrices]);

  const [providers, setProviders] = useState<ProviderStatusItem[]>(initialProviders);
  const [refreshingMarket, setRefreshingMarket] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"json" | "csv" | null>(null);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  async function handleAvatarFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast({
        variant: "error",
        title: "ไฟล์ไม่ใช่รูปภาพ",
        description: "กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP)",
      });
      return;
    }

    setProcessingAvatar(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("read_error"));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("img_error"));
          img.onload = () => {
            const size = 160;
            const canvas = document.createElement("canvas");
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("canvas_error"));
              return;
            }

            // Center-crop to square
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

            // Try WebP first, then JPEG, keeping size < 45KB
            let encoded = canvas.toDataURL("image/webp", 0.82);
            if (!encoded.startsWith("data:image/webp") || encoded.length > 60_000) {
              encoded = canvas.toDataURL("image/jpeg", 0.8);
            }
            if (encoded.length > 60_000) {
              encoded = canvas.toDataURL("image/jpeg", 0.6);
            }
            resolve(encoded);
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });

      setAvatarUrl(dataUrl);
      showToast({
        variant: "info",
        title: "เตรียมรูปโปรไฟล์แล้ว",
        description: "กดปุ่ม 'บันทึกการตั้งค่า' เพื่อยืนยันการอัปเดตรูปโปรไฟล์",
      });
    } catch {
      showToast({
        variant: "error",
        title: "ไม่สามารถประมวลผลรูปภาพได้",
        description: "กรุณาลองเลือกรูปภาพอื่น",
      });
    } finally {
      setProcessingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await updateProfileSettingsAction({
        display_name: displayName,
        avatar_url: avatarUrl,
        base_currency: baseCurrency,
        timezone,
        price_refresh_minutes: priceRefreshMinutes,
        annual_investment_goal: annualInvestmentGoal,
        annual_wealth_goal: annualWealthGoal,
        show_goal_card: showGoalCard,
        version,
      });

      if (result.ok) {
        if (result.newVersion) {
          setVersion(result.newVersion);
        }
        showToast({
          variant: "success",
          title: "บันทึกการตั้งค่าสำเร็จ",
          description: result.message,
        });
      } else {
        showToast({
          variant: result.conflict ? "warning" : "error",
          title: result.conflict ? "ตรวจพบการแก้ไขชนกันข้ามอุปกรณ์" : "ไม่สามารถบันทึกได้",
          description: result.message,
        });
      }
    });
  }

  async function handleRefreshPricesNow() {
    if (!supabaseConfigured) return;
    setRefreshingMarket(true);
    try {
      const res = await fetch("/api/market/prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      if (!res.ok) {
        showToast({
          variant: "error",
          title: "ไม่สามารถดึงราคาตลาดได้",
          description: "กรุณาตรวจสอบการเชื่อมต่อหรือเข้าสู่ระบบอีกครั้ง",
        });
        return;
      }
      const json = await res.json();
      if (Array.isArray(json.providers)) {
        setProviders(json.providers);
      }
      showToast({
        variant: "success",
        title: "ดึงราคาตลาดล่าสุดเรียบร้อยแล้ว",
        description: `อัปเดตเมื่อ ${new Date(json.fetchedAt ?? Date.now()).toLocaleTimeString("th-TH")}`,
      });
    } catch {
      showToast({
        variant: "error",
        title: "เชื่อมต่อ API ราคาตลาดไม่สำเร็จ",
      });
    } finally {
      setRefreshingMarket(false);
    }
  }

  async function handleExport(format: "json" | "csv") {
    if (!supabaseConfigured) return;
    setExportingFormat(format);
    try {
      const res = await fetch(`/api/export?format=${format}`);
      if (!res.ok) {
        showToast({
          variant: "error",
          title: "ไม่สามารถส่งออกข้อมูลได้",
          description: "กรุณาตรวจสอบสิทธิ์การเข้าสู่ระบบ",
        });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const dateTag = new Date().toISOString().slice(0, 10);
      a.download = `wealth-investor-backup-${dateTag}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast({
        variant: "success",
        title: `ดาวน์โหลดไฟล์สำรอง (${format.toUpperCase()}) สำเร็จ`,
        description: "แนะนำให้เก็บไฟล์สำรองไว้นอกระบบอย่างสม่ำเสมอ",
      });
    } catch {
      showToast({
        variant: "error",
        title: "เกิดข้อผิดพลาดระหว่างส่งออกข้อมูล",
      });
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Profile, Currency & Annual Goal Settings */}
      <form onSubmit={handleSubmit} className="surface-card space-y-5 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/10 pb-4">
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              การตั้งค่าบัญชี สกุลเงินฐาน และเป้าหมายรายปี
            </h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {userEmail ? `บัญชีที่ใช้งาน: ${userEmail}` : "ยังไม่ได้เข้าสู่ระบบ (โหมดตั้งค่าเริ่มต้น)"}
            </p>
          </div>
          <span className="rounded-full border border-gold/20 bg-obsidian/70 px-2.5 py-1 text-[11px] text-ink-muted tabular-nums">
            v{version}
          </span>
        </div>

        {/* User Avatar Uploader */}
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-gold/15 bg-obsidian/60 p-4">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-gold/35 bg-gradient-to-br from-prussian to-obsidian text-lg font-bold text-gold-soft shadow-sm">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt={displayName || "รูปโปรไฟล์"}
                className="h-full w-full object-cover"
              />
            ) : (
              <span>{(displayName || userEmail || "W").trim().charAt(0).toUpperCase()}</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="text-sm font-medium text-ink-primary">รูปโปรไฟล์ (Avatar)</p>
              <p className="text-xs text-ink-secondary">
                เลือกจากแกลเลอรีหรือเครื่องของคุณ ระบบจะครอปและบีบอัดเป็น 160×160 อัตโนมัติ
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarFileChange}
                className="hidden"
                aria-label="อัปโหลดรูปโปรไฟล์"
              />
              <button
                type="button"
                disabled={processingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gold/30 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold-soft transition-colors hover:bg-gold/20 disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{processingAvatar ? "กำลังย่อรูป..." : "เลือกรูปโปรไฟล์"}</span>
              </button>
              {avatarUrl ? (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-crimson-loss/30 bg-crimson-loss/10 px-3 py-1.5 text-xs font-medium text-crimson-loss transition-colors hover:bg-crimson-loss/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>ลบรูป</span>
                </button>
              ) : null}
            </div>

            {/* Preset Old Money Luxury Avatars */}
            <div className="pt-1.5">
              <p className="mb-1.5 text-[11px] font-medium text-ink-muted">
                หรือเลือก Avatar สำเร็จรูปสไตล์ Old Money:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { src: "/images/avatars/lion.png", label: "สิงโตทอง" },
                  { src: "/images/avatars/owl.png", label: "นกฮูกทอง" },
                  { src: "/images/app-icon-192.png", label: "Wealth Crest" },
                ].map((preset) => {
                  const selected = avatarUrl === preset.src;
                  return (
                    <button
                      key={preset.src}
                      type="button"
                      onClick={() => setAvatarUrl(preset.src)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2 py-1 text-xs transition-colors ${
                        selected
                          ? "border-gold bg-gold/20 text-gold-soft ring-1 ring-gold/50"
                          : "border-gold/15 bg-slate-surface/80 text-ink-secondary hover:border-gold/40 hover:text-ink-primary"
                      }`}
                    >
                      <span className="h-6 w-6 overflow-hidden rounded-lg border border-gold/25">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={preset.src}
                          alt={preset.label}
                          className="h-full w-full object-cover"
                        />
                      </span>
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="display_name" className="block text-sm font-medium text-ink-primary">
              ชื่อแสดงผล
            </label>
            <input
              id="display_name"
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="base_currency" className="block text-sm font-medium text-ink-primary">
              สกุลเงินฐาน (Base Currency)
            </label>
            <select
              id="base_currency"
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
              className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
            >
              <option value="THB">THB — บาทไทย (แนะนำ)</option>
              <option value="USD">USD — ดอลลาร์สหรัฐฯ</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="timezone" className="block text-sm font-medium text-ink-primary">
              เขตเวลา (Timezone)
            </label>
            <select
              id="timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="price_refresh" className="block text-sm font-medium text-ink-primary">
              รอบอัปเดตราคาตลาดอัตโนมัติ
            </label>
            <select
              id="price_refresh"
              value={priceRefreshMinutes}
              onChange={(e) => setPriceRefreshMinutes(Number(e.target.value) as 5 | 15 | 60)}
              className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
            >
              <option value={5}>ทุก 5 นาที</option>
              <option value={15}>ทุก 15 นาที (ค่าเริ่มต้น)</option>
              <option value={60}>ทุก 60 นาที</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="annual_investment_goal"
              className="block text-sm font-medium text-ink-primary"
            >
              เป้าหมายเงินลงทุนเพิ่มรายปี ({baseCurrency})
            </label>
            <input
              id="annual_investment_goal"
              type="number"
              min={0}
              step="any"
              placeholder="เช่น 240000"
              value={annualInvestmentGoal}
              onChange={(e) => setAnnualInvestmentGoal(e.target.value)}
              className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="annual_wealth_goal"
              className="block text-sm font-medium text-ink-primary"
            >
              เป้าหมายมูลค่าสินทรัพย์รวม ({baseCurrency})
            </label>
            <input
              id="annual_wealth_goal"
              type="number"
              min={0}
              step="any"
              placeholder="เช่น 1000000"
              value={annualWealthGoal}
              onChange={(e) => setAnnualWealthGoal(e.target.value)}
              className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3.5 py-2.5 text-sm text-ink-primary tabular-nums focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-gold/15 bg-obsidian/60 p-3.5">
          <div>
            <p className="text-sm font-medium text-ink-primary">แสดงการ์ดเป้าหมายสะสมรายปี</p>
            <p className="text-xs text-ink-secondary">
              เปิดหรือพับเก็บการ์ดความคืบหน้าสู่เป้าหมายการลงทุนบนหน้า Dashboard
            </p>
          </div>
          <input
            type="checkbox"
            checked={showGoalCard}
            onChange={(e) => setShowGoalCard(e.target.checked)}
            className="h-5 w-5 accent-gold"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <ShieldCheck className="h-4 w-4 text-emerald-profit" />
            <span>บันทึกพร้อมตรวจสอบเวอร์ชัน (Optimistic Concurrency)</span>
          </div>

          <button
            type="submit"
            disabled={isPending || !supabaseConfigured}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-4 py-2.5 text-sm font-semibold text-obsidian shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>{isPending ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}</span>
          </button>
        </div>
      </form>

      {/* 2. Price Refresh Now & Market Provider Status Panel */}
      <section className="surface-card space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-gold">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                สถานะผู้ให้บริการราคาตลาด &amp; อัตราแลกเปลี่ยน
              </h2>
              <p className="text-xs text-ink-secondary">
                ดึงราคาผ่าน Server Proxy เท่านั้น ไม่มี Secret API Key ในฝั่งเบราว์เซอร์
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRefreshPricesNow()}
            disabled={refreshingMarket || !supabaseConfigured}
            className="inline-flex items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3.5 py-2 text-xs font-semibold text-gold-soft transition-colors hover:bg-gold/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingMarket ? "animate-spin" : ""}`} />
            <span>{refreshingMarket ? "กำลังดึงราคา..." : "ดึงราคาล่าสุดตอนนี้ (Refresh Now)"}</span>
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {providers.map((item) => {
            const meta = PROVIDER_LABELS[item.provider];
            return (
              <div
                key={item.provider}
                className="rounded-xl border border-gold/15 bg-obsidian/65 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink-primary">{meta.name}</p>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${statusBadgeClass(
                      item.status
                    )}`}
                  >
                    {item.status}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-ink-secondary">{meta.scope}</p>
                <p className="mt-2 text-[11px] text-ink-muted tabular-nums">
                  {item.lastFetchedAt
                    ? `อัปเดตล่าสุด: ${new Date(item.lastFetchedAt).toLocaleString("th-TH")}`
                    : item.message ?? "ยังไม่มีการดึงราคา"}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Backup & Data Export Panel */}
      <section className="surface-card space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-gold">
            <DatabaseIcon className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              สำรองและส่งออกข้อมูลทั้งหมด (Backup &amp; Export)
            </h2>
            <p className="text-xs text-ink-secondary">
              การซิงค์ไม่เท่ากับการสำรองข้อมูล — ดาวน์โหลดพอร์ต กระเป๋าเงินสด สินทรัพย์ ธุรกรรม และ Snapshots เก็บไว้ได้ทุกเมื่อ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleExport("json")}
            disabled={exportingFormat !== null || !supabaseConfigured}
            className="inline-flex items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-4 py-2.5 text-xs font-semibold text-gold-soft transition-colors hover:bg-gold/20 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>
              {exportingFormat === "json"
                ? "กำลังสร้างไฟล์ JSON..."
                : "ดาวน์โหลด Full Backup (JSON)"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleExport("csv")}
            disabled={exportingFormat !== null || !supabaseConfigured}
            className="inline-flex items-center gap-2 rounded-xl border border-gold/20 bg-obsidian/80 px-4 py-2.5 text-xs font-semibold text-ink-primary transition-colors hover:border-gold/45 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>
              {exportingFormat === "csv"
                ? "กำลังสร้างไฟล์ CSV..."
                : "ดาวน์โหลดธุรกรรม (CSV)"}
            </span>
          </button>
        </div>
      </section>

      {/* 4. Immutable Audit Log Viewer */}
      <section className="surface-card space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-gold">
              <History className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                ประวัติการแก้ไขข้อมูล (Immutable Audit Log)
              </h2>
              <p className="text-xs text-ink-secondary">
                แสดงประวัติการเพิ่ม แก้ไข และลบย้อนหลัง 30 รายการล่าสุด (อ่านอย่างเดียว ไม่สามารถแก้ทับได้)
              </p>
            </div>
          </div>
          <span className="rounded-full border border-gold/20 bg-obsidian/70 px-2.5 py-0.5 text-[11px] text-ink-muted tabular-nums">
            {auditLogs.length} รายการ
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gold/15 bg-obsidian/40 py-8 text-center text-xs text-ink-secondary">
            ยังไม่มีประวัติการเปลี่ยนแปลงข้อมูลในบัญชีนี้
          </p>
        ) : (
          <div className="space-y-2">
            {auditLogs.map((log) => {
              const isOpen = expandedAuditId === log.id;
              return (
                <div
                  key={log.id}
                  className="rounded-xl border border-gold/15 bg-obsidian/65 px-3.5 py-2.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedAuditId(isOpen ? null : log.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          log.action === "INSERT"
                            ? "bg-emerald-profit/15 text-emerald-profit"
                            : log.action === "DELETE"
                              ? "bg-crimson-loss/15 text-crimson-loss"
                              : "bg-gold/15 text-gold-soft"
                        }`}
                      >
                        {log.action}
                      </span>
                      <span className="font-mono text-ink-primary">{log.table_name}</span>
                      <span className="text-[11px] text-ink-muted">
                        #{log.record_id.slice(0, 8)}
                      </span>
                    </div>
                    <span className="text-[11px] text-ink-secondary tabular-nums">
                      {new Date(log.changed_at).toLocaleString("th-TH")}
                    </span>
                  </button>

                  {isOpen ? (
                    <div className="mt-3 grid gap-2 border-t border-gold/10 pt-3 sm:grid-cols-2">
                      <div>
                        <p className="mb-1 text-[10px] font-semibold text-ink-muted uppercase">
                          ค่าเดิม (Old Values)
                        </p>
                        <pre className="max-h-40 overflow-auto rounded-lg bg-slate-surface p-2 font-mono text-[10px] text-ink-secondary">
                          {log.old_values ? JSON.stringify(log.old_values, null, 2) : "null"}
                        </pre>
                      </div>
                      <div>
                        <p className="mb-1 text-[10px] font-semibold text-ink-muted uppercase">
                          ค่าใหม่ (New Values)
                        </p>
                        <pre className="max-h-40 overflow-auto rounded-lg bg-slate-surface p-2 font-mono text-[10px] text-ink-secondary">
                          {log.new_values ? JSON.stringify(log.new_values, null, 2) : "null"}
                        </pre>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Shared DatePicker Verification Card */}
      <section className="surface-card space-y-4 rounded-2xl p-5 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-ink-primary">
            ตรวจสอบรูปแบบวันที่และการแจ้งเตือน (Shared Components)
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            ช่องวันที่มาตรฐานที่ใช้ร่วมกันทุกฟอร์มธุรกรรม: เปิดปฏิทินเลือกได้ หรือพิมพ์{" "}
            <code className="font-mono text-gold-soft">YYYY-MM-DD</code> /{" "}
            <code className="font-mono text-gold-soft">DD/MM/YYYY</code> ได้โดยตรง
          </p>
        </div>

        <div className="max-w-sm">
          <DatePicker
            id="qa-date-picker"
            label="ทดสอบเลือกหรือพิมพ์วันที่ธุรกรรม"
            value={sampleDate}
            onChange={setSampleDate}
            timezone={timezone}
            helperText={`ค่าที่เลือกปัจจุบัน: ${sampleDate} (${timezone})`}
          />
        </div>
      </section>
    </div>
  );
}

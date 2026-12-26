"use client";

import React, { useState, useTransition } from "react";
import { Save, RefreshCw, ShieldCheck } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { DatePicker, getTodayIsoInTimezone } from "@/components/ui/DatePicker";
import { updateProfileSettingsAction } from "@/app/(app)/settings/actions";
import type { CurrencyCode } from "@/types/database";

interface SettingsFormProps {
  initialValues: {
    display_name: string;
    base_currency: CurrencyCode;
    timezone: string;
    price_refresh_minutes: 5 | 15 | 60;
    show_goal_card: boolean;
    version: number;
  };
  userEmail: string | null;
  supabaseConfigured: boolean;
}

const TIMEZONE_OPTIONS = [
  { value: "Asia/Bangkok", label: "Asia/Bangkok (GMT+7)" },
  { value: "America/New_York", label: "America/New_York (US Market)" },
  { value: "UTC", label: "UTC (GMT+0)" },
];

export function SettingsForm({
  initialValues,
  userEmail,
  supabaseConfigured,
}: SettingsFormProps) {
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [displayName, setDisplayName] = useState(initialValues.display_name);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(initialValues.base_currency);
  const [timezone, setTimezone] = useState(initialValues.timezone);
  const [priceRefreshMinutes, setPriceRefreshMinutes] = useState<5 | 15 | 60>(
    initialValues.price_refresh_minutes
  );
  const [showGoalCard, setShowGoalCard] = useState(initialValues.show_goal_card);
  const [version, setVersion] = useState(initialValues.version);
  const [sampleDate, setSampleDate] = useState(() =>
    getTodayIsoInTimezone(initialValues.timezone)
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await updateProfileSettingsAction({
        display_name: displayName,
        base_currency: baseCurrency,
        timezone,
        price_refresh_minutes: priceRefreshMinutes,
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

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="surface-card space-y-5 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/10 pb-4">
          <div>
            <h2 className="text-base font-semibold text-ink-primary">การตั้งค่าบัญชีและสกุลเงินฐาน</h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {userEmail ? `บัญชีที่ใช้งาน: ${userEmail}` : "ยังไม่ได้เข้าสู่ระบบ (โหมดตั้งค่าเริ่มต้น)"}
            </p>
          </div>
          <span className="rounded-full border border-gold/20 bg-obsidian/70 px-2.5 py-1 text-[11px] text-ink-muted tabular-nums">
            v{version}
          </span>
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

      {/* Session 2 Shared Component Verification Card (DatePicker & Toast) */}
      <section className="surface-card space-y-4 rounded-2xl p-5 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-ink-primary">
            ตรวจสอบรูปแบบวันที่และการแจ้งเตือน (Shared Components)
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            ช่องวันที่มาตรฐานที่จะใช้ร่วมกันทุกฟอร์มธุรกรรม: เปิดปฏิทินเลือกได้ หรือพิมพ์{" "}
            <code className="font-mono text-gold-soft">YYYY-MM-DD</code> /{" "}
            <code className="font-mono text-gold-soft">DD/MM/YYYY</code> ได้โดยตรงพร้อมตรวจวันที่ผิดรูปแบบ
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

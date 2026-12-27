"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Briefcase,
  Layers,
  Wallet,
  ArrowLeftRight,
  CalendarDays,
  FileSpreadsheet,
  Settings,
  Menu,
  X,
  LogOut,
  Plus,
  AlertTriangle,
} from "lucide-react";
import { signOutAction } from "@/app/login/actions";
import { OfflineBanner } from "@/components/layout/OfflineBanner";

interface AppShellProps {
  children: React.ReactNode;
  userEmail: string | null;
  displayName: string | null;
  avatarUrl?: string | null;
  baseCurrency: string;
  supabaseConfigured: boolean;
}

interface NavItem {
  href: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "ภาพรวม", Icon: LayoutDashboard },
  { href: "/portfolios", label: "พอร์ต", Icon: Briefcase },
  { href: "/assets", label: "สินทรัพย์", Icon: Layers },
  { href: "/cash", label: "เงินสด", Icon: Wallet },
  { href: "/transactions", label: "ธุรกรรม", Icon: ArrowLeftRight },
  { href: "/dividends", label: "ปันผล", Icon: CalendarDays },
  { href: "/quarterly", label: "รายไตรมาส", Icon: FileSpreadsheet },
  { href: "/settings", label: "ตั้งค่า", Icon: Settings },
];

const MOBILE_MORE_ITEMS: NavItem[] = [
  { href: "/cash", label: "เงินสดและบัญชี", Icon: Wallet },
  { href: "/dividends", label: "ศูนย์ปันผล", Icon: CalendarDays },
  { href: "/quarterly", label: "สรุปรายไตรมาส", Icon: FileSpreadsheet },
  { href: "/settings", label: "ตั้งค่าและข้อมูล", Icon: Settings },
];

export function AppShell({
  children,
  userEmail,
  displayName,
  avatarUrl = null,
  baseCurrency,
  supabaseConfigured,
}: AppShellProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const avatarInitial = (displayName ?? userEmail ?? "W").trim().charAt(0).toUpperCase();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  const currentItem = ALL_NAV_ITEMS.find((item) => isActive(item.href));

  return (
    <div className="flex min-h-screen bg-obsidian text-ink-primary">
      {/* Desktop Sidebar */}
      <aside className="hidden border-r border-gold/15 bg-slate-surface/80 lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex h-16 items-center gap-3 border-b border-gold/10 px-5">
          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-gold/35 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/app-icon-192.png"
              alt="Wealth Investor"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-ink-primary">
              Wealth Investor
            </p>
            <p className="text-[11px] text-ink-muted">Base: {baseCurrency}</p>
          </div>
        </div>

        <div className="px-4 pt-4">
          <Link
            href="/transactions"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-3.5 py-2.5 text-sm font-semibold text-obsidian shadow-sm transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            บันทึกธุรกรรม
          </Link>
        </div>

        <nav aria-label="เมนูหลัก" className="mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {ALL_NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "border border-gold/25 bg-prussian/45 text-gold-soft"
                    : "border border-transparent text-ink-secondary hover:bg-slate-elevated/70 hover:text-ink-primary"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-gold" : "text-ink-muted"}`} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gold/10 p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gold/30 bg-gradient-to-br from-prussian to-obsidian text-xs font-bold text-gold-soft">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={displayName ?? "รูปโปรไฟล์"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{avatarInitial}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-ink-primary">
                {displayName ?? "บัญชีส่วนตัว"}
              </p>
              <p className="truncate text-[11px] text-ink-muted">
                {userEmail ?? (supabaseConfigured ? "ไม่ได้เข้าสู่ระบบ" : "โหมดตั้งค่า (.env.local)")}
              </p>
            </div>
          </div>
          {userEmail ? (
            <form action={signOutAction}>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-gold/15 bg-obsidian/70 px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:border-crimson-loss/40 hover:text-crimson-loss"
              >
                <LogOut className="h-3.5 w-3.5" />
                ออกจากระบบ
              </button>
            </form>
          ) : (
            <Link
              href="/login"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-gold/25 bg-gold/10 px-3 py-2 text-xs font-medium text-gold-soft transition-colors hover:bg-gold/20"
            >
              ไปหน้าเข้าสู่ระบบ
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-gold/10 bg-obsidian/90 px-4 backdrop-blur-md sm:h-16 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-gold/35 lg:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/app-icon-192.png"
                alt="Wealth Investor"
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-ink-primary sm:text-base">
                {currentItem?.label ?? "Wealth Investor"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-gold/20 bg-slate-surface px-2.5 py-1 text-[11px] text-ink-secondary sm:inline-flex">
              สกุลเงินฐาน: {baseCurrency}
            </span>
            <Link
              href="/settings"
              className="rounded-lg p-2 text-ink-secondary transition-colors hover:bg-slate-surface hover:text-gold"
              aria-label="ตั้งค่า"
            >
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </header>

        {/* Offline indicator banner for mobile PWA / desktop */}
        <OfflineBanner />

        {/* Subtle Setup Banner when .env.local is not yet configured */}
        {!supabaseConfigured ? (
          <div className="border-b border-gold/25 bg-gold/10 px-4 py-2.5 text-xs text-gold-soft sm:px-6">
            <div className="mx-auto flex max-w-6xl items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-gold" />
              <p>
                ยังไม่ได้ตั้งค่า <code className="font-mono">.env.local</code> สำหรับ Supabase —
                ขณะนี้แสดงโครงหน้าจอในโหมดเตรียมตั้งค่า เมื่อใส่ค่า URL และ Anon Key
                แล้วระบบล็อกอินและซิงค์ข้อมูลจะทำงานทันที
              </p>
            </div>
          </div>
        ) : null}

        {/* Page Body */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-6 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="แถบนำทางมือถือ"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-gold/15 bg-slate-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
              isActive("/") ? "text-gold-soft" : "text-ink-muted"
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>ภาพรวม</span>
          </Link>

          <Link
            href="/portfolios"
            className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
              isActive("/portfolios") ? "text-gold-soft" : "text-ink-muted"
            }`}
          >
            <Briefcase className="h-5 w-5" />
            <span>พอร์ต</span>
          </Link>

          <Link
            href="/transactions"
            className="flex flex-col items-center justify-center"
            aria-label="บันทึกธุรกรรม"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-gold to-gold-soft text-obsidian shadow-lg">
              <Plus className="h-5 w-5" />
            </span>
          </Link>

          <Link
            href="/assets"
            className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
              isActive("/assets") ? "text-gold-soft" : "text-ink-muted"
            }`}
          >
            <Layers className="h-5 w-5" />
            <span>สินทรัพย์</span>
          </Link>

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
              moreOpen ||
              isActive("/cash") ||
              isActive("/dividends") ||
              isActive("/quarterly") ||
              isActive("/settings")
                ? "text-gold-soft"
                : "text-ink-muted"
            }`}
          >
            <Menu className="h-5 w-5" />
            <span>เพิ่มเติม</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer */}
      {moreOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="เมนูเพิ่มเติม">
          <button
            type="button"
            aria-label="ปิดเมนู"
            onClick={() => setMoreOpen(false)}
            className="animate-backdrop-in absolute inset-0 bg-black/70 backdrop-blur-xs"
          />
          <div className="surface-card animate-sheet-up absolute inset-x-0 bottom-0 rounded-t-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gold/30 bg-gradient-to-br from-prussian to-obsidian text-xs font-bold text-gold-soft">
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrl}
                      alt={displayName ?? "รูปโปรไฟล์"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{avatarInitial}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink-primary">
                    {displayName ?? "เมนูเพิ่มเติม"}
                  </span>
                  {userEmail ? (
                    <span className="block truncate text-[11px] text-ink-muted">{userEmail}</span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="ปิดเมนูเพิ่มเติม"
                className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-elevated hover:text-ink-primary"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              {MOBILE_MORE_ITEMS.map(({ href, label, Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium ${
                      active
                        ? "border border-gold/25 bg-prussian/45 text-gold-soft"
                        : "text-ink-secondary hover:bg-slate-elevated hover:text-ink-primary"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-gold" />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="mt-4 border-t border-gold/10 pt-4">
              {userEmail ? (
                <form action={signOutAction}>
                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-crimson-loss/30 bg-crimson-loss/10 py-2.5 text-sm font-medium text-crimson-loss"
                  >
                    <LogOut className="h-4 w-4" />
                    ออกจากระบบ ({userEmail})
                  </button>
                </form>
              ) : (
                <Link
                  href="/login"
                  onClick={() => setMoreOpen(false)}
                  className="flex w-full items-center justify-center rounded-xl border border-gold/30 bg-gold/10 py-2.5 text-sm font-medium text-gold-soft"
                >
                  ไปหน้าเข้าสู่ระบบ
                </Link>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

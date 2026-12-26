import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description: string;
  badge?: string;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, badge, action }: EmptyStateProps) {
  return (
    <div className="surface-card relative overflow-hidden rounded-2xl px-6 py-10 text-center sm:py-12">
      <div className="mx-auto mb-5 w-full max-w-xs overflow-hidden rounded-2xl border border-gold/20 bg-obsidian shadow-lg">
        <div className="relative aspect-16/9 w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/empty-vault.jpg"
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="h-full w-full object-cover opacity-90"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-surface via-transparent to-transparent" />
        </div>
      </div>
      {badge ? (
        <span className="mb-2 inline-flex rounded-full border border-gold/25 bg-gold/10 px-2.5 py-0.5 text-[11px] font-medium text-gold-soft">
          {badge}
        </span>
      ) : null}
      <h2 className="text-base font-semibold text-ink-primary">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-secondary">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function LoadingState({ label = "กำลังโหลดข้อมูล..." }: { label?: string }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label={label}>
      <div className="h-28 animate-pulse rounded-2xl bg-slate-surface/80" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="h-32 animate-pulse rounded-2xl bg-slate-surface/80" />
        <div className="h-32 animate-pulse rounded-2xl bg-slate-surface/80" />
        <div className="hidden h-32 animate-pulse rounded-2xl bg-slate-surface/80 lg:block" />
      </div>
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "ไม่สามารถโหลดข้อมูลได้",
  description,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-2xl border border-crimson-loss/35 bg-slate-surface px-6 py-10 text-center"
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-crimson-loss/15 text-crimson-loss">
        <AlertCircle className="h-6 w-6" />
      </div>
      <h2 className="text-base font-semibold text-ink-primary">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm text-ink-secondary">{description}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-4 py-2 text-sm font-medium text-gold-soft transition-colors hover:bg-gold/20"
        >
          <RefreshCw className="h-4 w-4" />
          ลองใหม่อีกครั้ง
        </button>
      ) : null}
    </div>
  );
}

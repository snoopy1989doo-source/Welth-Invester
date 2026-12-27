"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X, AlertTriangle } from "lucide-react";

export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  durationMs?: number;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const variantStyles: Record<
  ToastVariant,
  { border: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    border: "border-emerald-profit/40 bg-slate-surface/95",
    iconColor: "text-emerald-profit",
    Icon: CheckCircle2,
  },
  error: {
    border: "border-crimson-loss/40 bg-slate-surface/95",
    iconColor: "text-crimson-loss",
    Icon: AlertCircle,
  },
  warning: {
    border: "border-gold/50 bg-slate-surface/95",
    iconColor: "text-gold-soft",
    Icon: AlertTriangle,
  },
  info: {
    border: "border-prussian bg-slate-surface/95",
    iconColor: "text-gold",
    Icon: Info,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const duration = toast.durationMs ?? 3800;

      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);

      if (duration > 0) {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, duration);
      }
    },
    []
  );

  const value = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 bottom-20 left-4 z-50 flex flex-col items-end gap-2.5 sm:bottom-6 sm:left-auto sm:w-96"
      >
        {toasts.map((toast) => {
          const style = variantStyles[toast.variant];
          const Icon = style.Icon;
          const duration = toast.durationMs ?? 3800;
          const barColor =
            toast.variant === "success"
              ? "bg-emerald-profit/70"
              : toast.variant === "error"
                ? "bg-crimson-loss/70"
                : "bg-gold/75";
          return (
            <div
              key={toast.id}
              role="status"
              className={`animate-toast-in pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-xl border p-3.5 shadow-2xl backdrop-blur-md ${style.border}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-primary">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                    {toast.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="ปิดการแจ้งเตือน"
                className="rounded-lg p-1 text-ink-muted transition-colors hover:bg-slate-elevated hover:text-ink-primary"
              >
                <X className="h-4 w-4" />
              </button>
              {duration > 0 ? (
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0 h-0.5 origin-left ${barColor}`}
                  style={{ animation: `wi-shrink-x ${duration}ms linear forwards` }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

"use client";

import React from "react";
import { Shuffle } from "lucide-react";

export const LUXURY_PORTFOLIO_ICONS = [
  { src: "/images/portfolios/shield.png", label: "โล่ทอง (ฉุกเฉิน/หลัก)" },
  { src: "/images/portfolios/dividend-tree.png", label: "ต้นไม้ปันผล" },
  { src: "/images/portfolios/rocket.png", label: "จรวดทอง (เติบโต)" },
  { src: "/images/portfolios/bullion.png", label: "ทองคำแท่ง" },
] as const;

export const PORTFOLIO_ICONS = [
  "🛡️",
  "🚀",
  "💎",
  "🪙",
  "📈",
  "🏦",
  "⚡",
  "🌱",
  "🎯",
  "👑",
  "🚗",
  "🏥",
  "🎃",
  "💐",
  "💰",
  "🌟",
  "📊",
  "🔥",
  "🧭",
  "🦁",
] as const;

export function isImagePortfolioIcon(icon: string | null | undefined): boolean {
  return Boolean(icon && icon.startsWith("/images/"));
}

export function getRandomPortfolioIcon(): string {
  const idx = Math.floor(Math.random() * PORTFOLIO_ICONS.length);
  return PORTFOLIO_ICONS[idx] ?? "📈";
}

interface PortfolioIconDisplayProps {
  icon: string | null | undefined;
  fallback?: React.ReactNode;
  size?: "sm" | "md" | "lg";
}

const sizeClasses: Record<"sm" | "md" | "lg", string> = {
  sm: "h-7 w-7 rounded-lg text-sm",
  md: "h-9 w-9 rounded-xl text-base",
  lg: "h-10 w-10 rounded-xl text-xl",
};

export function PortfolioIconDisplay({
  icon,
  fallback,
  size = "md",
}: PortfolioIconDisplayProps) {
  const cls = sizeClasses[size];

  if (icon && isImagePortfolioIcon(icon)) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden border border-gold/30 bg-obsidian shadow-sm ${cls}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icon} alt="" aria-hidden="true" className="h-full w-full object-cover" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-gold/25 bg-prussian/40 text-gold ${cls}`}
      aria-hidden="true"
    >
      {icon ? <span className="leading-none">{icon}</span> : fallback ?? "📈"}
    </span>
  );
}

interface PortfolioIconPickerProps {
  value: string;
  onChange: (icon: string) => void;
}

export function PortfolioIconPicker({ value, onChange }: PortfolioIconPickerProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-sm font-medium text-ink-primary">
          ไอคอนพอร์ต (Custom Luxury / Emoji)
        </label>
        <button
          type="button"
          onClick={() => onChange(getRandomPortfolioIcon())}
          className="inline-flex items-center gap-1 text-xs font-medium text-gold-soft hover:underline"
        >
          <Shuffle className="h-3.5 w-3.5" />
          สุ่มอีโมจิ
        </button>
      </div>

      {/* Custom Luxury 3D Metallic Icons */}
      <div className="grid grid-cols-4 gap-2">
        {LUXURY_PORTFOLIO_ICONS.map((item) => {
          const selected = value === item.src;
          return (
            <button
              key={item.src}
              type="button"
              onClick={() => onChange(item.src)}
              title={item.label}
              className={`flex flex-col items-center gap-1 rounded-xl border p-2 transition-colors ${
                selected
                  ? "border-gold bg-gold/15 ring-1 ring-gold/60"
                  : "border-gold/15 bg-obsidian/60 hover:border-gold/35"
              }`}
            >
              <span className="h-10 w-10 overflow-hidden rounded-lg border border-gold/25">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.src}
                  alt={item.label}
                  className="h-full w-full object-cover"
                />
              </span>
              <span className="truncate text-[10px] text-ink-secondary">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Emoji Grid */}
      <div className="grid grid-cols-10 gap-1.5 rounded-xl border border-gold/15 bg-obsidian/60 p-2.5">
        {PORTFOLIO_ICONS.map((emoji) => {
          const selected = value === emoji;
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => onChange(emoji)}
              aria-label={`เลือกไอคอน ${emoji}`}
              className={`flex h-8 w-8 items-center justify-center rounded-lg text-base transition-colors ${
                selected
                  ? "border border-gold bg-gold/20 ring-1 ring-gold/60"
                  : "hover:bg-slate-elevated"
              }`}
            >
              {emoji}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <PortfolioIconDisplay icon={value} size="md" />
        <input
          type="text"
          maxLength={120}
          value={isImagePortfolioIcon(value) ? "" : value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            isImagePortfolioIcon(value)
              ? "กำลังใช้ไอคอน Luxury (พิมพ์ Emoji เพื่อเปลี่ยนได้)"
              : "หรือพิมพ์ Emoji เอง เช่น 💼"
          }
          className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
        />
      </div>
    </div>
  );
}

"use client";

import React from "react";
import { Shuffle } from "lucide-react";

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

export function getRandomPortfolioIcon(): string {
  const idx = Math.floor(Math.random() * PORTFOLIO_ICONS.length);
  return PORTFOLIO_ICONS[idx] ?? "📈";
}

interface PortfolioIconPickerProps {
  value: string;
  onChange: (icon: string) => void;
}

export function PortfolioIconPicker({ value, onChange }: PortfolioIconPickerProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-sm font-medium text-ink-primary">
          ไอคอนพอร์ต (Emoji)
        </label>
        <button
          type="button"
          onClick={() => onChange(getRandomPortfolioIcon())}
          className="inline-flex items-center gap-1 text-xs font-medium text-gold-soft hover:underline"
        >
          <Shuffle className="h-3.5 w-3.5" />
          สุ่มไอคอน
        </button>
      </div>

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
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-prussian/40 text-lg">
          {value || "📈"}
        </span>
        <input
          type="text"
          maxLength={8}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="หรือพิมพ์ Emoji เอง เช่น 💼"
          className="w-full rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none"
        />
      </div>
    </div>
  );
}

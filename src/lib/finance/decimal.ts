import type { CurrencyCode } from "@/types/database";

export const MAX_DECIMAL_PLACES = 8;

/**
 * Safely parses a Postgres NUMERIC string or number into a finite JS number.
 */
export function toNum(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Rounds a number to the specified decimal places (default 8 for NUMERIC(20, 8)).
 */
export function roundTo(value: number, decimals = MAX_DECIMAL_PLACES): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Formats a number as a fixed decimal string without scientific notation,
 * safe for PostgreSQL NUMERIC(20, 8) columns.
 */
export function toFixedString(value: number, decimals = MAX_DECIMAL_PLACES): string {
  const safe = Number.isFinite(value) ? value : 0;
  return roundTo(safe, decimals).toFixed(decimals);
}

/**
 * Converts an amount between THB and USD using the given USD->THB exchange rate.
 */
export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  usdToThb: number
): number {
  if (!Number.isFinite(amount) || amount === 0) return 0;
  if (from === to) return amount;
  const rate = usdToThb > 0 ? usdToThb : 35;
  if (from === "USD" && to === "THB") {
    return amount * rate;
  }
  if (from === "THB" && to === "USD") {
    return amount / rate;
  }
  return amount;
}

export interface FormatCurrencyOptions {
  compact?: boolean;
  signed?: boolean;
  decimals?: number;
}

/**
 * Formats a monetary value with currency symbol (฿ or $), thousand separators,
 * and optional explicit +/- sign.
 */
export function formatCurrency(
  amount: number | string | null | undefined,
  currency: CurrencyCode = "THB",
  options: FormatCurrencyOptions = {}
): string {
  const value = toNum(amount, 0);
  const { compact = false, signed = false, decimals = 2 } = options;
  const symbol = currency === "THB" ? "฿" : "$";
  const abs = Math.abs(value);

  const prefix =
    value < 0 ? "-" : signed && value > 0 ? "+" : "";

  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${prefix}${symbol}${(abs / 1_000_000_000).toFixed(2)}B`;
    }
    if (abs >= 1_000_000) {
      return `${prefix}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 10_000) {
      return `${prefix}${symbol}${(abs / 1_000).toFixed(1)}K`;
    }
  }

  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);

  return `${prefix}${symbol}${formatted}`;
}

export interface FormatPercentOptions {
  signed?: boolean;
  decimals?: number;
}

/**
 * Formats a percentage value (e.g., 12.34 -> "+12.34%").
 */
export function formatPercent(
  percent: number | null | undefined,
  options: FormatPercentOptions = {}
): string {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) {
    return "—";
  }
  const { signed = true, decimals = 2 } = options;
  const prefix = percent < 0 ? "-" : signed && percent > 0 ? "+" : "";
  return `${prefix}${Math.abs(percent).toFixed(decimals)}%`;
}

/**
 * Formats fractional share quantities (up to 8 decimals, trimming trailing zeros).
 */
export function formatQuantity(
  quantity: number | string | null | undefined,
  maxDecimals = MAX_DECIMAL_PLACES
): string {
  const value = toNum(quantity, 0);
  if (value === 0) return "0";
  const rounded = roundTo(value, maxDecimals);
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(rounded);
}

/**
 * Returns visual sign indicator ("+▲" / "-▼" / "") for accessible P/L display
 * so profit/loss never relies on color alone.
 */
export function getSignIndicator(value: number): {
  symbol: string;
  direction: "up" | "down" | "flat";
  textClass: string;
} {
  if (value > 0.0000001) {
    return { symbol: "+▲", direction: "up", textClass: "text-emerald-profit" };
  }
  if (value < -0.0000001) {
    return { symbol: "-▼", direction: "down", textClass: "text-crimson-loss" };
  }
  return { symbol: "", direction: "flat", textClass: "text-ink-secondary" };
}

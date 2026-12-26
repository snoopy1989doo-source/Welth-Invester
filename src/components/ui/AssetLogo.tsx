"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { AssetClass } from "@/types/database";

export interface AssetLogoProps {
  symbol: string;
  assetClass?: AssetClass;
  logoUrl?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AssetLogoProps["size"]>, string> = {
  sm: "h-7 w-7 rounded-lg text-[10px]",
  md: "h-9 w-9 rounded-xl text-xs",
  lg: "h-11 w-11 rounded-xl text-sm",
};

/**
 * Builds ordered candidate image URLs for US stocks & ETFs so logos resolve
 * cleanly even if Finnhub profile wasn't fetched, falling back to a clean monogram.
 */
export function buildAssetLogoCandidates(
  symbol: string,
  assetClass?: AssetClass,
  existingLogoUrl?: string | null
): string[] {
  const candidates: string[] = [];
  if (existingLogoUrl && existingLogoUrl.trim().length > 0) {
    candidates.push(existingLogoUrl.trim());
  }

  const isEquityOrEtf =
    !assetClass || assetClass === "us_stock" || assetClass === "us_etf";

  if (isEquityOrEtf) {
    const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "");
    if (clean.length > 0 && !clean.startsWith("^") && !clean.includes("=")) {
      candidates.push(`https://assets.parqet.com/logos/symbol/${encodeURIComponent(clean)}?format=png`);
      candidates.push(`https://financialmodelingprep.com/image-stock/${encodeURIComponent(clean)}.png`);
    }
  }

  return Array.from(new Set(candidates));
}

export function AssetLogo({
  symbol,
  assetClass,
  logoUrl,
  size = "md",
  className = "",
}: AssetLogoProps) {
  const candidates = useMemo(
    () => buildAssetLogoCandidates(symbol, assetClass, logoUrl),
    [symbol, assetClass, logoUrl]
  );

  const [candidateIdx, setCandidateIdx] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
  }, [symbol, assetClass, logoUrl]);

  const activeUrl = candidates[candidateIdx] ?? null;
  const sizeClass = SIZE_CLASSES[size];

  if (!activeUrl) {
    const badgeSymbol =
      assetClass === "gold_bar" || assetClass === "gold_ornament"
        ? "Au"
        : assetClass === "silver"
          ? "Ag"
          : symbol.trim().toUpperCase().slice(0, 4);

    return (
      <div
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center border border-gold/25 bg-prussian/40 font-bold text-gold-soft ${sizeClass} ${className}`}
      >
        {badgeSymbol}
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-gold/20 bg-obsidian/90 p-1 ${sizeClass} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={activeUrl}
        alt={symbol}
        loading="lazy"
        decoding="async"
        onError={() => setCandidateIdx((prev) => prev + 1)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

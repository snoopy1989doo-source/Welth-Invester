"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import type { AssetRow } from "@/lib/finance";
import { AssetLogo } from "@/components/ui/AssetLogo";

interface AssetSearchComboboxProps {
  assets: AssetRow[];
  value: string;
  onChange: (assetId: string) => void;
  placeholder?: string;
  allowAllOption?: boolean;
  allOptionLabel?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

export function AssetSearchCombobox({
  assets,
  value,
  onChange,
  placeholder = "ค้นหาสัญลักษณ์หรือชื่อสินทรัพย์...",
  allowAllOption = false,
  allOptionLabel = "ทุกสินทรัพย์",
  disabled = false,
  ariaLabel = "เลือกสินทรัพย์",
}: AssetSearchComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === value) ?? null,
    [assets, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = assets.filter((a) => !a.is_archived);
    if (!q) return list.slice(0, 60);
    return list
      .filter(
        (a) =>
          a.symbol.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          (a.exchange ?? "").toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [assets, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function handleSelect(assetId: string) {
    onChange(assetId);
    setQuery("");
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    const totalItems = filtered.length + (allowAllOption ? 1 : 0);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (totalItems > 0 ? (prev + 1) % totalItems : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        totalItems > 0 ? (prev - 1 + totalItems) % totalItems : 0
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (allowAllOption && activeIndex === 0) {
        handleSelect("");
      } else {
        const target = filtered[allowAllOption ? activeIndex - 1 : activeIndex];
        if (target) handleSelect(target.id);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => {
          setOpen((prev) => !prev);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-gold/20 bg-obsidian/80 px-3 py-2 text-left text-sm text-ink-primary transition-colors hover:border-gold/45 focus:border-gold/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex min-w-0 items-center gap-2">
          {selectedAsset ? (
            <>
              <AssetLogo
                symbol={selectedAsset.symbol}
                assetClass={selectedAsset.asset_class}
                logoUrl={selectedAsset.logo_url}
                size="sm"
              />
              <span className="truncate font-semibold text-ink-primary">
                {selectedAsset.symbol}
              </span>
              <span className="truncate text-xs text-ink-muted">
                {selectedAsset.name} ({selectedAsset.currency})
              </span>
            </>
          ) : (
            <span className="truncate text-ink-muted">
              {allowAllOption ? allOptionLabel : placeholder}
            </span>
          )}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
      </button>

      {open ? (
        <div
          role="listbox"
          className="surface-card absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl shadow-2xl"
        >
          <div className="relative border-b border-gold/15 p-2">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              className="w-full rounded-lg bg-obsidian/90 py-1.5 pr-7 pl-8 text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="ล้างคำค้นหา"
                className="absolute top-1/2 right-3.5 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <div className="max-h-60 overflow-y-auto p-1">
            {allowAllOption ? (
              <button
                type="button"
                role="option"
                aria-selected={value === ""}
                onClick={() => handleSelect("")}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                  activeIndex === 0
                    ? "bg-gold/15 text-gold-soft"
                    : "text-ink-secondary hover:bg-slate-elevated"
                }`}
              >
                <span>{allOptionLabel}</span>
              </button>
            ) : null}

            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-ink-muted">
                ไม่พบสินทรัพย์ที่ตรงกับ &ldquo;{query}&rdquo;
              </p>
            ) : (
              filtered.map((asset, idx) => {
                const optionIndex = allowAllOption ? idx + 1 : idx;
                const isActive = optionIndex === activeIndex;
                const isSelected = asset.id === value;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(asset.id)}
                    onMouseEnter={() => setActiveIndex(optionIndex)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      isActive
                        ? "bg-gold/15 text-ink-primary"
                        : "text-ink-primary hover:bg-slate-elevated"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <AssetLogo
                        symbol={asset.symbol}
                        assetClass={asset.asset_class}
                        logoUrl={asset.logo_url}
                        size="sm"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink-primary">
                          {asset.symbol}
                        </span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          {asset.name}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 rounded bg-obsidian/80 px-1.5 py-0.5 text-[10px] font-medium text-gold-soft">
                      {asset.currency}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

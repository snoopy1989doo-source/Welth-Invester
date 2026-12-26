"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface LiveFxRateState {
  rate: number | null;
  isLoading: boolean;
  source: string | null;
  asOf: string | null;
  error: string | null;
  refresh: (force?: boolean) => Promise<number | null>;
}

interface UseLiveFxRateOptions {
  enabled?: boolean;
}

/**
 * Fetches live USD/THB exchange rate from `/api/market/prices?symbols=USDTHB=X&refresh=1`
 * so forms auto-fill with live API FX rates as primary behavior while allowing manual override.
 */
export function useLiveFxRate(options: UseLiveFxRateOptions = {}): LiveFxRateState {
  const { enabled = true } = options;
  const [rate, setRate] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (force = false): Promise<number | null> => {
    if (!mountedRef.current) return null;
    setIsLoading(true);
    setError(null);

    try {
      const qs = force
        ? "/api/market/prices?symbols=USDTHB=X&refresh=1&force=1"
        : "/api/market/prices?symbols=USDTHB=X&refresh=1";
      const res = await fetch(qs, { cache: "no-store" });
      if (!res.ok) {
        if (mountedRef.current) {
          setError("ไม่สามารถดึงเรต FX จาก API ได้");
        }
        return null;
      }

      const json = (await res.json()) as {
        quotes?: Record<
          string,
          { price?: number; provider?: string; asOf?: string }
        >;
      };

      const quote =
        json.quotes?.["USDTHB=X"] ??
        json.quotes?.["USD/THB"] ??
        json.quotes?.["THB=X"];

      if (quote && typeof quote.price === "number" && Number.isFinite(quote.price) && quote.price > 0) {
        if (mountedRef.current) {
          setRate(quote.price);
          setSource(quote.provider ? quote.provider.toUpperCase() : "YAHOO");
          setAsOf(quote.asOf ?? null);
        }
        return quote.price;
      }

      if (mountedRef.current) {
        setError("ไม่พบข้อมูลเรต USD/THB ล่าสุด");
      }
      return null;
    } catch {
      if (mountedRef.current) {
        setError("เชื่อมต่อ API เรต FX ไม่สำเร็จ");
      }
      return null;
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
  }, [enabled, refresh]);

  return {
    rate,
    isLoading,
    source,
    asOf,
    error,
    refresh,
  };
}

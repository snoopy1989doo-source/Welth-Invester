"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type RealtimeSyncTable =
  | "portfolios"
  | "cash_accounts"
  | "transactions"
  | "manual_valuations"
  | "market_prices";

export interface RealtimeSyncEvent {
  table: string;
  eventType: string;
  timestamp: string;
}

export interface RealtimeSyncOptions {
  enabled?: boolean;
  debounceMs?: number;
  tables?: RealtimeSyncTable[];
  onChange?: (event: RealtimeSyncEvent) => void;
}

const DEFAULT_TABLES: RealtimeSyncTable[] = [
  "portfolios",
  "cash_accounts",
  "transactions",
  "manual_valuations",
  "market_prices",
];

export function useRealtimeSync(options: RealtimeSyncOptions = {}) {
  const { enabled = true, debounceMs = 600, tables, onChange } = options;
  const router = useRouter();
  const [isConnected, setIsConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const tablesKey = (tables ?? DEFAULT_TABLES).join(",");

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured()) {
      setIsConnected(false);
      return;
    }

    const activeTables = tablesKey
      .split(",")
      .filter(Boolean) as RealtimeSyncTable[];
    if (activeTables.length === 0) {
      return;
    }

    const supabase = createSupabaseBrowserClient();
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const channelName = `wealth-investor-sync-${Date.now()}`;
    let channel = supabase.channel(channelName);

    for (const table of activeTables) {
      channel = channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
        },
        (payload) => {
          const timestamp = new Date().toISOString();
          setLastEventAt(timestamp);

          if (onChangeRef.current) {
            onChangeRef.current({
              table,
              eventType: payload.eventType,
              timestamp,
            });
          }

          if (refreshTimer) {
            clearTimeout(refreshTimer);
          }
          refreshTimer = setTimeout(() => {
            router.refresh();
          }, debounceMs);
        }
      );
    }

    channel.subscribe((status) => {
      setIsConnected(status === "SUBSCRIBED");
    });

    return () => {
      if (refreshTimer) {
        clearTimeout(refreshTimer);
      }
      setIsConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [enabled, debounceMs, tablesKey, router]);

  return { isConnected, lastEventAt };
}

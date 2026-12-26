"use client";

import React, { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

export function OfflineBanner() {
  const { showToast } = useToast();
  const [isOffline, setIsOffline] = useState(false);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    const syncStatus = () => {
      const offlineNow = typeof navigator !== "undefined" && !navigator.onLine;
      if (offlineNow) {
        wasOfflineRef.current = true;
        setIsOffline(true);
      } else {
        setIsOffline(false);
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false;
          showToast({
            variant: "success",
            title: "กลับมาออนไลน์แล้ว",
            description: "ระบบพร้อมซิงค์ข้อมูลและบันทึกธุรกรรมตามปกติ",
            durationMs: 3200,
          });
        }
      }
    };

    syncStatus();
    window.addEventListener("offline", syncStatus);
    window.addEventListener("online", syncStatus);

    return () => {
      window.removeEventListener("offline", syncStatus);
      window.removeEventListener("online", syncStatus);
    };
  }, [showToast]);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-crimson-loss/35 bg-slate-surface/95 px-4 py-2 text-xs text-ink-primary sm:px-6"
    >
      <div className="mx-auto flex max-w-6xl items-start gap-2 sm:items-center">
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-gold sm:mt-0" aria-hidden="true" />
        <p className="min-w-0 leading-relaxed text-gold-soft">
          ออฟไลน์ — กำลังแสดงข้อมูลล่าสุดที่แคชไว้ การบันทึกธุรกรรมจะพร้อมใช้งานเมื่อกลับมาออนไลน์
        </p>
      </div>
    </div>
  );
}

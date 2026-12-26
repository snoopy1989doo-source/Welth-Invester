"use client";

import { ErrorState } from "@/components/ui/StateViews";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="เกิดข้อผิดพลาดระหว่างแสดงผล"
      description={error.message || "ไม่สามารถโหลดหน้านี้ได้ กรุณาลองใหม่อีกครั้ง"}
      onRetry={reset}
    />
  );
}

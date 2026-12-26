import { EmptyState } from "@/components/ui/StateViews";

export default function CashPage() {
  return (
    <EmptyState
      badge="เตรียมพร้อมสำหรับ Session 3"
      title="ยังไม่มีบัญชีเงินสด"
      description="จัดการกระเป๋าเงินสด THB, USD ปกติ และ USD ไว้ช้อน พร้อมฝาก/ถอน/โอนภายใน/แลกเงิน 2 ขา และคุมยอดไม่ให้ติดลบใน Session 3"
    />
  );
}

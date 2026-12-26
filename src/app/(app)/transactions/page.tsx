import { EmptyState } from "@/components/ui/StateViews";

export default function TransactionsPage() {
  return (
    <EmptyState
      badge="เตรียมพร้อมสำหรับ Session 3–4"
      title="ยังไม่มีประวัติธุรกรรม"
      description="ศูนย์รวมรายการซื้อ ขาย ปันผล ฝาก ถอน โอนภายใน แลกเงิน และประวัติการแก้ไขย้อนหลัง (Audit Trail) จะพร้อมใช้งานใน Session 3–4"
    />
  );
}

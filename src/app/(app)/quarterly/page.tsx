import { EmptyState } from "@/components/ui/StateViews";

export default function QuarterlyPage() {
  return (
    <EmptyState
      badge="เตรียมพร้อมสำหรับ Session 7"
      title="ยังไม่มีภาพถ่ายยอดรายไตรมาส"
      description="ระบบบันทึก Quarterly Snapshot อัตโนมัติ เปรียบเทียบ Q/Q, Y/Y เทียบ S&P 500/Nasdaq และส่งออกไฟล์ QInvestment.md จะเปิดใช้งานใน Session 7"
    />
  );
}

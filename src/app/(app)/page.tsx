import Link from "next/link";
import { EmptyState } from "@/components/ui/StateViews";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <section className="surface-card relative overflow-hidden rounded-2xl p-6">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-prussian/40 via-transparent to-gold/10" />
        <div className="relative space-y-2">
          <p className="text-xs font-medium tracking-wide text-gold-soft uppercase">
            Wealth Overview
          </p>
          <p className="text-3xl font-semibold tracking-tight text-ink-primary tabular-nums">
            0.00 THB
          </p>
          <p className="text-xs text-ink-secondary">
            บัญชีใหม่เริ่มต้นแบบว่างสะอาด ไม่มีข้อมูลตัวอย่างตกค้าง
          </p>
        </div>
      </section>

      <EmptyState
        badge="Session 2 — App Shell Ready"
        title="ยังไม่มีพอร์ตหรือรายการธุรกรรมในบัญชีนี้"
        description="เริ่มตั้งค่าสกุลเงินฐานและเขตเวลาของคุณในหน้าตั้งค่า ส่วนการสร้างพอร์ต กระเป๋าเงินสด และการบันทึกธุรกรรมจะเปิดใช้งานใน Session 3 และ 4 ตามแผนที่ตกลงไว้"
        action={
          <Link
            href="/settings"
            className="inline-flex items-center rounded-xl bg-gradient-to-r from-gold to-gold-soft px-4 py-2 text-sm font-semibold text-obsidian transition-opacity hover:opacity-90"
          >
            ตรวจสอบการตั้งค่าเริ่มต้น
          </Link>
        }
      />
    </div>
  );
}

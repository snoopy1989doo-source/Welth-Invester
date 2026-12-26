# บันทึกเวอร์ชัน — Wealth Investor

## v0.2.0 (2026-12-26) — Session 1 & Session 2

### Session 1 — สถาปัตยกรรมและโครงสร้างฐานข้อมูล
- ตั้งค่าโปรเจกต์ Next.js (App Router + TypeScript + Tailwind CSS v4 + PWA) พร้อม Dark Luxury FinTech design tokens
- สร้าง SQL Migration ครบทุกตารางหลัก (`profiles`, `portfolios`, `cash_accounts`, `assets`, `transactions`, `manual_valuations`, `market_prices`, `market_price_history`, `quarterly_snapshots`, `audit_logs`) ใช้ `NUMERIC(20, 8)`, `CHECK (current_balance >= 0)`, คอลัมน์ `version` กันแก้ชนกัน, Audit Log Trigger, RLS ทุกตาราง และ Realtime Publication
- จัดทำสคริปต์ Rollback, TypeScript Database Types, ตัวตรวจ env ที่แยก Secret ฝั่ง Server ออกจาก Client และเอกสาร `docs/ARCHITECTURE.md`

### Session 2 — โครงแอป Responsive Shell, ระบบบัญชี, Shared Toast และ Date Picker
- สร้างระบบเข้าสู่ระบบด้วย Email + Password (`/login`), Supabase SSR Middleware และ Server Actions (`signInAction`, `signOutAction`)
- สร้าง Responsive Dark Luxury Shell: Sidebar เดสก์ท็อปครบ 8 หมวด และ Bottom Navigation + ลิ้นชักเมนู "เพิ่มเติม" สำหรับมือถือพร้อมรองรับ safe area
- สร้างหน้าตั้งค่าเริ่มต้น (`/settings`) รองรับสกุลเงินฐาน เขตเวลา รอบอัปเดตราคา `5/15/60` นาที พร้อมตรวจเวอร์ชันป้องกันการแก้ชนกันข้ามอุปกรณ์
- สร้าง Shared Components: `ToastProvider` (แสดงเมื่อบันทึกสำเร็จ/ผิดพลาดและหายเองได้), `DatePicker` (เปิดปฏิทินเลือกวันและพิมพ์วันที่ `YYYY-MM-DD` / `DD/MM/YYYY` ได้พร้อมตรวจรูปแบบและเขตเวลา), และ `EmptyState` / `LoadingState` / `ErrorState`
- ตรวจสอบแล้ว: `tsc --noEmit` ผ่าน, `next build` ผ่าน, ไม่มีข้อมูลทดสอบหรือ Secret Key หลุด และกันโฟลเดอร์ `Asset/` ออกจาก Git แล้ว

# Wealth Investor — Architecture, Data Ownership & Cost Model (Session 1)

เอกสารฉบับนี้เป็นผลลัพธ์ของ **Session 1 (เลือกสถาปัตยกรรมและวางแบบข้อมูล)** สำหรับตรวจสอบก่อนเริ่มสร้างหน้าจอและระบบบัญชีใน Session 2

---

## 1. Entity-Relationship Diagram (PostgreSQL / Supabase)

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 settings"
    AUTH_USERS ||--o{ PORTFOLIOS : "owns"
    PORTFOLIOS ||--o{ CASH_ACCOUNTS : "holds wallets (THB/USD/dip_reserve)"
    AUTH_USERS ||--o{ ASSETS : "tracks symbols & manual assets"
    PORTFOLIOS ||--o{ TRANSACTIONS : "ledger entries"
    CASH_ACCOUNTS ||--o{ TRANSACTIONS : "cash leg"
    ASSETS ||--o{ TRANSACTIONS : "security/gold leg"
    PORTFOLIOS ||--o{ MANUAL_VALUATIONS : "periodic valuations"
    ASSETS ||--o{ MANUAL_VALUATIONS : "manual asset valuation"
    AUTH_USERS ||--o{ QUARTERLY_SNAPSHOTS : "idempotent (user_id, period_key)"
    AUTH_USERS ||--o{ AUDIT_LOGS : "immutable change history"
```

### จุดออกแบบสำคัญในฐานข้อมูล
- **ความแม่นยำทศนิยม (`NUMERIC(20, 8)`):** ใช้ในคอลัมน์จำนวนหุ้น (รองรับเศษหุ้น 7–8 ตำแหน่ง เช่น `0.0206745` จาก Dime!), ราคาต่อหน่วย, ค่าคอมมิชชัน, ภาษี, ค่ากำเหน็จ และอัตราแลกเปลี่ยน
- **Strict Cash Ledger:** ตาราง `cash_accounts` มี `CHECK (current_balance >= 0)` ระดับฐานข้อมูล ห้ามเงินสดติดลบในทุกกรณี
- **Optimistic Concurrency Control:** ทุกตารางธุรกรรมมีคอลัมน์ `version` ที่เพิ่มค่าอัตโนมัติใน trigger `handle_updated_at_and_version()` เพื่อตรวจจับการแก้รายการเดียวกันพร้อมกันจากหลายอุปกรณ์
- **Immutable Audit Trail:** Trigger `record_audit_log()` บันทึก `old_values` และ `new_values` ลง `audit_logs` ทุกครั้งที่มี `INSERT / UPDATE / DELETE`
- **Idempotent Quarterly Snapshot:** ตาราง `quarterly_snapshots` บังคับ `UNIQUE (user_id, period_key)` เพื่อป้องกันการสร้าง Snapshot ซ้ำแม้งาน Cron และ Catch-up จะทำงานซ้อนกัน

---

## 2. Threat & Data-Ownership Model

| ความเสี่ยง / ภัยคุกคาม | มาตรการป้องกันที่วางไว้ |
|---|---|
| **การเข้าถึงข้อมูลข้ามบัญชี (IDOR / Cross-tenant read-write)** | เปิด **Row Level Security (RLS)** บนทุกตารางใน schema `public` โดยบังคับ `auth.uid() = user_id` (และ `auth.uid() = id` บน `profiles`) ตั้งแต่ migration แรก |
| **API Key หลุดไปฝั่งเบราว์เซอร์** | `FINNHUB_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, และ `CRON_SECRET` ไม่มี prefix `NEXT_PUBLIC_` และถูกตรวจผ่าน `getServerEnv()` ที่ throw error ทันทีหากถูกเรียกจากฝั่ง client |
| **การแอบสมัครใช้งานโดยบุคคลภายนอกช่วงใช้ส่วนตัว** | ปิด Public Sign-up ใน Supabase Auth (สร้างบัญชีเจ้าของผ่าน Dashboard/CLI) ในขณะที่ RLS และ schema รองรับ Multi-user ครบถ้วนสำหรับอนาคต |
| **การเขียนทับข้อมูลเงียบ ๆ จาก 2 อุปกรณ์** | ใช้ Supabase Realtime ซิงค์หน้าจอทันที + ตรวจเลข `version` ก่อนบันทึก หาก `version` ไม่ตรงกันให้ขึ้น Conflict Alert |
| **ข้อมูลสูญหายจากการลบหรือแก้ผิดพลาด** | ใช้ Soft Delete (`is_deleted = true`) บน `transactions` + `audit_logs` แบบอ่านอย่างเดียวสำหรับเจ้าของบัญชี + มีระบบ Export JSON/CSV และ `QInvestment.md` |

---

## 3. บัญชีค่าใช้จ่ายและข้อจำกัดโควตา (Free Tier Verification)

| บริการ | แผนที่เลือก | โควตาฟรีหลัก | ข้อจำกัด / แนวทางรับมือ |
|---|---|---|---|
| **Supabase** | Free Plan | DB 500 MB, Auth 50,000 MAU, Realtime 200 concurrent connections, 5 GB egress/เดือน | โปรเจกต์ Free อาจ pause หากไม่มี activity 7 วัน -> ใช้งานปกติหรือยิง cron เบา ๆ และทำ Export Backup สม่ำเสมอ |
| **Vercel** | Hobby (Free) | 100 GB bandwidth/เดือน, Serverless Functions, GitHub Auto-Deploy | ห้ามใช้เชิงพาณิชย์ในแผน Hobby -> เมื่อเปิดให้คนอื่นใช้หรือทำขายให้ประเมินอัปเกรดเป็น Pro |
| **Finnhub** | Free Official API | 60 API calls/นาที สำหรับราคาหุ้น US และ Company Logo | Cache ราคาลง `market_prices` ฝั่ง Server และตั้งรอบเริ่มต้น 15 นาที (ไม่ยิงตรงจากเบราว์เซอร์) |
| **Yahoo Finance** | Server Proxy (Unofficial) | ไม่มี API Key / ฟรีสำหรับกราฟย้อนหลัง, FX, `^GSPC`, `^IXIC`, Spot ทอง-เงิน | อาจมี rate limit หากเรียกถี่ -> เก็บประวัติรายวันลง `market_price_history` เพื่อดึงเฉพาะวันใหม่ที่ขาด |
| **ราคาทองสมาคมฯ (GTA)** | Public Feed ฝั่ง Server | ฟรีสำหรับราคาทองแท่ง/รูปพรรณ 96.5% | Cache ลง `market_prices` พร้อม timestamp และแสดงสถานะ `stale` + ให้กรอกราคาเองได้หากปลายทางล่ม |

---

## 4. ขั้นตอนการรัน Migration และการย้อนกลับ (Rollback)

1. สร้าง Supabase Project แยกเฉพาะสำหรับ `Wealth Investor`
2. รันไฟล์ [`supabase/migrations/20261226000001_initial_schema.sql`](../supabase/migrations/20261226000001_initial_schema.sql) ผ่าน Supabase CLI (`supabase db push`) หรือ SQL Editor
3. กรอกตัวแปรสภาพแวดล้อมใน `.env.local` ตามตัวอย่างใน [`.env.example`](../.env.example)
4. กรณีต้องการย้อนกลับ migration รอบแรกในสภาพแวดล้อมทดสอบ ให้รัน [`supabase/migrations/20261226000001_initial_schema.down.sql`](../supabase/migrations/20261226000001_initial_schema.down.sql)

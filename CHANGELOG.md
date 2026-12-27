# บันทึกเวอร์ชัน — Wealth Investor

## v1.6.0 (2026-12-27) — กราฟ Stacked Bar + Dual Line Chart, ระบบแอนิเมชัน Kinetic Motion และลากจัดลำดับพอร์ต
- **Monthly Diverging Stacked Bar Chart (`MonthlyBarChart.tsx`):** ปรับกราฟรายเดือนเป็น Stacked Bar บนเส้นฐาน `0` แยก 3 ส่วนชัดเจน (เงินลงทุนสุทธิเป็นฐานแท่ง, กำไรสีเขียวซ้อนขึ้นด้านบน, ขาดทุนสีแดงแยกใต้เส้น `0`) พร้อมแถบสรุป 3 ค่าและ Sliding Mode Pill
- **Portfolio Dual Line Chart (`PortfolioChart.tsx`):** เปลี่ยนกราฟมูลค่าพอร์ต vs เงินลงทุนสุทธิเป็นเส้นคู่ล้วน (`LineSeries` ทองทึบ vs ฟ้าประ) พร้อม Live Crosshair Readout แสดงวันที่ มูลค่า เงินต้น และส่วนต่างตามเมาส์/นิ้ว
- **Kinetic Motion System & Auto-slide Carousel (`DashboardCarousel.tsx`, `globals.css`, `ToastProvider.tsx`, `AppShell.tsx`):**
  - อัปเกรด Carousel เป็น Horizontal Sliding Track (`translate3d`), ลากตามนิ้วจริงบนมือถือ, Auto-slide อัตโนมัติทุก 7 วินาที (หยุดอัตโนมัติทันทีเมื่อแตะ/ชี้เมาส์/ซ่อนแท็บ + ปุ่ม Play/Pause), แถบ Progress 7 วินาที และพื้นหลัง Impasto Parallax
  - เพิ่ม Sliding Pill ปุ่มสลับ `THB | USD`, แอนิเมชันเปิด-ปิด Modal ทุกหน้า, Mobile Sheet slide-up, Toast countdown bar และ Hover Lift บนการ์ด (เคารพ `prefers-reduced-motion`)
- **สลับตำแหน่งการ์ดพอร์ต (`PortfoliosClient.tsx`, `portfolios/actions.ts`):** รองรับลากวาง (Drag & Drop) บนเดสก์ท็อปและปุ่มลูกศร `← / →` บนมือถือ บันทึกลำดับลง `portfolios.sort_order` บน Supabase พร้อมซิงค์ลำดับไปยัง Dashboard และ Carousel ทันที

## v1.5.0 (2026-12-26) — ชุดภาพลักษณ์ Dark Luxury ครบชุด (Empty State, ไอคอนพอร์ต 3D และ Avatar สำเร็จรูป)
- เพิ่มภาพประกอบหน้า Empty State สไตล์ Dark Luxury (`public/images/empty-vault.jpg`) แสดงในหน้าข้อมูลว่างทุกหน้าผ่าน `StateViews.tsx`
- เพิ่มชุดไอคอนพอร์ต Custom Luxury 3D โทนทอง-มรกต 4 แบบ (โล่ทอง, ต้นไม้ปันผล, จรวดทอง, ทองคำแท่ง) ใน `PortfolioIconPicker` พร้อมคอมโพเนนต์ `PortfolioIconDisplay` ใช้ได้ทั้งหน้าพอร์ตและ Dashboard คู่กับอีโมจิเดิม
- เพิ่มชุด Avatar สำเร็จรูปสไตล์ Old Money (สิงโตทอง, นกฮูกทอง, Wealth Crest) ให้เลือกใช้งานในหน้า `/settings` คู่กับการอัปโหลดจากแกลลอรี่

## v1.4.1 (2026-12-26) — อัปเกรดภาพลักษณ์ Dark Luxury (พื้นผิวสีน้ำมัน Impasto และไอคอนแอป PWA)
- นำภาพวาดสีน้ำมันโทนน้ำเงินเข้ม-ทองจาก `Asset/Tone/360275_0.jpg` มาจัดทำเป็นพื้นหลังโปร่งแสงหน้าเข้าสู่ระบบ (`/login`) เพื่อประหยัดโทเค็น
- สร้างภาพพื้นผิวสีน้ำมันนามธรรม (`public/images/hero-impasto.jpg`) ด้วย Nano Banana สำหรับพื้นหลัง Dashboard Carousel พร้อมเลเยอร์ gradient ให้ตัวเลขคมชัด
- สร้างไอคอนแอป PWA (`app-icon-192.png`, `app-icon-512.png`) ตัวอักษร W ทอง-มรกต พร้อมอัปเดต `manifest.json`, `layout.tsx`, `AppShell.tsx` และ `/login`

## v1.4.0 (2026-12-26) — เพิ่ม Dashboard Carousel 5 สไลด์หลักบนหน้าภาพรวม

- **Dashboard Overview Carousel 5 สไลด์ (`src/components/dashboard/DashboardCarousel.tsx`):** เพิ่มการ์ดภาพรวมแบบเลื่อนสไลด์บนหน้า Dashboard (`/`) ที่ซิงค์กับปุ่มสลับสกุลเงิน `THB / USD` และอัตราแลกเปลี่ยนสดครบทั้ง 5 สไลด์:
  1. **ภาพรวมความมั่งคั่ง & วันนี้:** มูลค่าสินทรัพย์รวม, กำไร/ขาดทุนวันนี้ (`+▲`/`-▼`), เงินลงทุนสุทธิ และผลตอบแทนรวม
  2. **สรุปรายพอร์ต (Portfolios Pulse):** พอร์ตหลักพร้อมอีโมจิประจำพอร์ต มูลค่า และ % กำไร/ขาดทุน คลิกไปที่ `/portfolios/[id]` ได้ทันที
  3. **หุ้นเด่น & ตัวที่ต้องจับตา (Top Movers):** หุ้นกำไรสูงสุด/ต้องจับตาพร้อมโลโก้ `<AssetLogo />` คลิกไปที่ `/assets/[id]`
  4. **เงินสดพร้อมใช้ & เรตแลกเงินสด:** ยอดเงินสดรวมแยก THB/USD พร้อมเรต `USD/THB` สดและเวลาอัปเดต ลิงก์ไป `/cash`
  5. **เป้าหมายรายปี & ปันผลปีนี้:** แถบความคืบหน้าเป้าหมายรายปีและยอดปันผลรับจริง YTD ลิงก์ไป `/settings` และ `/dividends`
- **รองรับทุกอุปกรณ์และการเข้าถึง:** ปัดนิ้วซ้าย/ขวาบนมือถือ, ปุ่มย้อนกลับ/ถัดไป, แท็บเลือกสไลด์ 5 ปุ่ม (`role="tablist"`), จุดบอกตำแหน่ง, ปุ่มลูกศรคีย์บอร์ด ซ้าย/ขวา และไม่ล้นจอมือถือ 390px
- **ตรวจสอบ QA ผ่านครบ:** `npm run typecheck` และ `npm run build` ผ่าน 0 errors

## v1.3.0 (2026-12-26) — โลโก้หุ้นอัตโนมัติ, ราคาสำรองไม่ติดบล็อก Vercel, ขยายความสูงกราฟ, อัปโหลด Avatar, อีโมจิพอร์ต, ค้นหาสินทรัพย์แบบพิมพ์ และแก้/ลบกระเป๋าเงินสด

- **แก้ราคาตลาดติดบล็อก/Rate-limit บน Vercel (`src/lib/market/yahoo.ts`):** เพิ่มแหล่งดึงราคาและกราฟรายวันสำรองแบบไม่ต้องใช้ API Key ผ่าน **CNBC Quote & Harmony Bars API** และ **Stooq CSV** (พร้อมตรวจจับ HTML และ Timeout `4.5s`) เพื่อให้หุ้นสหรัฐฯ (`WMT`, `MSFT`, `NVDA`, `O` ฯลฯ) และกราฟ `/api/market/history` แสดงราคาจริงได้เสมอแม้ Yahoo Finance บล็อก IP ของ Serverless
- **โลโก้หุ้น/ETF อัตโนมัติ (`src/lib/market/logos.ts`, `src/components/ui/AssetLogo.tsx`):** แสดงโลโก้จริงแบบไล่ลำดับสำรอง (`logo_url` → Parqet → FMP → Monogram สีทอง) ครอบคลุม Dashboard, หน้ารายละเอียดพอร์ต, หน้ารายการ/รายละเอียดสินทรัพย์, ธุรกรรม และช่องค้นหาสินทรัพย์
- **ขยายความสูงกราฟราคาหุ้น (`AssetPriceChart.tsx`, `TradingViewWidget.tsx`):** ปรับความสูงกราฟใน `/assets/[id]` เป็น `h-[420px] sm:h-[480px]` (Lightweight Charts) และ `h-[460px] sm:h-[540px]` (TradingView Widget) ให้อ่านแท่งเทียน หมุดซื้อขาย และอินดิเคเตอร์ได้เต็มตาทั้งเดสก์ท็อปและมือถือ
- **อัปโหลดรูปโปรไฟล์ (Avatar) และอีโมจิประจำพอร์ต:** เพิ่ม Migration `supabase/migrations/20261226000003_profile_avatar_and_portfolio_icon.sql` (`profiles.avatar_url`, `portfolios.icon`), ระบบครอปและย่อรูป `160×160` ฝั่ง Client ในหน้าตั้งค่าพร้อมแสดงใน Sidebar และเมนูมือถือ, และตัวเลือกอีโมจิพอร์ต (`PortfolioIconPicker`) พร้อมสุ่มอีโมจิเริ่มต้นอัตโนมัติ
- **ค้นหาสินทรัพย์แบบพิมพ์ (`AssetSearchCombobox.tsx`):** แทนที่ dropdown `<select>` เดิมในหน้าธุรกรรมด้วย Combobox พิมพ์ค้นหาด้วยสัญลักษณ์/ชื่อพร้อมโลโก้และปุ่มลูกศรคีย์บอร์ด รองรับสินทรัพย์จำนวนมากได้อย่างลื่นไหล
- **ปรับปรุงหน้าเงินสด (`/cash`):** เชื่อมเรต FX สดจาก `resolveLiveMarketPrices`, เพิ่มปุ่มแก้ไขชื่อและลบ/เก็บถาวรกระเป๋าเงินสดบนการ์ดแต่ละใบ (ป้องกันการลบเมื่อยอดคงเหลือ > 0), และนำหมวด "เงินสดไว้ช้อน" ออกจาก UI เพื่อความกระชับ
- **ตรวจสอบ QA ผ่านครบ:** `npm run typecheck`, `npm run build` และทดสอบดึงราคาสดครบทุกแหล่งผ่าน 0 errors

## v1.2.0 (2026-12-26) — แก้ราคา cost_fallback ตรงตลาดจริง, แคชเร็วขึ้น, ปุ่มสลับ THB/USD หน้า Dashboard และปรับข้อความ UI

- **แก้ราคาตลาดขึ้น `cost_fallback` บน Server Components:** เพิ่ม `resolveLiveMarketPrices` พร้อม In-memory TTL Cache (5 นาที), In-flight Request Deduplication และ Timeout `4.5s` ใน `src/lib/market/price-service.ts` เชื่อมเข้าทุกหน้าหลัก (`/`, `/portfolios`, `/portfolios/[id]`, `/assets`, `/assets/[id]`, `/dividends`, `/quarterly`) ให้ดึงราคาตลาดจริงและ FX `USDTHB=X` ทันทีแม้ไม่ได้ตั้ง `SUPABASE_SERVICE_ROLE_KEY` พร้อมเสิร์ฟจากแคชใน `<5ms`
- **ปุ่มสลับสกุลเงินแสดงผล `THB / USD` หน้า Dashboard:** เพิ่มตัวเลือก `THB (฿) | USD ($)` ใน `DashboardClient.tsx` (จำค่าใน `localStorage` แบบ hydration-safe และ memoize ด้วย `useMemo`) สลับการแสดงผล KPI, กำไรขาดทุน, พอร์ต และกราฟทั้งหมดได้ทันที
- **โหลดกราฟราคาย้อนหลังอัตโนมัติใน `/assets/[id]`:** เมื่อยังไม่มีประวัติราคาในฐานข้อมูล ระบบจะเรียก `/api/market/history` อัตโนมัติพร้อมสถานะกำลังโหลดเพื่อให้กราฟ TradingView แสดงผลทันที
- **ปรับข้อความ UI ให้กระชับ:** นำข้อความคำอธิบายที่ไม่จำเป็นออกในหน้าสินทรัพย์และ Modal เพิ่มสินทรัพย์เข้าพอร์ต (คงความแม่นยำทศนิยม 8 ตำแหน่งไว้ครบถ้วน)
- **ตรวจสอบ QA ผ่านครบ:** `npm run typecheck`, `npm run build` และทดสอบดึงราคาสด + แคชผ่านครบถ้วน

## v1.1.1 (2026-12-26) — ดึงอัตราแลกเปลี่ยน USD/THB อัตโนมัติจาก API เป็นหลักในทุกฟอร์ม

- **ดึงเรต USD/THB อัตโนมัติจาก API เป็นหลัก:** เพิ่ม Hook `src/lib/finance/useLiveFxRate.ts` และเชื่อมต่อในฟอร์มเพิ่มสินทรัพย์เข้าพอร์ต (`/portfolios/[id]`), ฟอร์มแลกเงิน (`/cash`) และฟอร์มธุรกรรม USD (`/transactions`) ให้ดึงเรต `USDTHB=X` ล่าสุดจาก `/api/market/prices` อัตโนมัติแทนค่าคงที่ `35.0000` พร้อมปุ่มรีเฟรชและปุ่มสลับกลับไปใช้เรต API เมื่อผู้ใช้แก้ไขเรตแบบ Manual
- **เพิ่มความเสถียรของ FX API ฝั่ง Server:** เสริม try/catch ใน `src/lib/market/price-service.ts` และ `finnhub.ts` ให้คืนค่าราคาสดใน JSON ได้เสมอแม้ไม่ได้ตั้ง `SUPABASE_SERVICE_ROLE_KEY` และเพิ่มแหล่งสำรอง `open.er-api.com` สำหรับ `USDTHB=X` ใน `yahoo.ts` หาก Yahoo Finance ชั่วคราวไม่ตอบสนอง
- **ตรวจสอบ QA ผ่านครบ:** `npm run typecheck` และ `npm run build` ผ่าน 0 errors

## v1.1.0 (2026-12-26) — เพิ่มปุ่มยกยอดสินทรัพย์เข้าพอร์ตในขั้นตอนเดียว และตารางถือครองแบบ Dime!

- **เพิ่มสินทรัพย์เข้าพอร์ตโดยตรงใน `/portfolios/[id]`:** เพิ่มปุ่ม **`+ เพิ่มสินทรัพย์เข้าพอร์ต`** และ Server Action `addHoldingToPortfolioAction` รองรับทั้งโหมด **ยกยอดสินทรัพย์ที่ถืออยู่แล้ว (ไม่หักเงินสดในกระเป๋า)** ที่สร้างรายการ `deposit` + `buy` คู่กันให้ยอดเงินสดสุทธิคงเดิมพร้อมบันทึก `Net Invested Capital` ตรงตามต้นทุนจริงแบบ Dime! และโหมดซื้อจากกระเป๋าเงินสดที่ตรวจยอดเงินสดห้ามติดลบและ `version` อัตโนมัติ
- **ดึงราคาตลาดและ FX อัตโนมัติหลังบันทึก:** เมื่อเพิ่มสินทรัพย์สำเร็จ ระบบยิง `POST /api/market/prices` เพื่ออัปเดตราคาล่าสุดและ `USDTHB=X` ทันทีโดยไม่ต้องกดรีเฟรชเอง
- **ตารางถือครองแบบ Dime!:** อัปเกรดตารางสินทรัพย์ในหน้ารายละเอียดพอร์ตให้แสดงสัดส่วนน้ำหนักพอร์ต (%), จำนวนหุ้นทศนิยมสูงสุด 8 ตำแหน่ง, ราคาปัจจุบันพร้อม `% เปลี่ยน 1 วัน`, ต้นทุนต่อหุ้นและต้นทุนรวม, มูลค่าตลาดทั้ง `THB` และ `≈ USD` และกำไร/ขาดทุนยังไม่เกิดขึ้น (`+▲` / `-▼`)
- **ตรวจสอบ QA ผ่านครบ:** `npm run typecheck` และ `npm run build` ผ่าน 0 errors

## v1.0.1 (2026-12-26) — แก้บั๊กสิทธิ์ตารางสร้างพอร์ต, เพิ่ม Vercel Cron และแถบแจ้งเตือน Offline

- **แก้บั๊กสร้างพอร์ตไม่ได้ (`42501: permission denied`):** เพิ่ม Migration `supabase/migrations/20261226000002_grant_authenticated_privileges.sql` เพื่อกำหนด `GRANT` ระดับ schema/ตารางให้ role `authenticated` (ยังคงบังคับ RLS เจ้าของบัญชีครบถ้วน) และ `service_role`, เพิ่มตัวแปลงข้อผิดพลาดภาษาไทยพร้อมรหัส DB (`src/lib/finance/errors.ts`) ใน actions ทั้ง 4 หน้า (`portfolios`, `cash`, `assets`, `transactions`) และแสดง `<ErrorState>` เมื่ออ่านฐานข้อมูลไม่สำเร็จแทนการซ่อนเป็นหน้าว่าง
- **ตั้งเวลาภาพถ่ายยอดรายไตรมาสอัตโนมัติ (Vercel Cron):** เพิ่ม `vercel.json` ตั้งเวลาเรียก `/api/cron/quarterly-snapshot` สิ้นไตรมาส (`0 17 31 3,12 *` และ `0 17 30 6,9 *` UTC = เที่ยงคืนเวลาประเทศไทย, รองรับแผน Vercel Hobby) พร้อมปรับการคำนวณงวดไตรมาสและวันที่ใน `route.ts` ให้ตรงกับเขตเวลา `Asia/Bangkok`
- **แถบแจ้งเตือนออฟไลน์สำหรับมือถือ/PWA:** เพิ่ม `src/components/layout/OfflineBanner.tsx` ใน `AppShell.tsx` แจ้งเตือนเมื่อไม่มีอินเทอร์เน็ตและซ่อนอัตโนมัติพร้อม Toast เมื่อกลับมาออนไลน์โดยไม่ล้นจอมือถือ
- **ตรวจสอบ QA ผ่านครบ:** `npm run typecheck` และ `npm run build` ผ่าน 0 errors

## v1.0.0 (2026-12-26) — Sessions 3–9 (MVP Core + Phase 2 + QA)

### Session 3 — พอร์ตการลงทุน บัญชีเงินสด และ Ledger พื้นฐาน
- สร้างระบบจัดการหลายพอร์ต (`/portfolios`, `/portfolios/[id]`) รองรับพอร์ตลงทุนหลัก ทองคำ/โลหะมีค่า สินทรัพย์ออมประเมินเอง และพอร์ต Options แบบน้ำหนักเบา พร้อมตัวเลือก `include_in_dashboard` / `include_in_quarterly_snapshot` และการตรวจ `version` กันแก้ชนกัน
- สร้างบัญชีเงินสดหลายกระเป๋าต่อพอร์ต (`/cash`) แยก THB/USD และบทบาท (`main`, `dip_reserve`, `dividend_pool`, `other`) รองรับฝาก ถอน โอนภายใน (ไม่นับเป็นเงินฝากใหม่หรือกำไร) และแลกเงิน 2 ขา (เก็บอัตราและค่าธรรมเนียม) พร้อมบังคับยอดเงินสดห้ามติดลบ

### Session 4 — สินทรัพย์ ธุรกรรมลงทุน และ Audit Trail
- สร้างเอนจินคำนวณการเงินความแม่นยำทศนิยม 8 ตำแหน่ง (`src/lib/finance/*`) คำนวณต้นทุนเฉลี่ยถ่วงน้ำหนัก (Weighted Average Cost) รวมค่าธรรมเนียม คงต้นทุนเฉลี่ยเมื่อขายบางส่วน แยกกำไรราคา/ค่าเงิน (FX P/L) แยก `Simple Return %` กับ `Time-Weighted Return (TWR)` และแยกต้นทุนทองรูปพรรณรวมค่ากำเหน็จกับมูลค่ารับซื้อคืน
- สร้างหน้าสินทรัพย์และรายละเอียดสินทรัพย์ (`/assets`, `/assets/[id]`) รองรับหุ้น/ETF สหรัฐฯ ทองคำแท่ง ทองรูปพรรณ เงิน และสินทรัพย์ประเมินเอง (Manual Valuations ย้อนหลัง ไม่คิดดอกเบี้ยอัตโนมัติ)
- สร้างศูนย์ธุรกรรม (`/transactions`) รองรับซื้อ ขาย ปันผล (แยกก่อนภาษี/ภาษีหัก ณ ที่จ่าย/รับสุทธิ) ค่าธรรมเนียมแบบ Dime! แตกพาร์ โบนัสหุ้น โอนสินทรัพย์ Soft Delete พร้อมคืนยอดเงินสด ดูประวัติ Audit Log และย้อนกลับรายการได้

### Session 5 — เอนจินราคาตลาด, FX, ทองสมาคมฯ และ Realtime Sync
- สร้างระบบดึงราคาตลาดฝั่ง Server (`src/lib/market/*`, `/api/market/prices`, `/api/market/history`) ผสาน Finnhub Official API (พร้อม Company Logo) และ Yahoo Finance Proxy (หุ้น/ETF, ดัชนี `^GSPC`/`^IXIC`, ค่าเงิน `USDTHB=X`, Spot `GC=F`/`SI=F` และกราฟรายวัน `1W/1M/3M/6M/1Y/ALL`) รวมถึงราคาทองสมาคมฯ 96.5% (`GTA_BAR_BUY`, `GTA_ORNAMENT_BUY`) พร้อม Cache, Rate-limit TTL และสถานะ `stale` เมื่อปลายทางขัดข้อง
- สร้าง Hook `useRealtimeSync` ซิงค์ข้อมูลข้ามอุปกรณ์ผ่าน Supabase Realtime (`portfolios`, `cash_accounts`, `transactions`, `manual_valuations`, `market_prices`) แบบ debounced

### Sessions 6–8 — Dashboard, TradingView Charts, ปันผล, รายไตรมาส และ Export
- สร้าง Dashboard เต็มรูปแบบ (`/`) แสดง KPI รวมความมั่งคั่ง เงินลงทุนสุทธิ ผลตอบแทนแยก Realized/Unrealized/Net Dividends/FX P/L (`+▲`/`-▼`), กราฟ TradingView `lightweight-charts` v5 เทียบ S&P 500 & Nasdaq, กราฟแท่ง Investment vs Profit & Monthly P/L, สัดส่วนสินทรัพย์ Donut Chart, Best/Worst Performers, การ์ดเป้าหมายรายปีแบบพับได้ และแผง Forecast (ระบุชัดว่าเป็นประมาณการแยกจากข้อมูลจริง)
- สร้างศูนย์ปันผล (`/dividends`) ปฏิทิน 12 เดือน แยกยอดรับจริง (YTD/เฉลี่ยรายเดือน/รายปี) ออกจากปันผลประมาณการ
- สร้างระบบภาพถ่ายยอดรายไตรมาส (`/quarterly`, `/api/cron/quarterly-snapshot`) รองรับทั้ง Vercel Cron (`CRON_SECRET`) และสร้าง/Catch-up ด้วยตนเองแบบ Idempotent (`ON CONFLICT user_id, period_key`) เปรียบเทียบ Q/Q & Y/Y และส่งออกรายงาน Obsidian **`QInvestment.md`** พร้อม YAML frontmatter
- เพิ่มระบบสำรองข้อมูล `/api/export` ดาวน์โหลดได้ทั้ง JSON และ CSV (UTF-8 BOM) พร้อมแผงสถานะผู้ให้บริการราคาและ Audit Log ในหน้าตั้งค่า (`/settings`)

### Session 9 — การทดสอบ QA และการแก้ไขก่อนปล่อยเวอร์ชัน
- ตรวจผ่าน `tsc --noEmit`, `next build`, การทดสอบคณิตศาสตร์การเงิน (WAC, TWR, FX P/L, ทองรูปพรรณ, เงินสดห้ามติดลบ), ความปลอดภัย Secret Key/RLS และทดสอบหน้าเว็บจริงบน Desktop (1280×800) และ Mobile (390×844) โดยไม่พบ Console/Hydration Error หรือจอเกินขอบ
- **แก้ไขจากการตรวจ QA:** เชื่อม `AssetPriceChart` (พร้อมหมุดซื้อ/ขาย/ปันผล เส้นต้นทุนเฉลี่ย และแท็บ TradingView) เข้ากับหน้า `/assets/[id]` และปรับ `src/middleware.ts` ให้ `/api/*` รีเฟรช session cookie แล้วส่งผ่านไปยัง API route แทนการ redirect `307 -> /login` เพื่อให้ Vercel Cron (`CRON_SECRET`) และ API `401 JSON` ทำงานได้ถูกต้อง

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

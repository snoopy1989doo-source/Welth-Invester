-- =============================================================================
-- Wealth Investor — Rollback Script for 20261226000001_initial_schema.sql
-- ใช้เฉพาะกรณีต้องการย้อนกลับ migration รอบแรกในสภาพแวดล้อมทดสอบ/ตั้งต้นเท่านั้น
-- คำเตือน: จะลบข้อมูลทั้งหมดในตาราง public ของ Wealth Investor
-- =============================================================================

drop trigger if exists on_auth_user_created on auth.users;

drop table if exists public.audit_logs cascade;
drop table if exists public.quarterly_snapshots cascade;
drop table if exists public.market_price_history cascade;
drop table if exists public.market_prices cascade;
drop table if exists public.manual_valuations cascade;
drop table if exists public.transactions cascade;
drop table if exists public.assets cascade;
drop table if exists public.cash_accounts cascade;
drop table if exists public.portfolios cascade;
drop table if exists public.profiles cascade;

drop function if exists public.record_audit_log() cascade;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.handle_updated_at_and_version() cascade;

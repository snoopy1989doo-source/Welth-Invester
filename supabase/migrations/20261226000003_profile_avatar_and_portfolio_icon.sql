-- =============================================================================
-- Wealth Investor — v1.3.0 Profile Avatar & Portfolio Emoji/Icon
-- Adds nullable `avatar_url` to `public.profiles` and `icon` to `public.portfolios`.
-- Safe to run multiple times (`IF NOT EXISTS`).
-- =============================================================================

alter table public.profiles
  add column if not exists avatar_url text;

alter table public.portfolios
  add column if not exists icon text;

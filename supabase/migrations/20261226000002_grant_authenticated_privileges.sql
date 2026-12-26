-- =============================================================================
-- Wealth Investor — Grant Table & Schema Privileges for Authenticated Role
-- Fixes PostgreSQL 42501 ("permission denied for table ...") on Supabase
-- projects where default public table grants are not automatically applied.
-- Row Level Security (RLS) policies on every table remain strictly enforced.
-- =============================================================================

grant usage on schema public to authenticated, service_role;

-- Owner-scoped read/write tables (enforced by RLS auth.uid() = user_id / id)
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.portfolios to authenticated;
grant select, insert, update, delete on table public.cash_accounts to authenticated;
grant select, insert, update, delete on table public.assets to authenticated;
grant select, insert, update, delete on table public.transactions to authenticated;
grant select, insert, update, delete on table public.manual_valuations to authenticated;
grant select, insert, update, delete on table public.quarterly_snapshots to authenticated;

-- Read-only tables for authenticated users (writes via trigger or service_role)
grant select on table public.audit_logs to authenticated;
grant select on table public.market_prices to authenticated;
grant select on table public.market_price_history to authenticated;

-- Full server-side access for service_role (cron & market price cache)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to authenticated, service_role;

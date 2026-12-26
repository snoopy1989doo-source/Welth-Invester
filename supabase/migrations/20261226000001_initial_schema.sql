-- =============================================================================
-- Wealth Investor — Session 1 Initial Database Schema
-- PostgreSQL / Supabase Migration (Up)
-- Precision: NUMERIC(20, 8) for fractional shares, cash, FX, and gold weight
-- Security: Row Level Security (RLS) enforced on every exposed table
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Utility Trigger Functions (updated_at + optimistic version + audit log)
-- -----------------------------------------------------------------------------

create or replace function public.handle_updated_at_and_version()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. User Profiles & Settings
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  base_currency text not null default 'THB' check (base_currency in ('THB', 'USD')),
  timezone text not null default 'Asia/Bangkok',
  price_refresh_minutes integer not null default 15 check (price_refresh_minutes in (5, 15, 60)),
  annual_investment_goal numeric(20, 2) check (annual_investment_goal is null or annual_investment_goal >= 0),
  annual_wealth_goal numeric(20, 2) check (annual_wealth_goal is null or annual_wealth_goal >= 0),
  show_goal_card boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at_and_version();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3. Portfolios (Investment, Gold/Precious, Manual Savings, Options Lightweight)
-- -----------------------------------------------------------------------------

create table public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  portfolio_type text not null default 'investment'
    check (portfolio_type in ('investment', 'gold_precious', 'manual_savings', 'options_lightweight')),
  default_currency text not null default 'THB' check (default_currency in ('THB', 'USD')),
  include_in_dashboard boolean not null default true,
  include_in_quarterly_snapshot boolean not null default true,
  description text,
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create index idx_portfolios_user on public.portfolios (user_id, sort_order);

create trigger trg_portfolios_updated_at
  before update on public.portfolios
  for each row execute function public.handle_updated_at_and_version();

-- -----------------------------------------------------------------------------
-- 4. Cash Accounts (Strict Non-Negative Balance per Portfolio Wallet)
-- -----------------------------------------------------------------------------

create table public.cash_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  portfolio_id uuid not null references public.portfolios (id) on delete restrict,
  name text not null,
  wallet_role text not null default 'main'
    check (wallet_role in ('main', 'dip_reserve', 'dividend_pool', 'other')),
  currency text not null check (currency in ('THB', 'USD')),
  current_balance numeric(20, 8) not null default 0 check (current_balance >= 0),
  is_archived boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, portfolio_id, name)
);

create index idx_cash_accounts_user_portfolio on public.cash_accounts (user_id, portfolio_id);

create trigger trg_cash_accounts_updated_at
  before update on public.cash_accounts
  for each row execute function public.handle_updated_at_and_version();

-- -----------------------------------------------------------------------------
-- 5. Assets Master (US Stocks/ETFs, Gold Bar/Ornament, Silver, Manual Assets)
-- -----------------------------------------------------------------------------

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null,
  name text not null,
  asset_class text not null
    check (asset_class in ('us_stock', 'us_etf', 'gold_bar', 'gold_ornament', 'silver', 'manual_asset')),
  exchange text,
  currency text not null check (currency in ('THB', 'USD')),
  logo_url text,
  purity numeric(6, 4) check (purity is null or (purity > 0 and purity <= 1)),
  weight_unit text check (weight_unit is null or weight_unit in ('baht_gold', 'gram', 'troy_oz')),
  price_provider text not null default 'manual'
    check (price_provider in ('finnhub', 'yahoo', 'gta_th', 'manual')),
  is_archived boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, symbol, asset_class)
);

create index idx_assets_user_class on public.assets (user_id, asset_class);

create trigger trg_assets_updated_at
  before update on public.assets
  for each row execute function public.handle_updated_at_and_version();

-- -----------------------------------------------------------------------------
-- 6. Unified Transactions Ledger (Single Source of Truth)
-- -----------------------------------------------------------------------------

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  portfolio_id uuid not null references public.portfolios (id) on delete restrict,
  cash_account_id uuid references public.cash_accounts (id) on delete restrict,
  counter_cash_account_id uuid references public.cash_accounts (id) on delete restrict,
  asset_id uuid references public.assets (id) on delete restrict,
  transfer_group_id uuid,
  tx_type text not null check (
    tx_type in (
      'deposit',
      'withdrawal',
      'internal_transfer',
      'fx_exchange',
      'buy',
      'sell',
      'dividend',
      'fee',
      'tax',
      'stock_split',
      'stock_bonus',
      'asset_transfer'
    )
  ),
  trade_date date not null,
  executed_at timestamptz not null default now(),
  quantity numeric(20, 8),
  unit_price numeric(20, 8),
  gross_amount numeric(20, 8) not null default 0,
  commission numeric(20, 8) not null default 0 check (commission >= 0),
  vat_tax numeric(20, 8) not null default 0 check (vat_tax >= 0),
  other_fees numeric(20, 8) not null default 0 check (other_fees >= 0),
  withholding_tax numeric(20, 8) not null default 0 check (withholding_tax >= 0),
  making_charge numeric(20, 8) not null default 0 check (making_charge >= 0),
  net_amount numeric(20, 8) not null default 0,
  currency text not null check (currency in ('THB', 'USD')),
  fx_rate_to_base numeric(20, 8) check (fx_rate_to_base is null or fx_rate_to_base > 0),
  counter_amount numeric(20, 8),
  counter_currency text check (counter_currency is null or counter_currency in ('THB', 'USD')),
  split_ratio numeric(20, 8) check (split_ratio is null or split_ratio > 0),
  notes text,
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_transactions_user_date on public.transactions (user_id, trade_date desc) where is_deleted = false;
create index idx_transactions_portfolio on public.transactions (user_id, portfolio_id, trade_date desc) where is_deleted = false;
create index idx_transactions_asset on public.transactions (user_id, asset_id, trade_date asc) where is_deleted = false;
create index idx_transactions_transfer_group on public.transactions (transfer_group_id) where transfer_group_id is not null;

create trigger trg_transactions_updated_at
  before update on public.transactions
  for each row execute function public.handle_updated_at_and_version();

-- -----------------------------------------------------------------------------
-- 7. Manual Valuations (Savings, PVD, NSF, SSO, and Lightweight Options Buckets)
-- -----------------------------------------------------------------------------

create table public.manual_valuations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  portfolio_id uuid not null references public.portfolios (id) on delete restrict,
  asset_id uuid references public.assets (id) on delete restrict,
  valuation_date date not null,
  valuation_amount numeric(20, 8) not null check (valuation_amount >= 0),
  currency text not null check (currency in ('THB', 'USD')),
  fx_rate_to_base numeric(20, 8) check (fx_rate_to_base is null or fx_rate_to_base > 0),
  notes text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_manual_valuations_lookup
  on public.manual_valuations (user_id, portfolio_id, asset_id, valuation_date desc);

create trigger trg_manual_valuations_updated_at
  before update on public.manual_valuations
  for each row execute function public.handle_updated_at_and_version();

-- -----------------------------------------------------------------------------
-- 8. Market Price Cache & Daily History (Written Server-Side Only)
-- -----------------------------------------------------------------------------

create table public.market_prices (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  provider text not null check (provider in ('finnhub', 'yahoo', 'gta_th')),
  price numeric(20, 8) not null,
  previous_close numeric(20, 8),
  currency text not null check (currency in ('THB', 'USD')),
  as_of timestamptz not null,
  fetched_at timestamptz not null default now(),
  is_delayed boolean not null default false,
  status text not null default 'ok' check (status in ('ok', 'stale', 'error')),
  error_message text,
  unique (symbol, provider)
);

create index idx_market_prices_symbol on public.market_prices (symbol);

create table public.market_price_history (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  price_date date not null,
  open_price numeric(20, 8),
  high_price numeric(20, 8),
  low_price numeric(20, 8),
  close_price numeric(20, 8) not null,
  currency text not null check (currency in ('THB', 'USD')),
  provider text not null check (provider in ('finnhub', 'yahoo', 'gta_th')),
  unique (symbol, price_date)
);

create index idx_market_price_history_symbol_date
  on public.market_price_history (symbol, price_date desc);

-- -----------------------------------------------------------------------------
-- 9. Quarterly Snapshots (Idempotent per User + Quarter for QInvestment.md)
-- -----------------------------------------------------------------------------

create table public.quarterly_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  period_key text not null check (period_key ~ '^[0-9]{4}-Q[1-4]$'),
  snapshot_date date not null,
  base_currency text not null default 'THB' check (base_currency in ('THB', 'USD')),
  fx_usd_thb numeric(20, 8) not null check (fx_usd_thb > 0),
  total_assets_value numeric(20, 2) not null,
  net_invested_capital numeric(20, 2) not null,
  realized_pl numeric(20, 2) not null default 0,
  unrealized_pl numeric(20, 2) not null default 0,
  net_dividends numeric(20, 2) not null default 0,
  fx_pl numeric(20, 2) not null default 0,
  twr_percent numeric(12, 6),
  sp500_return_percent numeric(12, 6),
  nasdaq_return_percent numeric(12, 6),
  payload_json jsonb not null default '{}'::jsonb,
  markdown_report text,
  source text not null default 'cron' check (source in ('cron', 'catchup', 'manual')),
  created_at timestamptz not null default now(),
  unique (user_id, period_key)
);

create index idx_quarterly_snapshots_user_period
  on public.quarterly_snapshots (user_id, period_key desc);

-- -----------------------------------------------------------------------------
-- 10. Immutable Audit Logs (Audit Trail & Revert Support)
-- -----------------------------------------------------------------------------

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'REVERT')),
  old_values jsonb,
  new_values jsonb,
  reason text,
  changed_by uuid references auth.users (id),
  changed_at timestamptz not null default now()
);

create index idx_audit_logs_user_time on public.audit_logs (user_id, changed_at desc);
create index idx_audit_logs_record on public.audit_logs (table_name, record_id, changed_at desc);

create or replace function public.record_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_record_id uuid;
begin
  if tg_op = 'INSERT' then
    v_user_id := new.user_id;
    v_record_id := new.id;
    insert into public.audit_logs (user_id, table_name, record_id, action, old_values, new_values, changed_by)
    values (v_user_id, tg_table_name, v_record_id, 'INSERT', null, to_jsonb(new), coalesce(auth.uid(), v_user_id));
    return new;
  elsif tg_op = 'UPDATE' then
    v_user_id := new.user_id;
    v_record_id := new.id;
    insert into public.audit_logs (user_id, table_name, record_id, action, old_values, new_values, changed_by)
    values (v_user_id, tg_table_name, v_record_id, 'UPDATE', to_jsonb(old), to_jsonb(new), coalesce(auth.uid(), v_user_id));
    return new;
  elsif tg_op = 'DELETE' then
    v_user_id := old.user_id;
    v_record_id := old.id;
    insert into public.audit_logs (user_id, table_name, record_id, action, old_values, new_values, changed_by)
    values (v_user_id, tg_table_name, v_record_id, 'DELETE', to_jsonb(old), null, coalesce(auth.uid(), v_user_id));
    return old;
  end if;
  return null;
end;
$$;

create trigger trg_audit_portfolios
  after insert or update or delete on public.portfolios
  for each row execute function public.record_audit_log();

create trigger trg_audit_cash_accounts
  after insert or update or delete on public.cash_accounts
  for each row execute function public.record_audit_log();

create trigger trg_audit_assets
  after insert or update or delete on public.assets
  for each row execute function public.record_audit_log();

create trigger trg_audit_transactions
  after insert or update or delete on public.transactions
  for each row execute function public.record_audit_log();

create trigger trg_audit_manual_valuations
  after insert or update or delete on public.manual_valuations
  for each row execute function public.record_audit_log();

-- -----------------------------------------------------------------------------
-- 11. Row Level Security (RLS) — Mandatory on ALL Tables
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.portfolios enable row level security;
alter table public.cash_accounts enable row level security;
alter table public.assets enable row level security;
alter table public.transactions enable row level security;
alter table public.manual_valuations enable row level security;
alter table public.market_prices enable row level security;
alter table public.market_price_history enable row level security;
alter table public.quarterly_snapshots enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Portfolios
create policy "portfolios_all_own" on public.portfolios
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Cash Accounts
create policy "cash_accounts_all_own" on public.cash_accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Assets
create policy "assets_all_own" on public.assets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Transactions
create policy "transactions_all_own" on public.transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Manual Valuations
create policy "manual_valuations_all_own" on public.manual_valuations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Quarterly Snapshots
create policy "quarterly_snapshots_all_own" on public.quarterly_snapshots
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Audit Logs (Read-only for owner; writes happen via trigger/security definer)
create policy "audit_logs_select_own" on public.audit_logs
  for select using (auth.uid() = user_id);

-- Market Prices & History (Read-only for authenticated users; server service_role writes)
create policy "market_prices_select_authenticated" on public.market_prices
  for select to authenticated using (true);

create policy "market_price_history_select_authenticated" on public.market_price_history
  for select to authenticated using (true);

-- -----------------------------------------------------------------------------
-- 12. Supabase Realtime Publication (Multi-device Real-time Sync)
-- -----------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.portfolios;
    alter publication supabase_realtime add table public.cash_accounts;
    alter publication supabase_realtime add table public.transactions;
    alter publication supabase_realtime add table public.manual_valuations;
    alter publication supabase_realtime add table public.market_prices;
  end if;
end $$;

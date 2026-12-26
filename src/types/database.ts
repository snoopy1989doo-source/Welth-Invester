export type CurrencyCode = "THB" | "USD";

export type PortfolioType =
  | "investment"
  | "gold_precious"
  | "manual_savings"
  | "options_lightweight";

export type WalletRole = "main" | "dip_reserve" | "dividend_pool" | "other";

export type AssetClass =
  | "us_stock"
  | "us_etf"
  | "gold_bar"
  | "gold_ornament"
  | "silver"
  | "manual_asset";

export type WeightUnit = "baht_gold" | "gram" | "troy_oz";

export type PriceProvider = "finnhub" | "yahoo" | "gta_th" | "manual";

export type TransactionType =
  | "deposit"
  | "withdrawal"
  | "internal_transfer"
  | "fx_exchange"
  | "buy"
  | "sell"
  | "dividend"
  | "fee"
  | "tax"
  | "stock_split"
  | "stock_bonus"
  | "asset_transfer";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          base_currency: CurrencyCode;
          timezone: string;
          price_refresh_minutes: 5 | 15 | 60;
          annual_investment_goal: string | null;
          annual_wealth_goal: string | null;
          show_goal_card: boolean;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          avatar_url?: string | null;
          base_currency?: CurrencyCode;
          timezone?: string;
          price_refresh_minutes?: 5 | 15 | 60;
          annual_investment_goal?: string | null;
          annual_wealth_goal?: string | null;
          show_goal_card?: boolean;
        };
        Update: {
          display_name?: string | null;
          avatar_url?: string | null;
          base_currency?: CurrencyCode;
          timezone?: string;
          price_refresh_minutes?: 5 | 15 | 60;
          annual_investment_goal?: string | null;
          annual_wealth_goal?: string | null;
          show_goal_card?: boolean;
        };
        Relationships: [];
      };
      portfolios: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          icon: string | null;
          portfolio_type: PortfolioType;
          default_currency: CurrencyCode;
          include_in_dashboard: boolean;
          include_in_quarterly_snapshot: boolean;
          description: string | null;
          sort_order: number;
          is_archived: boolean;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          icon?: string | null;
          portfolio_type?: PortfolioType;
          default_currency?: CurrencyCode;
          include_in_dashboard?: boolean;
          include_in_quarterly_snapshot?: boolean;
          description?: string | null;
          sort_order?: number;
          is_archived?: boolean;
        };
        Update: {
          name?: string;
          icon?: string | null;
          portfolio_type?: PortfolioType;
          default_currency?: CurrencyCode;
          include_in_dashboard?: boolean;
          include_in_quarterly_snapshot?: boolean;
          description?: string | null;
          sort_order?: number;
          is_archived?: boolean;
        };
        Relationships: [];
      };
      cash_accounts: {
        Row: {
          id: string;
          user_id: string;
          portfolio_id: string;
          name: string;
          wallet_role: WalletRole;
          currency: CurrencyCode;
          current_balance: string;
          is_archived: boolean;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          portfolio_id: string;
          name: string;
          wallet_role?: WalletRole;
          currency: CurrencyCode;
          current_balance?: string;
          is_archived?: boolean;
        };
        Update: {
          name?: string;
          wallet_role?: WalletRole;
          current_balance?: string;
          is_archived?: boolean;
        };
        Relationships: [];
      };
      assets: {
        Row: {
          id: string;
          user_id: string;
          symbol: string;
          name: string;
          asset_class: AssetClass;
          exchange: string | null;
          currency: CurrencyCode;
          logo_url: string | null;
          purity: string | null;
          weight_unit: WeightUnit | null;
          price_provider: PriceProvider;
          is_archived: boolean;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          symbol: string;
          name: string;
          asset_class: AssetClass;
          exchange?: string | null;
          currency: CurrencyCode;
          logo_url?: string | null;
          purity?: string | null;
          weight_unit?: WeightUnit | null;
          price_provider?: PriceProvider;
          is_archived?: boolean;
        };
        Update: {
          symbol?: string;
          name?: string;
          exchange?: string | null;
          logo_url?: string | null;
          purity?: string | null;
          weight_unit?: WeightUnit | null;
          price_provider?: PriceProvider;
          is_archived?: boolean;
        };
        Relationships: [];
      };
      transactions: {
        Row: {
          id: string;
          user_id: string;
          portfolio_id: string;
          cash_account_id: string | null;
          counter_cash_account_id: string | null;
          asset_id: string | null;
          transfer_group_id: string | null;
          tx_type: TransactionType;
          trade_date: string;
          executed_at: string;
          quantity: string | null;
          unit_price: string | null;
          gross_amount: string;
          commission: string;
          vat_tax: string;
          other_fees: string;
          withholding_tax: string;
          making_charge: string;
          net_amount: string;
          currency: CurrencyCode;
          fx_rate_to_base: string | null;
          counter_amount: string | null;
          counter_currency: CurrencyCode | null;
          split_ratio: string | null;
          notes: string | null;
          is_deleted: boolean;
          deleted_at: string | null;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          portfolio_id: string;
          cash_account_id?: string | null;
          counter_cash_account_id?: string | null;
          asset_id?: string | null;
          transfer_group_id?: string | null;
          tx_type: TransactionType;
          trade_date: string;
          executed_at?: string;
          quantity?: string | null;
          unit_price?: string | null;
          gross_amount?: string;
          commission?: string;
          vat_tax?: string;
          other_fees?: string;
          withholding_tax?: string;
          making_charge?: string;
          net_amount?: string;
          currency: CurrencyCode;
          fx_rate_to_base?: string | null;
          counter_amount?: string | null;
          counter_currency?: CurrencyCode | null;
          split_ratio?: string | null;
          notes?: string | null;
          is_deleted?: boolean;
        };
        Update: {
          portfolio_id?: string;
          cash_account_id?: string | null;
          counter_cash_account_id?: string | null;
          asset_id?: string | null;
          tx_type?: TransactionType;
          trade_date?: string;
          quantity?: string | null;
          unit_price?: string | null;
          gross_amount?: string;
          commission?: string;
          vat_tax?: string;
          other_fees?: string;
          withholding_tax?: string;
          making_charge?: string;
          net_amount?: string;
          currency?: CurrencyCode;
          fx_rate_to_base?: string | null;
          counter_amount?: string | null;
          counter_currency?: CurrencyCode | null;
          split_ratio?: string | null;
          notes?: string | null;
          is_deleted?: boolean;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      manual_valuations: {
        Row: {
          id: string;
          user_id: string;
          portfolio_id: string;
          asset_id: string | null;
          valuation_date: string;
          valuation_amount: string;
          currency: CurrencyCode;
          fx_rate_to_base: string | null;
          notes: string | null;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          portfolio_id: string;
          asset_id?: string | null;
          valuation_date: string;
          valuation_amount: string;
          currency: CurrencyCode;
          fx_rate_to_base?: string | null;
          notes?: string | null;
        };
        Update: {
          valuation_date?: string;
          valuation_amount?: string;
          currency?: CurrencyCode;
          fx_rate_to_base?: string | null;
          notes?: string | null;
        };
        Relationships: [];
      };
      market_prices: {
        Row: {
          id: string;
          symbol: string;
          provider: Exclude<PriceProvider, "manual">;
          price: string;
          previous_close: string | null;
          currency: CurrencyCode;
          as_of: string;
          fetched_at: string;
          is_delayed: boolean;
          status: "ok" | "stale" | "error";
          error_message: string | null;
        };
        Insert: {
          symbol: string;
          provider: Exclude<PriceProvider, "manual">;
          price: string;
          previous_close?: string | null;
          currency: CurrencyCode;
          as_of: string;
          is_delayed?: boolean;
          status?: "ok" | "stale" | "error";
          error_message?: string | null;
        };
        Update: {
          price?: string;
          previous_close?: string | null;
          currency?: CurrencyCode;
          as_of?: string;
          is_delayed?: boolean;
          status?: "ok" | "stale" | "error";
          error_message?: string | null;
        };
        Relationships: [];
      };
      market_price_history: {
        Row: {
          id: string;
          symbol: string;
          price_date: string;
          open_price: string | null;
          high_price: string | null;
          low_price: string | null;
          close_price: string;
          currency: CurrencyCode;
          provider: Exclude<PriceProvider, "manual">;
        };
        Insert: {
          symbol: string;
          price_date: string;
          open_price?: string | null;
          high_price?: string | null;
          low_price?: string | null;
          close_price: string;
          currency: CurrencyCode;
          provider: Exclude<PriceProvider, "manual">;
        };
        Update: {
          open_price?: string | null;
          high_price?: string | null;
          low_price?: string | null;
          close_price?: string;
        };
        Relationships: [];
      };
      quarterly_snapshots: {
        Row: {
          id: string;
          user_id: string;
          period_key: string;
          snapshot_date: string;
          base_currency: CurrencyCode;
          fx_usd_thb: string;
          total_assets_value: string;
          net_invested_capital: string;
          realized_pl: string;
          unrealized_pl: string;
          net_dividends: string;
          fx_pl: string;
          twr_percent: string | null;
          sp500_return_percent: string | null;
          nasdaq_return_percent: string | null;
          payload_json: Json;
          markdown_report: string | null;
          source: "cron" | "catchup" | "manual";
          created_at: string;
        };
        Insert: {
          user_id: string;
          period_key: string;
          snapshot_date: string;
          base_currency?: CurrencyCode;
          fx_usd_thb: string;
          total_assets_value: string;
          net_invested_capital: string;
          realized_pl?: string;
          unrealized_pl?: string;
          net_dividends?: string;
          fx_pl?: string;
          twr_percent?: string | null;
          sp500_return_percent?: string | null;
          nasdaq_return_percent?: string | null;
          payload_json?: Json;
          markdown_report?: string | null;
          source?: "cron" | "catchup" | "manual";
        };
        Update: {
          payload_json?: Json;
          markdown_report?: string | null;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          user_id: string;
          table_name: string;
          record_id: string;
          action: "INSERT" | "UPDATE" | "DELETE" | "REVERT";
          old_values: Json | null;
          new_values: Json | null;
          reason: string | null;
          changed_by: string | null;
          changed_at: string;
        };
        Insert: {
          user_id: string;
          table_name: string;
          record_id: string;
          action: "INSERT" | "UPDATE" | "DELETE" | "REVERT";
          old_values?: Json | null;
          new_values?: Json | null;
          reason?: string | null;
          changed_by?: string | null;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

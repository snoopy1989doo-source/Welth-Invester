import type {
  AssetClass,
  CurrencyCode,
  Database,
  PortfolioType,
  PriceProvider,
  WalletRole,
} from "@/types/database";
import { convertCurrency, roundTo, toNum } from "./decimal";

export type PortfolioRow = Database["public"]["Tables"]["portfolios"]["Row"];
export type CashAccountRow = Database["public"]["Tables"]["cash_accounts"]["Row"];
export type AssetRow = Database["public"]["Tables"]["assets"]["Row"];
export type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
export type ManualValuationRow = Database["public"]["Tables"]["manual_valuations"]["Row"];
export type MarketPriceRow = Database["public"]["Tables"]["market_prices"]["Row"];

export interface MarketPriceSnapshot {
  symbol: string;
  price: number;
  previousClose: number | null;
  currency: CurrencyCode;
  asOf: string;
  provider: Exclude<PriceProvider, "manual">;
  status: "ok" | "stale" | "error";
  isDelayed: boolean;
}

export interface CashSufficiencyResult {
  sufficient: boolean;
  currentBalance: number;
  requiredAmount: number;
  shortfall: number;
}

/**
 * Strictly validates that a cash withdrawal/purchase/transfer will not push
 * the wallet below zero (matches DB CHECK current_balance >= 0).
 */
export function validateCashSufficiency(
  currentBalance: number | string,
  requiredOutflow: number | string
): CashSufficiencyResult {
  const bal = roundTo(toNum(currentBalance, 0), 8);
  const req = roundTo(Math.max(0, toNum(requiredOutflow, 0)), 8);
  const remaining = roundTo(bal - req, 8);
  if (remaining >= 0) {
    return {
      sufficient: true,
      currentBalance: bal,
      requiredAmount: req,
      shortfall: 0,
    };
  }
  return {
    sufficient: false,
    currentBalance: bal,
    requiredAmount: req,
    shortfall: roundTo(req - bal, 8),
  };
}

/**
 * Computes net trade amounts for buy/sell/dividend/gold transactions.
 * - Buy: gross + commission + vat_tax + other_fees + making_charge
 * - Sell: gross - commission - vat_tax - other_fees - withholding_tax
 * - Dividend: gross - withholding_tax - other_fees
 */
export function computeTransactionNetAmount(params: {
  txType: TransactionRow["tx_type"];
  grossAmount: number;
  commission?: number;
  vatTax?: number;
  otherFees?: number;
  withholdingTax?: number;
  makingCharge?: number;
}): number {
  const gross = Math.max(0, toNum(params.grossAmount, 0));
  const comm = Math.max(0, toNum(params.commission, 0));
  const vat = Math.max(0, toNum(params.vatTax, 0));
  const other = Math.max(0, toNum(params.otherFees, 0));
  const wht = Math.max(0, toNum(params.withholdingTax, 0));
  const making = Math.max(0, toNum(params.makingCharge, 0));

  switch (params.txType) {
    case "buy":
      return roundTo(gross + comm + vat + other + making, 8);
    case "sell":
      return roundTo(Math.max(0, gross - comm - vat - other - wht), 8);
    case "dividend":
      return roundTo(Math.max(0, gross - wht - other), 8);
    case "withdrawal":
    case "internal_transfer":
    case "fx_exchange":
    case "fee":
    case "tax":
      return roundTo(gross + comm + vat + other, 8);
    case "deposit":
      return roundTo(Math.max(0, gross - comm - vat - other), 8);
    default:
      return roundTo(gross, 8);
  }
}

export interface PreciousMetalValuation {
  quantity: number;
  totalCostNative: number;
  makingChargeTotal: number;
  buybackPricePerUnit: number;
  marketValueNative: number;
  unrealizedPlNative: number;
  unrealizedPlPercent: number | null;
}

/**
 * Gold Bar / Gold Ornament & Silver valuation:
 * - Cost basis includes making_charge (ค่ากำเหน็จ).
 * - Market value uses the actual buyback price WITHOUT making_charge.
 */
export function computePreciousMetalValuation(params: {
  quantity: number;
  totalCostIncludingMakingCharge: number;
  makingChargeTotal: number;
  buybackPricePerUnit: number;
}): PreciousMetalValuation {
  const qty = Math.max(0, toNum(params.quantity, 0));
  const totalCost = Math.max(0, toNum(params.totalCostIncludingMakingCharge, 0));
  const making = Math.max(0, toNum(params.makingChargeTotal, 0));
  const buyback = Math.max(0, toNum(params.buybackPricePerUnit, 0));
  const marketValue = roundTo(qty * buyback, 8);
  const unrealizedPl = roundTo(marketValue - totalCost, 8);
  const unrealizedPlPercent = totalCost > 0 ? (unrealizedPl / totalCost) * 100 : null;

  return {
    quantity: qty,
    totalCostNative: totalCost,
    makingChargeTotal: making,
    buybackPricePerUnit: buyback,
    marketValueNative: marketValue,
    unrealizedPlNative: unrealizedPl,
    unrealizedPlPercent,
  };
}

export interface PositionLedgerState {
  assetId: string;
  portfolioId: string;
  quantity: number;
  totalCostNative: number;
  avgCostNative: number;
  totalCostBase: number;
  avgCostBase: number;
  avgFxRateToBase: number;
  makingChargeTotal: number;
  realizedPlNative: number;
  realizedPlBase: number;
  realizedFxPlBase: number;
  grossDividendsNative: number;
  withholdingTaxNative: number;
  netDividendsNative: number;
  netDividendsBase: number;
  totalFeesNative: number;
  lastTradePriceNative: number | null;
  currency: CurrencyCode;
}

/**
 * Computes Weighted Average Cost (WAC) with net fees for a single asset's
 * chronological transaction history (supports 8-decimal fractional shares,
 * partial sells keeping remaining avg cost unchanged, stock splits, bonuses,
 * asset transfers, gold making charges, and dividends).
 */
export function computeAssetPosition(
  transactions: TransactionRow[],
  assetCurrency: CurrencyCode,
  baseCurrency: CurrencyCode,
  fallbackUsdToThb: number,
  assetId: string,
  portfolioId: string
): PositionLedgerState {
  const sorted = [...transactions]
    .filter((tx) => !tx.is_deleted)
    .sort((a, b) => {
      if (a.trade_date !== b.trade_date) {
        return a.trade_date.localeCompare(b.trade_date);
      }
      return a.executed_at.localeCompare(b.executed_at);
    });

  let quantity = 0;
  let totalCostNative = 0;
  let totalCostBase = 0;
  let makingChargeTotal = 0;
  let realizedPlNative = 0;
  let realizedPlBase = 0;
  let realizedFxPlBase = 0;
  let grossDividendsNative = 0;
  let withholdingTaxNative = 0;
  let netDividendsNative = 0;
  let netDividendsBase = 0;
  let totalFeesNative = 0;
  let lastTradePriceNative: number | null = null;

  const getTxFx = (tx: TransactionRow): number => {
    if (tx.currency === baseCurrency) return 1;
    const txFx = toNum(tx.fx_rate_to_base, 0);
    if (txFx > 0) return txFx;
    return tx.currency === "USD" && baseCurrency === "THB"
      ? fallbackUsdToThb
      : 1 / (fallbackUsdToThb || 35);
  };

  for (const tx of sorted) {
    const qty = Math.max(0, toNum(tx.quantity, 0));
    const unitPrice = toNum(tx.unit_price, 0);
    const gross = toNum(tx.gross_amount, 0);
    const comm = toNum(tx.commission, 0);
    const vat = toNum(tx.vat_tax, 0);
    const other = toNum(tx.other_fees, 0);
    const wht = toNum(tx.withholding_tax, 0);
    const making = toNum(tx.making_charge, 0);
    const txFx = getTxFx(tx);

    if (tx.tx_type === "buy") {
      const totalBuyCost =
        toNum(tx.net_amount, 0) > 0
          ? toNum(tx.net_amount, 0)
          : gross + comm + vat + other + making;

      quantity = roundTo(quantity + qty, 8);
      totalCostNative = roundTo(totalCostNative + totalBuyCost, 8);
      totalCostBase = roundTo(totalCostBase + totalBuyCost * txFx, 8);
      makingChargeTotal = roundTo(makingChargeTotal + making, 8);
      totalFeesNative = roundTo(totalFeesNative + comm + vat + other, 8);
      if (unitPrice > 0) lastTradePriceNative = unitPrice;
    } else if (tx.tx_type === "sell") {
      if (qty > 0 && quantity > 0) {
        const soldQty = Math.min(qty, quantity);
        const avgCostNativeBefore = totalCostNative / quantity;
        const avgCostBaseBefore = totalCostBase / quantity;
        const avgFxBefore = totalCostNative > 0 ? totalCostBase / totalCostNative : txFx;

        const costSoldNative = avgCostNativeBefore * soldQty;
        const costSoldBase = avgCostBaseBefore * soldQty;

        const netProceedsNative =
          toNum(tx.net_amount, 0) > 0
            ? toNum(tx.net_amount, 0)
            : Math.max(0, gross - comm - vat - other - wht);

        const tradeRealizedNative = netProceedsNative - costSoldNative;
        const tradePricePlBase = tradeRealizedNative * avgFxBefore;
        const tradeFxPlBase = netProceedsNative * (txFx - avgFxBefore);

        realizedPlNative = roundTo(realizedPlNative + tradeRealizedNative, 8);
        realizedPlBase = roundTo(realizedPlBase + tradePricePlBase, 8);
        realizedFxPlBase = roundTo(realizedFxPlBase + tradeFxPlBase, 8);

        const proportionRemaining = Math.max(0, (quantity - soldQty) / quantity);
        quantity = roundTo(Math.max(0, quantity - soldQty), 8);
        totalCostNative =
          quantity > 0 ? roundTo(Math.max(0, totalCostNative - costSoldNative), 8) : 0;
        totalCostBase =
          quantity > 0 ? roundTo(Math.max(0, totalCostBase - costSoldBase), 8) : 0;
        makingChargeTotal =
          quantity > 0 ? roundTo(makingChargeTotal * proportionRemaining, 8) : 0;
        totalFeesNative = roundTo(totalFeesNative + comm + vat + other + wht, 8);
      }
      if (unitPrice > 0) lastTradePriceNative = unitPrice;
    } else if (tx.tx_type === "stock_split") {
      const ratio = toNum(tx.split_ratio, 0);
      if (ratio > 0 && quantity > 0) {
        quantity = roundTo(quantity * ratio, 8);
        // Total cost remains unchanged; avgCostPerUnit scales inversely by ratio.
      }
    } else if (tx.tx_type === "stock_bonus") {
      if (qty > 0) {
        quantity = roundTo(quantity + qty, 8);
        // Bonus shares add quantity at zero incremental cost, diluting avgCostPerUnit.
      }
    } else if (tx.tx_type === "asset_transfer") {
      // Positive net_amount or quantity transfers in with cost basis; negative transfers out.
      const signedQty = toNum(tx.quantity, 0);
      if (signedQty > 0) {
        const transferCost = Math.max(0, toNum(tx.net_amount, gross));
        quantity = roundTo(quantity + signedQty, 8);
        totalCostNative = roundTo(totalCostNative + transferCost, 8);
        totalCostBase = roundTo(totalCostBase + transferCost * txFx, 8);
      } else if (signedQty < 0 && quantity > 0) {
        const outQty = Math.min(Math.abs(signedQty), quantity);
        const avgNative = totalCostNative / quantity;
        const avgBase = totalCostBase / quantity;
        quantity = roundTo(Math.max(0, quantity - outQty), 8);
        totalCostNative =
          quantity > 0 ? roundTo(Math.max(0, totalCostNative - avgNative * outQty), 8) : 0;
        totalCostBase =
          quantity > 0 ? roundTo(Math.max(0, totalCostBase - avgBase * outQty), 8) : 0;
      }
    } else if (tx.tx_type === "dividend") {
      const netDiv =
        toNum(tx.net_amount, 0) > 0
          ? toNum(tx.net_amount, 0)
          : Math.max(0, gross - wht - other);
      grossDividendsNative = roundTo(grossDividendsNative + gross, 8);
      withholdingTaxNative = roundTo(withholdingTaxNative + wht, 8);
      netDividendsNative = roundTo(netDividendsNative + netDiv, 8);
      netDividendsBase = roundTo(netDividendsBase + netDiv * txFx, 8);
    } else if (tx.tx_type === "fee" || tx.tx_type === "tax") {
      const feeAmt = toNum(tx.net_amount, gross);
      totalFeesNative = roundTo(totalFeesNative + feeAmt, 8);
    }
  }

  const avgCostNative = quantity > 0 ? roundTo(totalCostNative / quantity, 8) : 0;
  const avgCostBase = quantity > 0 ? roundTo(totalCostBase / quantity, 8) : 0;
  const avgFxRateToBase =
    totalCostNative > 0
      ? roundTo(totalCostBase / totalCostNative, 8)
      : assetCurrency === baseCurrency
        ? 1
        : assetCurrency === "USD" && baseCurrency === "THB"
          ? fallbackUsdToThb
          : 1 / (fallbackUsdToThb || 35);

  return {
    assetId,
    portfolioId,
    quantity,
    totalCostNative,
    avgCostNative,
    totalCostBase,
    avgCostBase,
    avgFxRateToBase,
    makingChargeTotal,
    realizedPlNative,
    realizedPlBase,
    realizedFxPlBase,
    grossDividendsNative,
    withholdingTaxNative,
    netDividendsNative,
    netDividendsBase,
    totalFeesNative,
    lastTradePriceNative,
    currency: assetCurrency,
  };
}

export interface PositionSummary extends PositionLedgerState {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  logoUrl: string | null;
  weightUnit: AssetRow["weight_unit"];
  purity: string | null;
  marketPriceNative: number;
  previousCloseNative: number | null;
  priceSource: PriceProvider | "cost_fallback";
  priceAsOf: string | null;
  priceStatus: "ok" | "stale" | "error" | "manual";
  marketValueNative: number;
  marketValueBase: number;
  unrealizedPlNative: number;
  unrealizedPlBase: number;
  pricePlBase: number;
  fxPlBase: number;
  unrealizedPlPercent: number | null;
  todayPlBase: number;
  weightPercent: number;
}

/**
 * Evaluates a position against its current market price (or latest manual valuation)
 * and decomposes Base-currency Unrealized P/L into pure Price P/L and FX P/L.
 * Identity: pricePlBase + fxPlBase === unrealizedPlBase === marketValueBase - totalCostBase.
 */
export function evaluatePosition(params: {
  ledger: PositionLedgerState;
  asset: AssetRow;
  marketPrice?: MarketPriceSnapshot | null;
  latestManualValuation?: ManualValuationRow | null;
  baseCurrency: CurrencyCode;
  usdToThb: number;
}): PositionSummary {
  const { ledger, asset, marketPrice, latestManualValuation, baseCurrency, usdToThb } = params;

  const currentFx =
    asset.currency === baseCurrency
      ? 1
      : asset.currency === "USD" && baseCurrency === "THB"
        ? usdToThb
        : 1 / (usdToThb || 35);

  let marketPriceNative = 0;
  let previousCloseNative: number | null = null;
  let priceSource: PriceProvider | "cost_fallback" = "cost_fallback";
  let priceAsOf: string | null = null;
  let priceStatus: "ok" | "stale" | "error" | "manual" = "manual";
  let marketValueNative = 0;

  if (asset.asset_class === "manual_asset") {
    if (latestManualValuation) {
      const valAmt = toNum(latestManualValuation.valuation_amount, 0);
      marketValueNative = convertCurrency(
        valAmt,
        latestManualValuation.currency,
        asset.currency,
        usdToThb
      );
      marketPriceNative = ledger.quantity > 0 ? marketValueNative / ledger.quantity : marketValueNative;
      priceSource = "manual";
      priceAsOf = latestManualValuation.valuation_date;
      priceStatus = "manual";
    } else {
      marketValueNative = ledger.totalCostNative;
      marketPriceNative = ledger.avgCostNative;
    }
  } else if (marketPrice && marketPrice.price > 0) {
    marketPriceNative = convertCurrency(
      marketPrice.price,
      marketPrice.currency,
      asset.currency,
      usdToThb
    );
    previousCloseNative =
      marketPrice.previousClose !== null
        ? convertCurrency(marketPrice.previousClose, marketPrice.currency, asset.currency, usdToThb)
        : null;
    priceSource = marketPrice.provider;
    priceAsOf = marketPrice.asOf;
    priceStatus = marketPrice.status;
    marketValueNative = roundTo(ledger.quantity * marketPriceNative, 8);
  } else if (latestManualValuation) {
    const valAmt = toNum(latestManualValuation.valuation_amount, 0);
    marketValueNative = convertCurrency(
      valAmt,
      latestManualValuation.currency,
      asset.currency,
      usdToThb
    );
    marketPriceNative = ledger.quantity > 0 ? marketValueNative / ledger.quantity : marketValueNative;
    priceSource = "manual";
    priceAsOf = latestManualValuation.valuation_date;
    priceStatus = "manual";
  } else if (ledger.lastTradePriceNative !== null && ledger.lastTradePriceNative > 0) {
    marketPriceNative = ledger.lastTradePriceNative;
    marketValueNative = roundTo(ledger.quantity * marketPriceNative, 8);
    priceSource = "cost_fallback";
  } else {
    marketPriceNative = ledger.avgCostNative;
    marketValueNative = ledger.totalCostNative;
    priceSource = "cost_fallback";
  }

  const marketValueBase = roundTo(marketValueNative * currentFx, 8);
  const unrealizedPlNative = roundTo(marketValueNative - ledger.totalCostNative, 8);
  const unrealizedPlBase = roundTo(marketValueBase - ledger.totalCostBase, 8);

  const avgFx = ledger.avgFxRateToBase > 0 ? ledger.avgFxRateToBase : currentFx;
  const pricePlBase =
    asset.currency === baseCurrency
      ? unrealizedPlBase
      : roundTo(unrealizedPlNative * avgFx, 8);
  const fxPlBase =
    asset.currency === baseCurrency
      ? 0
      : roundTo(unrealizedPlBase - pricePlBase, 8);

  const unrealizedPlPercent =
    ledger.totalCostNative > 0 ? (unrealizedPlNative / ledger.totalCostNative) * 100 : null;

  const todayPlBase =
    previousCloseNative !== null && previousCloseNative > 0 && ledger.quantity > 0
      ? roundTo((marketPriceNative - previousCloseNative) * ledger.quantity * currentFx, 8)
      : 0;

  return {
    ...ledger,
    symbol: asset.symbol,
    name: asset.name,
    assetClass: asset.asset_class,
    logoUrl: asset.logo_url,
    weightUnit: asset.weight_unit,
    purity: asset.purity,
    marketPriceNative,
    previousCloseNative,
    priceSource,
    priceAsOf,
    priceStatus,
    marketValueNative,
    marketValueBase,
    unrealizedPlNative,
    unrealizedPlBase,
    pricePlBase,
    fxPlBase,
    unrealizedPlPercent,
    todayPlBase,
    weightPercent: 0,
  };
}

/**
 * Computes Net Invested Capital from external cash flows ONLY (deposits - withdrawals).
 * Internal transfers and FX exchanges are strictly excluded.
 */
export function computeNetInvestedCapital(
  transactions: TransactionRow[],
  baseCurrency: CurrencyCode,
  usdToThb: number
): {
  totalDepositsBase: number;
  totalWithdrawalsBase: number;
  netInvestedCapitalBase: number;
} {
  let totalDepositsBase = 0;
  let totalWithdrawalsBase = 0;

  for (const tx of transactions) {
    if (tx.is_deleted) continue;
    if (tx.tx_type !== "deposit" && tx.tx_type !== "withdrawal") continue;

    const amt = Math.abs(toNum(tx.net_amount, toNum(tx.gross_amount, 0)));
    const fx =
      tx.currency === baseCurrency
        ? 1
        : toNum(tx.fx_rate_to_base, 0) > 0
          ? toNum(tx.fx_rate_to_base, 0)
          : tx.currency === "USD" && baseCurrency === "THB"
            ? usdToThb
            : 1 / (usdToThb || 35);

    const amtBase = amt * fx;
    if (tx.tx_type === "deposit") {
      totalDepositsBase += amtBase;
    } else {
      totalWithdrawalsBase += amtBase;
    }
  }

  return {
    totalDepositsBase: roundTo(totalDepositsBase, 2),
    totalWithdrawalsBase: roundTo(totalWithdrawalsBase, 2),
    netInvestedCapitalBase: roundTo(totalDepositsBase - totalWithdrawalsBase, 2),
  };
}

/**
 * Simple Return % on Net Invested Capital:
 * totalProfit / netInvestedCapital * 100
 */
export function computeSimpleReturn(
  totalProfit: number,
  netInvestedCapital: number
): number | null {
  if (!Number.isFinite(netInvestedCapital) || netInvestedCapital <= 0) {
    return null;
  }
  return roundTo((totalProfit / netInvestedCapital) * 100, 4);
}

export interface TwrDataPoint {
  date: string;
  totalValue: number;
  externalCashFlow: number; // +deposit, -withdrawal on this date (0 for internal transfers)
}

export interface TwrSeriesPoint {
  date: string;
  totalValue: number;
  cumulativeTwrPercent: number;
  periodReturnPercent: number;
}

/**
 * Computes Time-Weighted Return (TWR %) chain-linking sub-periods separated by
 * external cash flows so deposits/withdrawals never distort performance.
 */
export function computeTWRSeries(points: TwrDataPoint[]): TwrSeriesPoint[] {
  if (points.length === 0) return [];
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));

  const result: TwrSeriesPoint[] = [];
  let cumulativeFactor = 1;
  let prevValue = sorted[0].totalValue;

  result.push({
    date: sorted[0].date,
    totalValue: sorted[0].totalValue,
    cumulativeTwrPercent: 0,
    periodReturnPercent: 0,
  });

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const denominator = prevValue + curr.externalCashFlow;
    let periodReturn = 0;

    if (prevValue > 0) {
      // Standard end-of-day cash flow adjustment: (V_end - CF) / V_start - 1
      periodReturn = (curr.totalValue - curr.externalCashFlow) / prevValue - 1;
    } else if (denominator > 0) {
      periodReturn = curr.totalValue / denominator - 1;
    }

    if (!Number.isFinite(periodReturn)) {
      periodReturn = 0;
    }

    cumulativeFactor *= 1 + periodReturn;
    result.push({
      date: curr.date,
      totalValue: curr.totalValue,
      cumulativeTwrPercent: roundTo((cumulativeFactor - 1) * 100, 4),
      periodReturnPercent: roundTo(periodReturn * 100, 4),
    });

    prevValue = curr.totalValue;
  }

  return result;
}

export function computeTWR(points: TwrDataPoint[]): number | null {
  const series = computeTWRSeries(points);
  if (series.length < 2) return null;
  return series[series.length - 1].cumulativeTwrPercent;
}

export interface CashWalletBreakdown {
  totalThb: number;
  totalUsd: number;
  totalBase: number;
  byRoleBase: Record<WalletRole, number>;
  dipReserveThb: number;
  dipReserveUsd: number;
  dipReserveBase: number;
}

export interface PortfolioSummary {
  portfolioId: string;
  name: string;
  portfolioType: PortfolioType;
  defaultCurrency: CurrencyCode;
  includeInDashboard: boolean;
  includeInQuarterlySnapshot: boolean;
  isArchived: boolean;
  totalAssetsValue: number;
  holdingsValueBase: number;
  cashValueBase: number;
  manualValuationBase: number;
  netInvestedCapital: number;
  totalDepositsBase: number;
  totalWithdrawalsBase: number;
  realizedPlBase: number;
  unrealizedPlBase: number; // Pure price unrealized P/L in base currency
  netDividendsBase: number;
  fxPlBase: number; // Combined realized + unrealized FX P/L in base currency
  totalProfitBase: number;
  todayPlBase: number;
  simpleReturnPercent: number | null;
  positions: PositionSummary[];
  cash: CashWalletBreakdown;
  latestPortfolioValuation: ManualValuationRow | null;
}

export interface WealthSummary {
  baseCurrency: CurrencyCode;
  usdToThb: number;
  totalAssetsValue: number;
  holdingsValueBase: number;
  cashValueBase: number;
  manualValuationBase: number;
  netInvestedCapital: number;
  totalDepositsBase: number;
  totalWithdrawalsBase: number;
  realizedPlBase: number;
  unrealizedPlBase: number;
  netDividendsBase: number;
  fxPlBase: number;
  totalProfitBase: number;
  todayPlBase: number;
  simpleReturnPercent: number | null;
  portfolios: PortfolioSummary[];
  allPositions: PositionSummary[];
  cash: CashWalletBreakdown;
}

export interface ComputeWealthSummaryInput {
  portfolios: PortfolioRow[];
  cashAccounts: CashAccountRow[];
  assets: AssetRow[];
  transactions: TransactionRow[];
  manualValuations: ManualValuationRow[];
  marketPrices: Record<string, MarketPriceSnapshot>;
  baseCurrency: CurrencyCode;
  usdToThb: number;
  respectDashboardToggle?: boolean;
  respectQuarterlyToggle?: boolean;
  includeArchived?: boolean;
}

export function computePortfolioSummary(
  portfolio: PortfolioRow,
  input: Omit<ComputeWealthSummaryInput, "portfolios" | "respectDashboardToggle" | "respectQuarterlyToggle">
): PortfolioSummary {
  const { cashAccounts, assets, transactions, manualValuations, marketPrices, baseCurrency, usdToThb } =
    input;

  const pWallets = cashAccounts.filter(
    (w) => w.portfolio_id === portfolio.id && (!w.is_archived || input.includeArchived)
  );
  const pTxs = transactions.filter((tx) => tx.portfolio_id === portfolio.id && !tx.is_deleted);
  const pValuations = manualValuations
    .filter((v) => v.portfolio_id === portfolio.id)
    .sort((a, b) => b.valuation_date.localeCompare(a.valuation_date));

  const assetMap = new Map(assets.map((a) => [a.id, a]));

  // 1. Cash summary
  const byRoleBase: Record<WalletRole, number> = {
    main: 0,
    dip_reserve: 0,
    dividend_pool: 0,
    other: 0,
  };
  let totalThb = 0;
  let totalUsd = 0;
  let dipReserveThb = 0;
  let dipReserveUsd = 0;

  for (const w of pWallets) {
    const bal = toNum(w.current_balance, 0);
    const balBase = convertCurrency(bal, w.currency, baseCurrency, usdToThb);
    byRoleBase[w.wallet_role] = roundTo(byRoleBase[w.wallet_role] + balBase, 2);
    if (w.currency === "THB") {
      totalThb += bal;
      if (w.wallet_role === "dip_reserve") dipReserveThb += bal;
    } else {
      totalUsd += bal;
      if (w.wallet_role === "dip_reserve") dipReserveUsd += bal;
    }
  }

  const cashValueBase = roundTo(
    convertCurrency(totalThb, "THB", baseCurrency, usdToThb) +
      convertCurrency(totalUsd, "USD", baseCurrency, usdToThb),
    2
  );
  const dipReserveBase = roundTo(
    convertCurrency(dipReserveThb, "THB", baseCurrency, usdToThb) +
      convertCurrency(dipReserveUsd, "USD", baseCurrency, usdToThb),
    2
  );

  // 2. Positions grouped by asset_id
  const txByAsset = new Map<string, TransactionRow[]>();
  for (const tx of pTxs) {
    if (!tx.asset_id) continue;
    const list = txByAsset.get(tx.asset_id) ?? [];
    list.push(tx);
    txByAsset.set(tx.asset_id, list);
  }

  // Also include assets that only have manual valuations in this portfolio
  const valuationByAsset = new Map<string, ManualValuationRow>();
  let latestPortfolioValuation: ManualValuationRow | null = null;
  for (const v of pValuations) {
    if (v.asset_id) {
      if (!valuationByAsset.has(v.asset_id)) {
        valuationByAsset.set(v.asset_id, v);
      }
      if (!txByAsset.has(v.asset_id)) {
        txByAsset.set(v.asset_id, []);
      }
    } else if (!latestPortfolioValuation) {
      latestPortfolioValuation = v;
    }
  }

  const positions: PositionSummary[] = [];
  for (const [assetId, assetTxs] of txByAsset.entries()) {
    const asset = assetMap.get(assetId);
    if (!asset) continue;
    const ledger = computeAssetPosition(
      assetTxs,
      asset.currency,
      baseCurrency,
      usdToThb,
      assetId,
      portfolio.id
    );
    const latestManual = valuationByAsset.get(assetId) ?? null;
    const marketPrice = resolveAssetMarketPrice(asset, marketPrices);

    // Keep position if holding > 0, has manual valuation, or has realized P/L / dividends
    if (
      ledger.quantity > 0 ||
      latestManual !== null ||
      Math.abs(ledger.realizedPlBase) > 0.0001 ||
      Math.abs(ledger.netDividendsBase) > 0.0001
    ) {
      positions.push(
        evaluatePosition({
          ledger,
          asset,
          marketPrice,
          latestManualValuation: latestManual,
          baseCurrency,
          usdToThb,
        })
      );
    }
  }

  const holdingsValueBase = roundTo(
    positions.reduce((sum, p) => sum + p.marketValueBase, 0),
    2
  );

  // 3. Portfolio-level manual valuation (used by options_lightweight or manual_savings without asset_id)
  const manualValuationBase = latestPortfolioValuation
    ? roundTo(
        convertCurrency(
          toNum(latestPortfolioValuation.valuation_amount, 0),
          latestPortfolioValuation.currency,
          baseCurrency,
          usdToThb
        ),
        2
      )
    : 0;

  const totalAssetsValue = roundTo(holdingsValueBase + cashValueBase + manualValuationBase, 2);

  // Assign portfolio weight percentages
  for (const pos of positions) {
    pos.weightPercent =
      totalAssetsValue > 0 ? roundTo((pos.marketValueBase / totalAssetsValue) * 100, 2) : 0;
  }

  // 4. Net invested capital & P/L breakdown
  const capital = computeNetInvestedCapital(pTxs, baseCurrency, usdToThb);

  let realizedPlBase = roundTo(
    positions.reduce((sum, p) => sum + p.realizedPlBase, 0),
    2
  );
  let unrealizedPlBase = roundTo(
    positions.reduce((sum, p) => sum + p.pricePlBase, 0),
    2
  );
  const netDividendsBase = roundTo(
    positions.reduce((sum, p) => sum + p.netDividendsBase, 0),
    2
  );
  const fxPlBase = roundTo(
    positions.reduce((sum, p) => sum + p.fxPlBase + p.realizedFxPlBase, 0),
    2
  );
  const todayPlBase = roundTo(
    positions.reduce((sum, p) => sum + p.todayPlBase, 0),
    2
  );

  // For lightweight options or pure manual savings portfolios with portfolio-level valuation:
  // unrealized P/L = (totalAssetsValue - netInvestedCapital) if no per-asset holdings exist
  if (
    (portfolio.portfolio_type === "options_lightweight" ||
      portfolio.portfolio_type === "manual_savings") &&
    positions.length === 0 &&
    latestPortfolioValuation !== null
  ) {
    unrealizedPlBase = roundTo(totalAssetsValue - capital.netInvestedCapitalBase, 2);
    realizedPlBase = 0;
  }

  const totalProfitBase = roundTo(
    realizedPlBase + unrealizedPlBase + netDividendsBase + fxPlBase,
    2
  );

  const simpleReturnPercent = computeSimpleReturn(
    totalProfitBase,
    capital.netInvestedCapitalBase
  );

  return {
    portfolioId: portfolio.id,
    name: portfolio.name,
    portfolioType: portfolio.portfolio_type,
    defaultCurrency: portfolio.default_currency,
    includeInDashboard: portfolio.include_in_dashboard,
    includeInQuarterlySnapshot: portfolio.include_in_quarterly_snapshot,
    isArchived: portfolio.is_archived,
    totalAssetsValue,
    holdingsValueBase,
    cashValueBase,
    manualValuationBase,
    netInvestedCapital: capital.netInvestedCapitalBase,
    totalDepositsBase: capital.totalDepositsBase,
    totalWithdrawalsBase: capital.totalWithdrawalsBase,
    realizedPlBase,
    unrealizedPlBase,
    netDividendsBase,
    fxPlBase,
    totalProfitBase,
    todayPlBase,
    simpleReturnPercent,
    positions: positions.sort((a, b) => b.marketValueBase - a.marketValueBase),
    cash: {
      totalThb: roundTo(totalThb, 2),
      totalUsd: roundTo(totalUsd, 2),
      totalBase: cashValueBase,
      byRoleBase,
      dipReserveThb: roundTo(dipReserveThb, 2),
      dipReserveUsd: roundTo(dipReserveUsd, 2),
      dipReserveBase,
    },
    latestPortfolioValuation,
  };
}

/**
 * Computes full multi-portfolio wealth summary, optionally filtering by
 * `include_in_dashboard` or `include_in_quarterly_snapshot`.
 */
export function computeWealthSummary(input: ComputeWealthSummaryInput): WealthSummary {
  const {
    portfolios,
    baseCurrency,
    usdToThb,
    respectDashboardToggle = false,
    respectQuarterlyToggle = false,
    includeArchived = false,
  } = input;

  const filteredPortfolios = portfolios.filter((p) => {
    if (!includeArchived && p.is_archived) return false;
    if (respectDashboardToggle && !p.include_in_dashboard) return false;
    if (respectQuarterlyToggle && !p.include_in_quarterly_snapshot) return false;
    return true;
  });

  const portfolioSummaries = filteredPortfolios.map((p) => computePortfolioSummary(p, input));

  const totalAssetsValue = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.totalAssetsValue, 0),
    2
  );
  const holdingsValueBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.holdingsValueBase, 0),
    2
  );
  const cashValueBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.cashValueBase, 0),
    2
  );
  const manualValuationBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.manualValuationBase, 0),
    2
  );
  const netInvestedCapital = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.netInvestedCapital, 0),
    2
  );
  const totalDepositsBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.totalDepositsBase, 0),
    2
  );
  const totalWithdrawalsBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.totalWithdrawalsBase, 0),
    2
  );
  const realizedPlBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.realizedPlBase, 0),
    2
  );
  const unrealizedPlBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.unrealizedPlBase, 0),
    2
  );
  const netDividendsBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.netDividendsBase, 0),
    2
  );
  const fxPlBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.fxPlBase, 0),
    2
  );
  const totalProfitBase = roundTo(
    realizedPlBase + unrealizedPlBase + netDividendsBase + fxPlBase,
    2
  );
  const todayPlBase = roundTo(
    portfolioSummaries.reduce((s, p) => s + p.todayPlBase, 0),
    2
  );

  const allPositions = portfolioSummaries
    .flatMap((p) => p.positions)
    .map((pos) => ({
      ...pos,
      weightPercent:
        totalAssetsValue > 0 ? roundTo((pos.marketValueBase / totalAssetsValue) * 100, 2) : 0,
    }))
    .sort((a, b) => b.marketValueBase - a.marketValueBase);

  const cash: CashWalletBreakdown = {
    totalThb: roundTo(
      portfolioSummaries.reduce((s, p) => s + p.cash.totalThb, 0),
      2
    ),
    totalUsd: roundTo(
      portfolioSummaries.reduce((s, p) => s + p.cash.totalUsd, 0),
      2
    ),
    totalBase: cashValueBase,
    byRoleBase: {
      main: roundTo(
        portfolioSummaries.reduce((s, p) => s + p.cash.byRoleBase.main, 0),
        2
      ),
      dip_reserve: roundTo(
        portfolioSummaries.reduce((s, p) => s + p.cash.byRoleBase.dip_reserve, 0),
        2
      ),
      dividend_pool: roundTo(
        portfolioSummaries.reduce((s, p) => s + p.cash.byRoleBase.dividend_pool, 0),
        2
      ),
      other: roundTo(
        portfolioSummaries.reduce((s, p) => s + p.cash.byRoleBase.other, 0),
        2
      ),
    },
    dipReserveThb: roundTo(
      portfolioSummaries.reduce((s, p) => s + p.cash.dipReserveThb, 0),
      2
    ),
    dipReserveUsd: roundTo(
      portfolioSummaries.reduce((s, p) => s + p.cash.dipReserveUsd, 0),
      2
    ),
    dipReserveBase: roundTo(
      portfolioSummaries.reduce((s, p) => s + p.cash.dipReserveBase, 0),
      2
    ),
  };

  return {
    baseCurrency,
    usdToThb,
    totalAssetsValue,
    holdingsValueBase,
    cashValueBase,
    manualValuationBase,
    netInvestedCapital,
    totalDepositsBase,
    totalWithdrawalsBase,
    realizedPlBase,
    unrealizedPlBase,
    netDividendsBase,
    fxPlBase,
    totalProfitBase,
    todayPlBase,
    simpleReturnPercent: computeSimpleReturn(totalProfitBase, netInvestedCapital),
    portfolios: portfolioSummaries,
    allPositions,
    cash,
  };
}

/**
 * Resolves the best matching market price snapshot for an asset, including
 * Thai Gold Association buyback fallbacks (`GTA_BAR_BUY`, `GTA_ORNAMENT_BUY`)
 * and global spot symbols (`GC=F`, `SI=F`).
 */
export function resolveAssetMarketPrice(
  asset: Pick<AssetRow, "symbol" | "asset_class">,
  marketPrices: Record<string, MarketPriceSnapshot>
): MarketPriceSnapshot | null {
  if (marketPrices[asset.symbol]) return marketPrices[asset.symbol];
  if (asset.asset_class === "gold_bar") {
    return marketPrices["GTA_BAR_BUY"] ?? marketPrices["GC=F"] ?? null;
  }
  if (asset.asset_class === "gold_ornament") {
    return marketPrices["GTA_ORNAMENT_BUY"] ?? marketPrices["GTA_BAR_BUY"] ?? null;
  }
  if (asset.asset_class === "silver") {
    return marketPrices["SI=F"] ?? null;
  }
  return null;
}

/**
 * Helper to convert an array of DB market_prices rows into a symbol-keyed lookup map.
 */
export function buildMarketPriceMap(
  rows: MarketPriceRow[]
): Record<string, MarketPriceSnapshot> {
  const map: Record<string, MarketPriceSnapshot> = {};
  for (const row of rows) {
    const existing = map[row.symbol];
    // Prefer 'ok' status or newer fetched_at
    if (
      !existing ||
      (existing.status !== "ok" && row.status === "ok") ||
      row.fetched_at > existing.asOf
    ) {
      map[row.symbol] = {
        symbol: row.symbol,
        price: toNum(row.price, 0),
        previousClose: row.previous_close !== null ? toNum(row.previous_close, 0) : null,
        currency: row.currency,
        asOf: row.as_of,
        provider: row.provider,
        status: row.status,
        isDelayed: row.is_delayed,
      };
    }
  }
  return map;
}

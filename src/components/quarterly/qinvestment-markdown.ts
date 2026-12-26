import type { CurrencyCode } from "@/types/database";

export interface QInvestmentHoldingSummary {
  symbol: string;
  name: string;
  portfolioName: string;
  quantity: number;
  averageCost: number;
  marketPrice: number;
  currency: CurrencyCode;
  marketValueBase: number;
  unrealizedPlBase: number;
  unrealizedPlPercent: number;
}

export interface QInvestmentPortfolioSummary {
  name: string;
  portfolioType: string;
  totalValueBase: number;
  netInvestedBase: number;
  cashBalanceBase: number;
  totalPlBase: number;
  returnPercent: number;
}

export interface QInvestmentReportInput {
  periodKey: string; // e.g. "2026-Q4"
  snapshotDate: string; // YYYY-MM-DD
  baseCurrency: CurrencyCode;
  fxUsdThb: number;
  totalAssetsValue: number;
  netInvestedCapital: number;
  realizedPl: number;
  unrealizedPl: number;
  netDividends: number;
  fxPl: number;
  simpleReturnPercent: number;
  twrPercent: number | null;
  sp500ReturnPercent: number | null;
  nasdaqReturnPercent: number | null;
  qoqGrowthPercent?: number | null;
  yoyGrowthPercent?: number | null;
  portfolios: QInvestmentPortfolioSummary[];
  holdings: QInvestmentHoldingSummary[];
  excludedOptionsCount?: number;
}

function fmtNum(n: number, decimals = 2): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

function fmtSigned(n: number, currency: CurrencyCode): string {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}${fmtNum(Math.abs(n), 2)} ${currency}`;
}

function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "N/A";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

/**
 * Generates an Obsidian-ready QInvestment.md report with YAML frontmatter
 * matching Zumo Brain's Monthly_Budget_Report.md conventions.
 */
export function buildQInvestmentMarkdown(input: QInvestmentReportInput): string {
  const totalPl =
    input.realizedPl + input.unrealizedPl + input.netDividends + input.fxPl;

  const lines: string[] = [
    "---",
    "type: wealth_report",
    `period: "${input.periodKey}"`,
    `snapshot_date: "${input.snapshotDate}"`,
    `base_currency: ${input.baseCurrency}`,
    `fx_usd_thb: ${input.fxUsdThb.toFixed(4)}`,
    `total_assets_value: ${input.totalAssetsValue.toFixed(2)}`,
    `net_invested_capital: ${input.netInvestedCapital.toFixed(2)}`,
    `twr_percent: ${input.twrPercent !== null ? input.twrPercent.toFixed(2) : "null"}`,
    "tags:",
    "  - finance",
    "  - investment",
    "  - wealth",
    "  - quarterly-report",
    "---",
    "",
    `# QInvestment Report — ${input.periodKey}`,
    "",
    `> **Snapshot Date:** ${input.snapshotDate} | **Base Currency:** ${input.baseCurrency} | **FX (USD/THB):** ${input.fxUsdThb.toFixed(4)}`,
    "",
    "## 1. ภาพรวมความมั่งคั่งรายไตรมาส (Executive Summary)",
    "",
    "| ตัวชี้วัด (Metric) | มูลค่า | หมายเหตุ |",
    "|---|---:|---|",
    `| **Total Assets Value** | **${fmtNum(input.totalAssetsValue)} ${input.baseCurrency}** | สินทรัพย์ลงทุน + เงินสดคงเหลือ |`,
    `| **Net Invested Capital** | ${fmtNum(input.netInvestedCapital)} ${input.baseCurrency} | เงินภายนอกสุทธิ (ไม่นับโอนภายใน) |`,
    `| **Total Return (Amount)** | ${fmtSigned(totalPl, input.baseCurrency)} | Realized + Unrealized + Net Div + FX |`,
    `| **Simple Return (%)** | ${fmtPct(input.simpleReturnPercent)} | เทียบเงินลงทุนสุทธิ |`,
    `| **Time-Weighted Return (TWR)** | ${fmtPct(input.twrPercent)} | ตัดผลเงินฝาก/ถอนเพื่อเทียบดัชนี |`,
    `| **Q/Q Growth** | ${fmtPct(input.qoqGrowthPercent)} | เทียบไตรมาสก่อนหน้า |`,
    `| **Y/Y Growth** | ${fmtPct(input.yoyGrowthPercent)} | เทียบไตรมาสเดียวกันปีก่อน |`,
    "",
    "### การแยกองค์ประกอบกำไร/ขาดทุน (P/L Attribution)",
    "",
    `- **Realized P/L (กำไร/ขาดทุนที่ขายจริง):** ${fmtSigned(input.realizedPl, input.baseCurrency)}`,
    `- **Unrealized P/L (กำไร/ขาดทุนทางบัญชี):** ${fmtSigned(input.unrealizedPl, input.baseCurrency)}`,
    `- **Net Dividends (ปันผลสุทธิหลังหักภาษี):** ${fmtSigned(input.netDividends, input.baseCurrency)}`,
    `- **FX P/L (ผลต่างอัตราแลกเปลี่ยน):** ${fmtSigned(input.fxPl, input.baseCurrency)}`,
    "",
    "## 2. เปรียบเทียบกับดัชนีอ้างอิง (Benchmark Comparison)",
    "",
    "| ดัชนี / พอร์ต | ผลตอบแทนช่วงเวลาเดียวกัน |",
    "|---|---:|",
    `| **Wealth Investor (TWR)** | **${fmtPct(input.twrPercent)}** |`,
    `| S&P 500 (\`^GSPC\`) | ${fmtPct(input.sp500ReturnPercent)} |`,
    `| Nasdaq Composite (\`^IXIC\`) | ${fmtPct(input.nasdaqReturnPercent)} |`,
    "",
    "## 3. สรุปรายพอร์ต (Portfolios Breakdown)",
    "",
  ];

  if (input.portfolios.length === 0) {
    lines.push("_ยังไม่มีพอร์ตที่รวมอยู่ใน Snapshot ไตรมาสนี้_", "");
  } else {
    lines.push(
      "| พอร์ต | ประเภท | มูลค่ารวม | เงินลงทุนสุทธิ | เงินสดคงเหลือ | กำไร/ขาดทุน | ผลตอบแทน |",
      "|---|---|---:|---:|---:|---:|---:|"
    );
    for (const p of input.portfolios) {
      lines.push(
        `| ${p.name} | ${p.portfolioType} | ${fmtNum(p.totalValueBase)} ${input.baseCurrency} | ${fmtNum(p.netInvestedBase)} ${input.baseCurrency} | ${fmtNum(p.cashBalanceBase)} ${input.baseCurrency} | ${fmtSigned(p.totalPlBase, input.baseCurrency)} | ${fmtPct(p.returnPercent)} |`
      );
    }
    lines.push("");
  }

  lines.push("## 4. สินทรัพย์ที่ถือครอง (Holdings Detail)", "");

  if (input.holdings.length === 0) {
    lines.push("_ยังไม่มีสินทรัพย์ที่ถือครอง ณ วันปิดไตรมาส_", "");
  } else {
    lines.push(
      "| สัญลักษณ์ | ชื่อสินทรัพย์ | พอร์ต | จำนวน | ต้นทุนเฉลี่ย | ราคาตลาด | มูลค่า (" +
        input.baseCurrency +
        ") | Unrealized P/L |",
      "|---|---|---|---:|---:|---:|---:|---:|"
    );
    for (const h of input.holdings) {
      lines.push(
        `| **${h.symbol}** | ${h.name} | ${h.portfolioName} | ${fmtNum(h.quantity, 4)} | ${fmtNum(h.averageCost)} ${h.currency} | ${fmtNum(h.marketPrice)} ${h.currency} | ${fmtNum(h.marketValueBase)} | ${fmtSigned(h.unrealizedPlBase, input.baseCurrency)} (${fmtPct(h.unrealizedPlPercent)}) |`
      );
    }
    lines.push("");
  }

  if (input.excludedOptionsCount && input.excludedOptionsCount > 0) {
    lines.push(
      "## 5. หมายเหตุพอร์ตความเสี่ยงสูง",
      "",
      `- มีพอร์ต Options/ความเสี่ยงสูงจำนวน ${input.excludedOptionsCount} พอร์ตที่ตั้งค่าแยกออกจาก Quarterly Snapshot หลัก (ไม่นำมารวมในยอดด้านบน)`,
      ""
    );
  }

  lines.push(
    "---",
    "_สร้างอัตโนมัติโดย Wealth Investor — บัญชีธุรกรรมคือแหล่งความจริงหลัก (Ledger-first)_",
    ""
  );

  return lines.join("\n");
}

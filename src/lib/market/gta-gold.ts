export const GTA_BAR_BUY_SYMBOL = "GTA_BAR_BUY";
export const GTA_ORNAMENT_BUY_SYMBOL = "GTA_ORNAMENT_BUY";

export interface GtaGoldResult {
  ok: boolean;
  barBuy: number | null;
  barSell: number | null;
  ornamentBuy: number | null;
  ornamentSell: number | null;
  asOf: string;
  source: "chnwt_api" | "goldtraders_html" | "none";
  error?: string;
}

interface ChnwtGoldApiResponse {
  status?: string;
  response?: {
    date?: string;
    update_time?: string;
    price?: {
      gold?: {
        buy?: string | number;
        sell?: string | number;
      };
      gold_bar?: {
        buy?: string | number;
        sell?: string | number;
      };
    };
  };
}

const REQUEST_TIMEOUT_MS = 7000;

function parseThaiNumber(value: string | number | undefined | null): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/,/g, "").replace(/[^\d.]/g, "").trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function isSaneThaiGoldPrice(price: number | null): price is number {
  return price !== null && price >= 10000 && price <= 500000;
}

async function fetchFromChnwtApi(): Promise<GtaGoldResult | null> {
  try {
    const response = await fetch("https://api.chnwt.dev/thai-gold-api/latest", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });

    if (!response.ok) return null;
    const data = (await response.json()) as ChnwtGoldApiResponse;
    const priceBlock = data.response?.price;
    if (!priceBlock) return null;

    const barBuy = parseThaiNumber(priceBlock.gold_bar?.buy);
    const barSell = parseThaiNumber(priceBlock.gold_bar?.sell);
    const ornamentBuy = parseThaiNumber(priceBlock.gold?.buy);
    const ornamentSell = parseThaiNumber(priceBlock.gold?.sell);

    if (!isSaneThaiGoldPrice(barBuy) && !isSaneThaiGoldPrice(ornamentBuy)) {
      return null;
    }

    return {
      ok: true,
      barBuy: isSaneThaiGoldPrice(barBuy) ? barBuy : null,
      barSell: isSaneThaiGoldPrice(barSell) ? barSell : null,
      ornamentBuy: isSaneThaiGoldPrice(ornamentBuy) ? ornamentBuy : null,
      ornamentSell: isSaneThaiGoldPrice(ornamentSell) ? ornamentSell : null,
      asOf: new Date().toISOString(),
      source: "chnwt_api",
    };
  } catch {
    return null;
  }
}

function extractSpanNumber(html: string, idFragment: string): number | null {
  const regex = new RegExp(`id="[^"]*${idFragment}[^"]*"[^>]*>([^<]+)<`, "i");
  const match = html.match(regex);
  if (!match?.[1]) return null;
  return parseThaiNumber(match[1]);
}

async function fetchFromGoldTradersHtml(): Promise<GtaGoldResult | null> {
  try {
    const response = await fetch("https://www.goldtraders.org.th/", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });

    if (!response.ok) return null;
    const html = await response.text();

    const barBuy = extractSpanNumber(html, "lblBLBuy");
    const barSell = extractSpanNumber(html, "lblBLSell");
    const ornamentBuy = extractSpanNumber(html, "lblOMBuy");
    const ornamentSell = extractSpanNumber(html, "lblOMSell");

    if (!isSaneThaiGoldPrice(barBuy) && !isSaneThaiGoldPrice(ornamentBuy)) {
      return null;
    }

    return {
      ok: true,
      barBuy: isSaneThaiGoldPrice(barBuy) ? barBuy : null,
      barSell: isSaneThaiGoldPrice(barSell) ? barSell : null,
      ornamentBuy: isSaneThaiGoldPrice(ornamentBuy) ? ornamentBuy : null,
      ornamentSell: isSaneThaiGoldPrice(ornamentSell) ? ornamentSell : null,
      asOf: new Date().toISOString(),
      source: "goldtraders_html",
    };
  } catch {
    return null;
  }
}

export async function fetchGtaGoldPrices(): Promise<GtaGoldResult> {
  const primary = await fetchFromChnwtApi();
  if (primary) return primary;

  const fallback = await fetchFromGoldTradersHtml();
  if (fallback) return fallback;

  return {
    ok: false,
    barBuy: null,
    barSell: null,
    ornamentBuy: null,
    ornamentSell: null,
    asOf: new Date().toISOString(),
    source: "none",
    error: "Thai Gold Association (GTA) upstream feeds are currently unreachable",
  };
}

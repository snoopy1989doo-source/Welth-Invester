/**
 * Pure client-safe helper returning ordered candidate logo URLs for US stocks & ETFs.
 * Never imports server-only modules or environment variables.
 */
export function getStockLogoCandidates(
  symbol: string,
  existingLogoUrl?: string | null
): string[] {
  const candidates: string[] = [];
  const trimmedExisting = existingLogoUrl?.trim();
  if (trimmedExisting) {
    candidates.push(trimmedExisting);
  }

  const normalized = symbol.trim().toUpperCase();
  if (
    !normalized ||
    normalized.startsWith("^") ||
    normalized.includes("=") ||
    normalized.startsWith("GTA_")
  ) {
    return candidates;
  }

  // Strip optional exchange suffix like .US if present
  const cleanTicker = normalized.replace(/\.US$/i, "");
  if (!/^[A-Z0-9.-]{1,12}$/.test(cleanTicker)) {
    return candidates;
  }

  const encoded = encodeURIComponent(cleanTicker);
  const parqet = `https://assets.parqet.com/logos/symbol/${encoded}?format=png`;
  const fmp = `https://financialmodelingprep.com/image-stock/${encoded}.png`;

  if (!candidates.includes(parqet)) candidates.push(parqet);
  if (!candidates.includes(fmp)) candidates.push(fmp);

  return candidates;
}

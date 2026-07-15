import type { PriceBar } from "./types";

function parseNumber(value: string): number {
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parsePriceSeriesCsv(input: string): PriceBar[] {
  const lines = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length <= 1) {
    return [];
  }

  const rows: PriceBar[] = [];
  for (const line of lines.slice(1)) {
    const [date, open, high, low, close, volume] = line.split(",");
    if (!date) {
      continue;
    }

    rows.push({
      date: date.trim(),
      open: parseNumber(open ?? "0"),
      high: parseNumber(high ?? "0"),
      low: parseNumber(low ?? "0"),
      close: parseNumber(close ?? "0"),
      volume: parseNumber(volume ?? "0")
    });
  }

  return rows.sort((left, right) => Date.parse(left.date) - Date.parse(right.date));
}

export async function loadPriceSeriesFromCsv(
  path = "/data/btc-usd-daily.csv",
  fetchImpl: typeof fetch = fetch
): Promise<PriceBar[]> {
  const response = await fetchImpl(path, {
    method: "GET",
    headers: {
      Accept: "text/csv"
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to load CSV data from ${path}`);
  }

  const csv = await response.text();
  return parsePriceSeriesCsv(csv);
}

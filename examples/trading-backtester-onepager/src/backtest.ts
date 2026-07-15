import { deterministicHash } from "@notebook/core";

import type { BacktestConfig, BacktestResult, BacktestSummary, BacktestTrade, EquityPoint, PriceBar } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

function normalizeConfig(config: BacktestConfig): BacktestConfig {
  const shortWindow = Math.max(2, Math.floor(config.shortWindow));
  const longWindow = Math.max(shortWindow + 1, Math.floor(config.longWindow));
  return {
    shortWindow,
    longWindow,
    startingCash: Math.max(1, config.startingCash),
    feeBps: Math.max(0, config.feeBps)
  };
}

export function computeSimpleMovingAverage(values: number[], window: number): Array<number | null> {
  const output: Array<number | null> = Array(values.length).fill(null);
  if (window <= 0) {
    return output;
  }

  let rolling = 0;
  for (let index = 0; index < values.length; index += 1) {
    rolling += values[index];
    if (index >= window) {
      rolling -= values[index - window];
    }
    if (index >= window - 1) {
      output[index] = rolling / window;
    }
  }

  return output;
}

function buildEmptySummary(symbol: string, startingCash: number): BacktestSummary {
  return {
    symbol,
    bars: 0,
    startingCash,
    finalEquity: startingCash,
    totalReturnPct: 0,
    cagrPct: 0,
    maxDrawdownPct: 0,
    trades: 0,
    winRatePct: 0
  };
}

export function runMovingAverageBacktest(
  bars: PriceBar[],
  config: BacktestConfig,
  symbol = "BTC-USD"
): BacktestResult {
  const normalized = normalizeConfig(config);
  if (bars.length === 0) {
    return {
      equityCurve: [],
      trades: [],
      summary: buildEmptySummary(symbol, normalized.startingCash)
    };
  }

  const sortedBars = [...bars].sort((left, right) => Date.parse(left.date) - Date.parse(right.date));
  const closes = sortedBars.map((bar) => bar.close);
  const shortSma = computeSimpleMovingAverage(closes, normalized.shortWindow);
  const longSma = computeSimpleMovingAverage(closes, normalized.longWindow);
  const feeRate = normalized.feeBps / 10_000;

  let cash = normalized.startingCash;
  let quantity = 0;
  let costBasis = 0;
  let peakEquity = normalized.startingCash;
  let winningTrades = 0;

  const trades: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [];

  for (let index = 0; index < sortedBars.length; index += 1) {
    const bar = sortedBars[index];
    const short = shortSma[index];
    const long = longSma[index];
    let signal: EquityPoint["signal"] = "hold";

    const hasSignal = short !== null && long !== null;
    const shouldBuy = hasSignal && short > long && quantity === 0;
    const shouldSell = quantity > 0 && ((hasSignal && short < long) || index === sortedBars.length - 1);

    if (shouldBuy) {
      const feePaid = cash * feeRate;
      const notional = cash - feePaid;
      quantity = notional / bar.close;
      costBasis = notional + feePaid;
      cash = 0;
      signal = "buy";

      trades.push({
        id: `trade-${deterministicHash({ index, side: "buy", date: bar.date }).slice(1, 9)}`,
        date: bar.date,
        side: "buy",
        price: bar.close,
        quantity,
        notional,
        feePaid
      });
    } else if (shouldSell) {
      const gross = quantity * bar.close;
      const feePaid = gross * feeRate;
      const net = gross - feePaid;
      const realizedPnl = net - costBasis;

      if (realizedPnl > 0) {
        winningTrades += 1;
      }

      trades.push({
        id: `trade-${deterministicHash({ index, side: "sell", date: bar.date }).slice(1, 9)}`,
        date: bar.date,
        side: "sell",
        price: bar.close,
        quantity,
        notional: gross,
        feePaid,
        realizedPnl
      });

      cash = net;
      quantity = 0;
      costBasis = 0;
      signal = "sell";
    }

    const holdings = quantity * bar.close;
    const equity = cash + holdings;
    peakEquity = Math.max(peakEquity, equity);
    const drawdownPct = peakEquity === 0 ? 0 : ((peakEquity - equity) / peakEquity) * 100;

    equityCurve.push({
      date: bar.date,
      close: bar.close,
      shortSma: short,
      longSma: long,
      signal,
      positionQuantity: quantity,
      cash,
      equity,
      drawdownPct
    });
  }

  const finalEquity = equityCurve[equityCurve.length - 1]?.equity ?? normalized.startingCash;
  const totalReturnPct = ((finalEquity - normalized.startingCash) / normalized.startingCash) * 100;

  const startedAt = Date.parse(sortedBars[0].date);
  const endedAt = Date.parse(sortedBars[sortedBars.length - 1].date);
  const days = Math.max(1, Math.round((endedAt - startedAt) / DAY_MS));
  const years = days / 365.25;
  const cagrPct = (Math.pow(finalEquity / normalized.startingCash, 1 / years) - 1) * 100;

  const maxDrawdownPct = equityCurve.reduce(
    (currentMax, point) => Math.max(currentMax, point.drawdownPct),
    0
  );

  const closedTrades = trades.filter((trade) => trade.side === "sell").length;
  const winRatePct = closedTrades === 0 ? 0 : (winningTrades / closedTrades) * 100;

  return {
    equityCurve,
    trades,
    summary: {
      symbol,
      bars: sortedBars.length,
      startingCash: normalized.startingCash,
      finalEquity,
      totalReturnPct,
      cagrPct,
      maxDrawdownPct,
      trades: closedTrades,
      winRatePct
    }
  };
}

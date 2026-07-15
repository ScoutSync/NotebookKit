export interface PriceBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface BacktestConfig {
  shortWindow: number;
  longWindow: number;
  startingCash: number;
  feeBps: number;
}

export interface BacktestTrade {
  id: string;
  date: string;
  side: "buy" | "sell";
  price: number;
  quantity: number;
  notional: number;
  feePaid: number;
  realizedPnl?: number;
}

export interface EquityPoint {
  date: string;
  close: number;
  shortSma: number | null;
  longSma: number | null;
  signal: "buy" | "sell" | "hold";
  positionQuantity: number;
  cash: number;
  equity: number;
  drawdownPct: number;
}

export interface BacktestSummary {
  symbol: string;
  bars: number;
  startingCash: number;
  finalEquity: number;
  totalReturnPct: number;
  cagrPct: number;
  maxDrawdownPct: number;
  trades: number;
  winRatePct: number;
}

export interface BacktestResult {
  equityCurve: EquityPoint[];
  trades: BacktestTrade[];
  summary: BacktestSummary;
}

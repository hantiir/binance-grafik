export type Market = "spot" | "futures";

const REST_SPOT = "https://api.binance.com";
const WS_SPOT = "wss://stream.binance.com:9443";
const REST_FUT = "https://fapi.binance.com";
const WS_FUT = "wss://fstream.binance.com";

export type Sym = {
  symbol: string;
  base: string;
  quote: string;
  tickSize: string;
  pricePrecision: number;
};

export type Tick = { last: number; changePct: number; quoteVol: number };

export type FutInfo = {
  mark: number;
  fundingRate: number;
  nextFunding: number;
  openInterest: number;
};

export type Bar = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnover: number;
};

export const INTERVALS: { key: string; label: string; span: number; type: string }[] = [
  { key: "1s", label: "1sn", span: 1, type: "second" },
  { key: "15s", label: "15sn", span: 15, type: "second" },
  { key: "1m", label: "1dk", span: 1, type: "minute" },
  { key: "5m", label: "5dk", span: 5, type: "minute" },
  { key: "15m", label: "15dk", span: 15, type: "minute" },
  { key: "1h", label: "1sa", span: 1, type: "hour" },
  { key: "4h", label: "4sa", span: 4, type: "hour" },
  { key: "1d", label: "1G", span: 1, type: "day" },
  { key: "1w", label: "1H", span: 1, type: "week" },
];

const QUOTES = new Set(["USDT", "FDUSD", "USDC", "TRY", "BTC"]);

function decimals(step: string): number {
  const s = String(step).replace(/0+$/, "").replace(/\.$/, "");
  const dot = s.indexOf(".");
  return dot === -1 ? 0 : Math.min(8, s.length - dot - 1);
}

export async function loadSymbols(market: Market): Promise<Sym[]> {
  if (market === "futures") {
    const res = await fetch(`${REST_FUT}/fapi/v1/exchangeInfo`);
    if (!res.ok) throw new Error("exchangeInfo " + res.status);
    const json = await res.json();
    const out: Sym[] = [];
    for (const s of json.symbols ?? []) {
      if (s.status !== "TRADING") continue;
      if (s.contractType !== "PERPETUAL") continue;
      if (s.quoteAsset !== "USDT" && s.quoteAsset !== "USDC") continue;
      const filter = (s.filters ?? []).find((f: any) => f.filterType === "PRICE_FILTER");
      if (!filter) continue;
      out.push({
        symbol: s.symbol,
        base: s.baseAsset,
        quote: s.quoteAsset,
        tickSize: filter.tickSize,
        pricePrecision: Math.min(8, decimals(filter.tickSize)),
      });
    }
    out.sort((a, b) => a.quote.localeCompare(b.quote) || a.base.localeCompare(b.base));
    return out;
  }
  const res = await fetch(`${REST_SPOT}/api/v3/exchangeInfo`);
  if (!res.ok) throw new Error("exchangeInfo " + res.status);
  const json = await res.json();
  const out: Sym[] = [];
  for (const s of json.symbols ?? []) {
    if (s.status !== "TRADING") continue;
    if (!QUOTES.has(s.quoteAsset)) continue;
    if (!s.isSpotTradingAllowed) continue;
    const filter = (s.filters ?? []).find((f: any) => f.filterType === "PRICE_FILTER");
    if (!filter) continue;
    out.push({
      symbol: s.symbol,
      base: s.baseAsset,
      quote: s.quoteAsset,
      tickSize: filter.tickSize,
      pricePrecision: Math.min(8, decimals(filter.tickSize)),
    });
  }
  out.sort((a, b) => a.quote.localeCompare(b.quote) || a.base.localeCompare(b.base));
  return out;
}

export async function loadTickers(market: Market): Promise<Record<string, Tick>> {
  const res = await fetch(market === "futures" ? `${REST_FUT}/fapi/v1/ticker/24hr` : `${REST_SPOT}/api/v3/ticker/24hr`);
  if (!res.ok) throw new Error("ticker " + res.status);
  const json: any[] = await res.json();
  const map: Record<string, Tick> = {};
  for (const t of json) {
    map[t.symbol] = {
      last: Number(t.lastPrice),
      changePct: Number(t.priceChangePercent),
      quoteVol: Number(t.quoteVolume),
    };
  }
  return map;
}

/** Futures-only: mark price, funding rate, next funding time and open interest. */
export async function loadFuturesInfo(symbol: string): Promise<FutInfo | null> {
  const [p, oi] = await Promise.all([
    fetch(`${REST_FUT}/fapi/v1/premiumIndex?symbol=${symbol}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`${REST_FUT}/fapi/v1/openInterest?symbol=${symbol}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);
  if (!p) return null;
  return {
    mark: Number(p.markPrice),
    fundingRate: Number(p.lastFundingRate),
    nextFunding: Number(p.nextFundingTime),
    openInterest: Number(oi?.openInterest ?? 0),
  };
}

export function toBar(k: any[]): Bar {
  return {
    timestamp: Number(k[0]),
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
    volume: Number(k[5]),
    turnover: Number(k[7]),
  };
}

const SUB_MINUTE_MS: Record<string, number> = { "1s": 1000, "15s": 15_000 };

function bucketBars(bars: Bar[], bucketMs: number): Bar[] {
  const out: Bar[] = [];
  for (const b of bars) {
    const ts = Math.floor(b.timestamp / bucketMs) * bucketMs;
    const prev = out[out.length - 1];
    if (!prev || prev.timestamp !== ts) {
      out.push({ ...b, timestamp: ts });
    } else {
      prev.high = Math.max(prev.high, b.high);
      prev.low = Math.min(prev.low, b.low);
      prev.close = b.close;
      prev.volume += b.volume;
      prev.turnover += b.turnover;
    }
  }
  return out;
}

type AggTrade = { a: number; T: number; p: string; q: string };

function tradesToBars(trades: AggTrade[], bucketMs: number): Bar[] {
  if (!trades.length) return [];
  const out: Bar[] = [];
  for (const t of trades) {
    const price = Number(t.p);
    const qty = Number(t.q);
    const ts = Math.floor(t.T / bucketMs) * bucketMs;
    const prev = out[out.length - 1];
    if (!prev) {
      out.push({ timestamp: ts, open: price, high: price, low: price, close: price, volume: qty, turnover: price * qty });
    } else if (prev.timestamp === ts) {
      prev.high = Math.max(prev.high, price);
      prev.low = Math.min(prev.low, price);
      prev.close = price;
      prev.volume += qty;
      prev.turnover += price * qty;
    } else {
      for (let gap = prev.timestamp + bucketMs; gap < ts; gap += bucketMs) {
        out.push({
          timestamp: gap,
          open: prev.close,
          high: prev.close,
          low: prev.close,
          close: prev.close,
          volume: 0,
          turnover: 0,
        });
      }
      out.push({ timestamp: ts, open: price, high: price, low: price, close: price, volume: qty, turnover: price * qty });
    }
  }
  return out;
}

async function fetchAggTrades(
  symbol: string,
  limit = 1000,
  endTime?: number,
  fromId?: number,
  signal?: AbortSignal,
): Promise<AggTrade[]> {
  const url = new URL(`${REST_FUT}/fapi/v1/aggTrades`);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("limit", String(limit));
  if (endTime) url.searchParams.set("endTime", String(Math.floor(endTime) - 1));
  if (fromId !== undefined) url.searchParams.set("fromId", String(fromId));
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("aggTrades " + res.status);
  return res.json();
}

export async function fetchKlines(
  market: Market,
  symbol: string,
  interval: string,
  limit = 500,
  endTime?: number,
  signal?: AbortSignal,
): Promise<Bar[]> {
  if (market === "futures" && interval in SUB_MINUTE_MS) {
    const trades = await fetchAggTrades(symbol, 1000, endTime, undefined, signal);
    return tradesToBars(trades, SUB_MINUTE_MS[interval]);
  }
  const isSpot15s = market === "spot" && interval === "15s";
  const reqInterval = isSpot15s ? "1s" : interval;
  const reqLimit = isSpot15s ? Math.min(1000, limit * 15) : limit;
  const url = new URL(market === "futures" ? `${REST_FUT}/fapi/v1/klines` : `${REST_SPOT}/api/v3/klines`);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("interval", reqInterval);
  url.searchParams.set("limit", String(reqLimit));
  if (endTime) url.searchParams.set("endTime", String(Math.floor(endTime) - 1));
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("klines " + res.status);
  const json: any[][] = await res.json();
  const bars = json.map(toBar);
  return isSpot15s ? bucketBars(bars, 15_000) : bars;
}

function openWs(url: string, onMessage: (data: any) => void): () => void {
  let disposed = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: number | undefined;

  const connect = () => {
    if (disposed) return;
    const ws = new WebSocket(url);
    socket = ws;
    ws.onmessage = (ev) => {
      try {
        onMessage(JSON.parse(ev.data));
      } catch {
        /* ignore malformed frame */
      }
    };
    ws.onerror = () => ws.close();
    ws.onclose = () => {
      if (disposed) return;
      reconnectTimer = window.setTimeout(connect, 1500);
    };
  };

  connect();
  return () => {
    disposed = true;
    window.clearTimeout(reconnectTimer);
    socket?.close();
  };
}

/** Live kline stream with automatic 1s REST fallback when WS is silent; returns a disposer. */
export function subscribeKline(
  market: Market,
  symbol: string,
  interval: string,
  onBar: (bar: Bar) => void,
): () => void {
  const base = market === "futures" ? WS_FUT : WS_SPOT;
  const isFutSub = market === "futures" && interval in SUB_MINUTE_MS;
  const isSpot15s = market === "spot" && interval === "15s";
  const bucketMs = SUB_MINUTE_MS[interval] ?? 0;

  let lastWsAt = 0;
  let disposed = false;
  let polling = false;
  let lastTradeId: number | undefined;
  let curBar: Bar | null = null;

  const pushTrade = (t: AggTrade) => {
    const price = Number(t.p);
    const qty = Number(t.q);
    const ts = Math.floor(t.T / bucketMs) * bucketMs;
    if (!curBar || curBar.timestamp < ts) {
      curBar = { timestamp: ts, open: price, high: price, low: price, close: price, volume: qty, turnover: price * qty };
    } else if (curBar.timestamp === ts) {
      curBar.high = Math.max(curBar.high, price);
      curBar.low = Math.min(curBar.low, price);
      curBar.close = price;
      curBar.volume += qty;
      curBar.turnover += price * qty;
    }
    onBar({ ...curBar });
  };

  const pushSpot15s = (b: Bar) => {
    const ts = Math.floor(b.timestamp / 15_000) * 15_000;
    if (!curBar || curBar.timestamp < ts) {
      curBar = { ...b, timestamp: ts };
    } else if (curBar.timestamp === ts) {
      curBar.high = Math.max(curBar.high, b.high);
      curBar.low = Math.min(curBar.low, b.low);
      curBar.close = b.close;
      curBar.volume += b.volume;
      curBar.turnover += b.turnover;
    }
    onBar({ ...curBar });
  };

  const stream = isFutSub
    ? `${symbol.toLowerCase()}@aggTrade`
    : `${symbol.toLowerCase()}@kline_${isSpot15s ? "1s" : interval}`;

  const stopWs = openWs(`${base}/ws/${stream}`, (msg) => {
    if (isFutSub) {
      if (!msg || msg.p === undefined) return;
      lastWsAt = Date.now();
      pushTrade({ a: msg.a, T: msg.T, p: msg.p, q: msg.q });
      return;
    }
    const k = msg?.k;
    if (!k) return;
    lastWsAt = Date.now();
    const bar: Bar = {
      timestamp: k.t,
      open: Number(k.o),
      high: Number(k.h),
      low: Number(k.l),
      close: Number(k.c),
      volume: Number(k.v),
      turnover: Number(k.q),
    };
    if (isSpot15s) pushSpot15s(bar);
    else onBar(bar);
  });

  const pollId = window.setInterval(async () => {
    if (disposed || polling || Date.now() - lastWsAt < 2000) return;
    polling = true;
    try {
      if (isFutSub) {
        const trades = await fetchAggTrades(
          symbol,
          lastTradeId !== undefined ? 500 : 120,
          undefined,
          lastTradeId !== undefined ? lastTradeId + 1 : undefined,
        );
        if (!disposed && trades.length > 0) {
          lastTradeId = trades[trades.length - 1].a;
          for (const t of trades) pushTrade(t);
        }
      } else {
        const bars = await fetchKlines(market, symbol, interval, 2);
        if (!disposed && bars.length > 0) {
          for (const bar of bars) onBar(bar);
        }
      }
    } catch {
      /* ignore transient fetch error */
    } finally {
      polling = false;
    }
  }, 1000);

  return () => {
    disposed = true;
    window.clearInterval(pollId);
    stopWs();
  };
}

/** Live 24h mini-ticker array stream for all symbols; returns a disposer. */
export function subscribeMiniTickers(
  market: Market,
  onTicks: (patch: Record<string, Tick>) => void,
): () => void {
  const base = market === "futures" ? WS_FUT : WS_SPOT;
  return openWs(`${base}/ws/!miniTicker@arr`, (list) => {
    if (!Array.isArray(list) || list.length === 0) return;
    const patch: Record<string, Tick> = {};
    for (const t of list) {
      const last = Number(t.c);
      const open = Number(t.o);
      patch[t.s] = {
        last,
        changePct: open > 0 ? ((last - open) / open) * 100 : 0,
        quoteVol: Number(t.q),
      };
    }
    onTicks(patch);
  });
}

/** Futures-only live mark price & funding rate stream (1s); returns a disposer. */
export function subscribeMarkPrice(
  symbol: string,
  onMark: (data: { mark: number; fundingRate: number; nextFunding: number }) => void,
): () => void {
  const stream = `${symbol.toLowerCase()}@markPrice@1s`;
  return openWs(`${WS_FUT}/ws/${stream}`, (d) => {
    if (!d || d.p === undefined) return;
    onMark({
      mark: Number(d.p),
      fundingRate: Number(d.r),
      nextFunding: Number(d.T),
    });
  });
}

export const fmtPrice = (v: number, precision: number) =>
  Number.isFinite(v)
    ? v.toLocaleString("tr-TR", {
        minimumFractionDigits: Math.min(precision, 8),
        maximumFractionDigits: Math.min(precision, 8),
      })
    : "—";

export const fmtPct = (v: number) =>
  `${v >= 0 ? "+" : ""}${v.toFixed(2).replace(".", ",")}%`;

export const fmtVol = (v: number) =>
  v >= 1e9 ? (v / 1e9).toFixed(2) + " Mr" : v >= 1e6 ? (v / 1e6).toFixed(2) + " M" : v >= 1e3 ? (v / 1e3).toFixed(1) + " B" : String(Math.round(v));

export const fmtFunding = (rate: number) =>
  `${rate >= 0 ? "+" : ""}${(rate * 100).toFixed(4).replace(".", ",")}%`;

export const fmtCountdown = (ms: number) => {
  if (!Number.isFinite(ms) || ms <= 0) return "00:00:00";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
};

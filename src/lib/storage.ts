const KEY = "bchart.v1";

export type Market = "spot" | "futures";

export type SavedOverlay = {
  name: string;
  points: { timestamp?: number; value?: number }[];
  styles?: Record<string, unknown>;
  extendData?: unknown;
};

export type SavedIndicators = Record<string, { name: string; paneId?: string }[]>;

export type FibLevel = { ratio: number; color: string; visible: boolean };

export type FibSettings = {
  levels: FibLevel[];
  log: boolean;
  trendLine: boolean;
  fill: boolean;
  labels: boolean;
  extend: "none" | "left" | "right" | "both";
};

export const DEFAULT_FIB: FibSettings = {
  levels: [
    { ratio: 0, color: "#c9d1e0", visible: true },
    { ratio: 0.236, color: "#8b9bb8", visible: true },
    { ratio: 0.382, color: "#8b9bb8", visible: true },
    { ratio: 0.5, color: "#e0b341", visible: true },
    { ratio: 0.618, color: "#8b9bb8", visible: true },
    { ratio: 0.786, color: "#8b9bb8", visible: true },
    { ratio: 1, color: "#c9d1e0", visible: true },
  ],
  log: true,
  trendLine: false,
  fill: true,
  labels: true,
  extend: "none",
};

export const sanitizeFib = (input?: Partial<FibSettings> | null): FibSettings => {
  const src = input ?? {};
  const levels = (Array.isArray(src.levels) ? src.levels : DEFAULT_FIB.levels)
    .filter((l) => Number.isFinite(l?.ratio))
    .slice(0, 30)
    .map((l) => ({
      ratio: Math.min(100, Math.max(0, Number(l.ratio))),
      color: typeof l.color === "string" && /^#[0-9a-f]{3,8}$/i.test(l.color) ? l.color : "#8b9bb8",
      visible: l.visible !== false,
    }));
  return {
    levels: levels.length ? levels : DEFAULT_FIB.levels.map((l) => ({ ...l })),
    log: src.log !== false,
    trendLine: src.trendLine === true,
    fill: src.fill !== false,
    labels: src.labels !== false,
    extend: src.extend === "left" || src.extend === "right" || src.extend === "both" ? src.extend : "none",
  };
};


export type PriceAlert = {
  id: string;
  market: Market;
  symbol: string;
  target: number;
  condition: "above" | "below";
  note?: string;
  createdAt: number;
  triggered?: boolean;
};

type State = {
  market: Market;
  symbol: string;
  futSymbol: string;
  interval: string;
  favorites: string[];
  favoritesFutures: string[];
  overlays: Record<string, SavedOverlay[]>;
  indicators: SavedIndicators;
  alerts: PriceAlert[];
  fib: FibSettings;
};

const defaults: State = {
  market: "spot",
  symbol: "BTCUSDT",
  futSymbol: "BTCUSDT",
  interval: "15m",
  favorites: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"],
  favoritesFutures: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"],
  overlays: {},
  indicators: {},
  alerts: [],
  fib: DEFAULT_FIB,
};

/** Eski `Sembol|Interval` anahtarlarını sembol bazlı anahtara taşır, kopyaları ayıklar */
function migrateOverlays(map: unknown): Record<string, SavedOverlay[]> {
  const src = (map ?? {}) as Record<string, SavedOverlay[]>;
  const out: Record<string, SavedOverlay[]> = {};
  const seen = new Set<string>();
  for (const [key, list] of Object.entries(src)) {
    if (!Array.isArray(list)) continue;
    const head = key.includes("|") ? key.split("|")[0] : key;
    const futures = head.startsWith("fut:");
    const target = key.includes("|")
      ? futures
        ? `ovf:${head.slice(4)}`
        : `ov:${head}`
      : key;
    for (const ov of list) {
      const sig = target + JSON.stringify([ov?.name, ov?.points]);
      if (seen.has(sig)) continue;
      seen.add(sig);
      (out[target] ??= []).push(ov);
    }
  }
  return out;
}

function read(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed, fib: sanitizeFib(parsed.fib), overlays: migrateOverlays(parsed.overlays) };
  } catch {
    return { ...defaults };
  }
}

let state = read();

export const store = {
  get: () => state,
  set(patch: Partial<State>) {
    state = { ...state, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* quota */
    }
  },
  toggleFavorite(symbol: string) {
    const market = state.market;
    if (market === "futures") {
      const favoritesFutures = state.favoritesFutures.includes(symbol)
        ? state.favoritesFutures.filter((s) => s !== symbol)
        : [...state.favoritesFutures, symbol];
      store.set({ favoritesFutures });
      return favoritesFutures;
    }
    const favorites = state.favorites.includes(symbol)
      ? state.favorites.filter((s) => s !== symbol)
      : [...state.favorites, symbol];
    store.set({ favorites });
    return favorites;
  },
  saveOverlays(key: string, overlays: SavedOverlay[]) {
    const overlaysMap = { ...state.overlays, [key]: overlays };
    store.set({ overlays: overlaysMap });
  },
  saveIndicators(key: string, list: { name: string; paneId?: string }[]) {
    store.set({ indicators: { ...state.indicators, [key]: list } });
  },
  fib: () => sanitizeFib(state.fib),
  setFib(settings: FibSettings) {
    store.set({ fib: sanitizeFib(settings) });
  },
};

export const chartKey = (market: Market, symbol: string, interval: string) =>
  market === "futures" ? `fut:${symbol}|${interval}` : `${symbol}|${interval}`;

/** Çizimler zaman diliminden bağımsızdır: sembol bazlı anahtar */
export const overlayKey = (market: Market, symbol: string) =>
  market === "futures" ? `ovf:${symbol}` : `ov:${symbol}`;


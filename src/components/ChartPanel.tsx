import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { dispose, init, registerOverlay, type Chart } from "klinecharts";
import abcd from "@klinecharts/extension/overlays/abcd";
import anyWaves from "@klinecharts/extension/overlays/anyWaves";
import arrow from "@klinecharts/extension/overlays/arrow";
import circle from "@klinecharts/extension/overlays/circle";
import eightWaves from "@klinecharts/extension/overlays/eightWaves";
import fibonacciCircle from "@klinecharts/extension/overlays/fibonacciCircle";
import fibonacciExtension from "@klinecharts/extension/overlays/fibonacciExtension";
import fibonacciSegment from "@klinecharts/extension/overlays/fibonacciSegment";
import fibonacciSpeedResistanceFan from "@klinecharts/extension/overlays/fibonacciSpeedResistanceFan";
import fibonacciSpiral from "@klinecharts/extension/overlays/fibonacciSpiral";
import fiveWaves from "@klinecharts/extension/overlays/fiveWaves";
import gannBox from "@klinecharts/extension/overlays/gannBox";
import measure from "@klinecharts/extension/overlays/measure";
import parallelogram from "@klinecharts/extension/overlays/parallelogram";
import rect from "@klinecharts/extension/overlays/rect";
import threeWaves from "@klinecharts/extension/overlays/threeWaves";
import triangle from "@klinecharts/extension/overlays/triangle";
import xabcd from "@klinecharts/extension/overlays/xabcd";
import { INTERVALS, fetchKlines, subscribeKline, type Market, type Sym } from "../lib/binance";
import { chartStyles } from "../lib/chartStyles";
import { chartKey, overlayKey, sanitizeFib, store, type FibSettings, type SavedOverlay } from "../lib/storage";
import { registerFibOverlay } from "../lib/fibOverlay";
import { OverlayToolbar } from "./OverlayToolbar";

export type ChartHandle = {
  clearOverlays: () => void;
  removeIndicator: (name: string) => void;
  screenshot: () => void;
  getScreenshotDataUrl: () => string | null;
  scrollToLatest: () => void;
  countOverlays: () => number;
  applyFibSettings: (settings: FibSettings) => void;
};

let overlaysRegistered = false;
const EXT_OVERLAYS = [
  abcd, anyWaves, arrow, circle, eightWaves, fibonacciCircle, fibonacciExtension,
  fibonacciSegment, fibonacciSpeedResistanceFan, fibonacciSpiral, fiveWaves, gannBox,
  measure, parallelogram, rect, threeWaves, triangle, xabcd,
];

function registerExtensions() {
  if (overlaysRegistered) return;
  overlaysRegistered = true;
  registerFibOverlay();
  for (const o of EXT_OVERLAYS) {
    try {
      if (o?.name) registerOverlay(o);
    } catch {
      /* already registered */
    }
  }
}

function saveOverlays(chart: Chart, key: string, ignoreId: string | null = null) {
  const saved: SavedOverlay[] = chart
    .getOverlays()
    .filter((o: any) => !ignoreId || o.id !== ignoreId)
    .map((o: any) => ({
      name: o.name,
      points: (o.points ?? []).map((p: any) => ({ timestamp: p.timestamp, value: p.value })),
      styles: o.styles,
      extendData: o.extendData ?? undefined,
    }));
  const existing = store.get().overlays[key] ?? [];
  if (!saved.length && !existing.length) return;
  if (JSON.stringify(existing) === JSON.stringify(saved)) return;
  store.saveOverlays(key, saved);
}

const AXIS_H = 26;

function fitPanes(chart: Chart, el: HTMLElement) {
  const panes = chart.getPaneOptions();
  if (!Array.isArray(panes)) return;
  const extra = panes.filter((p) => p.id !== "candle_pane" && p.id !== "x_axis_pane");
  const extraH = extra.reduce((s, p) => s + (p.height ?? 100), 0);
  const mainH = Math.max(140, el.clientHeight - AXIS_H - extra.length - extraH);
  chart.setPaneOptions({ id: "candle_pane", height: mainH });
}

export type AlarmLine = {
  id: string;
  price: number;
  condition: "above" | "below";
  triggered: boolean;
};

type Props = {
  market: Market;
  symbol: Sym;
  interval: string;
  activeTool: string | null;
  toolSeq: number;
  onToolConsumed: () => void;
  onLivePrice?: (symbol: string, price: number) => void;
  indicators: { name: string; paneId?: string }[];
  alarmLines?: AlarmLine[];
  onEditFib?: (overlayId: string) => void;
  onFibChanged?: (settings: FibSettings) => void;
};

export const ChartPanel = forwardRef<ChartHandle, Props>(function ChartPanel(
  { market, symbol, interval, activeTool, toolSeq, onToolConsumed, onLivePrice, indicators, alarmLines, onEditFib, onFibChanged },
  ref,
) {
  const holder = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const keyRef = useRef(chartKey(market, symbol.symbol, interval));
  const symbolRef = useRef(symbol);
  const marketRef = useRef(market);
  const intervalRef = useRef(interval);
  const unsubRef = useRef<null | (() => void)>(null);
  const displayKeyRef = useRef(overlayKey(market, symbol.symbol));
  const prevIntervalRef = useRef(interval);
  const saveTimer = useRef<number | undefined>(undefined);
  const loadedRef = useRef(false);
  const restoreGen = useRef(0);
  const drawingId = useRef<string | null>(null);
  const consumedRef = useRef(onToolConsumed);
  const livePriceRef = useRef(onLivePrice);
  const editFibRef = useRef(onEditFib);
  const fibChangedRef = useRef(onFibChanged);
  const [sel, setSel] = useState<{ id: string; x: number; y: number; fib: boolean; locked: boolean } | null>(null);
  const selIdRef = useRef<string | null>(null);
  selIdRef.current = sel?.id ?? null;
  const indicatorIds = useRef<Record<string, string | null>>({});
  const barsAbort = useRef<AbortController | null>(null);
  const alarmOverlayIds = useRef<Record<string, string>>({});

  symbolRef.current = symbol;
  marketRef.current = market;
  intervalRef.current = interval;
  keyRef.current = chartKey(market, symbol.symbol, interval);
  consumedRef.current = onToolConsumed;
  livePriceRef.current = onLivePrice;
  editFibRef.current = onEditFib;
  fibChangedRef.current = onFibChanged;

  const flush = useCallback(() => {
    const chart = chartRef.current;
    if (chart && loadedRef.current) saveOverlays(chart, displayKeyRef.current, drawingId.current);
  }, []);

  const placeSel = useCallback((overlay: any) => {
    const chart = chartRef.current;
    if (!chart || !overlay?.points?.length) return;
    const coords = chart.convertToPixel(overlay.points) as any;
    const arr = Array.isArray(coords) ? coords : [coords];
    const xs = arr.map((c) => c?.x).filter((n) => Number.isFinite(n));
    const ys = arr.map((c) => c?.y).filter((n) => Number.isFinite(n));
    if (!xs.length || !ys.length) return;
    const width = holder.current?.clientWidth ?? 600;
    setSel({
      id: overlay.id,
      x: Math.max(8, Math.min(width - 240, Math.min(...xs))),
      y: Math.max(8, Math.max(...ys) + 12),
      fib: overlay.name === "fibonacciLine",
      locked: !!overlay.lock,
    });
  }, []);

  const overlayEvents = {
    onSelected: (e: any) => placeSel(e.overlay),
    onPressedMoveEnd: (e: any) => placeSel(e.overlay),
    onRemoved: (e: any) => setSel((s) => (s?.id === e.overlay?.id ? null : s)),
    onDoubleClick: (e: any) => {
      if (e.overlay?.name === "fibonacciLine") editFibRef.current?.(e.overlay.id);
    },
  };

  const applySelColor = (color: string) => {
    const chart = chartRef.current;
    if (!chart || !sel) return;
    const ov = chart.getOverlays().find((o: any) => o.id === sel.id) as any;
    if (ov?.name === "fibonacciLine") {
      const base = sanitizeFib(ov.extendData ?? store.fib());
      const settings = sanitizeFib({ ...base, levels: base.levels.map((l) => ({ ...l, color })) });
      chart.overrideOverlay({ id: sel.id, extendData: settings });
      store.setFib(settings);
      fibChangedRef.current?.(settings);
    } else {
      chart.overrideOverlay({ id: sel.id, styles: { line: { color } } });
    }
    flush();
  };

  const toggleSelLock = () => {
    const chart = chartRef.current;
    if (!chart || !sel) return;
    chart.overrideOverlay({ id: sel.id, lock: !sel.locked });
    setSel({ ...sel, locked: !sel.locked });
    flush();
  };

  const deleteSel = () => {
    const chart = chartRef.current;
    if (!chart || !sel) return;
    chart.removeOverlay({ id: sel.id });
    setSel(null);
    flush();
  };

  useImperativeHandle(ref, () => ({
    clearOverlays: () => {
      chartRef.current?.removeOverlay();
      store.saveOverlays(displayKeyRef.current, []);
    },
    removeIndicator: (name: string) => {
      const id = indicatorIds.current[name];
      if (id) chartRef.current?.removeIndicator({ id });
      delete indicatorIds.current[name];
    },
    scrollToLatest: () => chartRef.current?.scrollToRealTime(200),
    countOverlays: () => chartRef.current?.getOverlays().length ?? 0,
    applyFibSettings: (settings: FibSettings) => {
      const chart = chartRef.current;
      if (!chart) return;
      for (const o of chart.getOverlays() as any[]) {
        if (o.name === "fibonacciLine") {
          chart.overrideOverlay({ id: o.id, extendData: settings });
        }
      }
      flush();
    },
    getScreenshotDataUrl: () => {
      const chart = chartRef.current;
      return chart ? chart.getConvertPictureUrl(true, "png", "#131722") : null;
    },
    screenshot: () => {
      const chart = chartRef.current;
      if (!chart) return;
      const url = chart.getConvertPictureUrl(true, "png", "#131722");
      const a = document.createElement("a");
      a.href = url;
      a.download = `${symbolRef.current.symbol}-${intervalRef.current}.png`;
      a.click();
    },
  }));

  useEffect(() => {
    registerExtensions();
    const el = holder.current;
    if (!el) return;
    const chart = init(el, {
      locale: "en-US",
      styles: chartStyles,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      layout: { yAxis: { position: "right" }, pane: { minHeight: 90 } },
    });
    if (!chart) return;
    chartRef.current = chart;
    if (import.meta.env.DEV) (window as any).__chart = chart;
    (window as any).__chart = chart;

    chart.setDataLoader({
      getBars: async ({ type, timestamp, callback }) => {
        if (type === "backward") {
          callback([], { forward: false, backward: false });
          return;
        }
        const reqKey = keyRef.current;
        const sym = symbolRef.current;
        const mkt = marketRef.current;
        const iv = intervalRef.current;
        if (type === "init") {
          barsAbort.current?.abort();
        }
        const ac = new AbortController();
        if (type === "init") {
          barsAbort.current = ac;
        }
        try {
          const bars = await fetchKlines(mkt, sym.symbol, iv, 500, timestamp ?? undefined, ac.signal);
          if (reqKey !== keyRef.current) return;
          const hasMore = iv === "1s" || iv === "15s" ? bars.length > 0 : bars.length >= 500;
          callback(bars as any, { forward: hasMore, backward: false });
        } catch {
          if (reqKey !== keyRef.current) return;
          callback([], { forward: false, backward: false });
        }
      },
      subscribeBar: ({ callback }) => {
        unsubRef.current?.();
        const sym = symbolRef.current.symbol;
        unsubRef.current = subscribeKline(marketRef.current, sym, intervalRef.current, (bar) => {
          callback(bar as any);
          livePriceRef.current?.(sym, bar.close);
        });
      },
      unsubscribeBar: () => {
        unsubRef.current?.();
        unsubRef.current = null;
      },
    });

    const ro = new ResizeObserver(() => {
      chart.resize();
      fitPanes(chart, el);
    });
    ro.observe(el);
    window.setTimeout(() => fitPanes(chart, el), 50);

    const flushLocal = () => {
      if (loadedRef.current) saveOverlays(chart, displayKeyRef.current, drawingId.current);
    };
    const saveSoon = () => {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(flushLocal, 400);
    };
    chart.subscribeAction("onCrosshairChange", saveSoon);
    chart.subscribeAction("onVisibleRangeChange", saveSoon);
    const saveLoop = window.setInterval(flushLocal, 1500);
    if (import.meta.env.DEV) (window as any).__flush = flushLocal;
    window.addEventListener("beforeunload", flushLocal);

    return () => {
      window.removeEventListener("beforeunload", flushLocal);
      window.clearInterval(saveLoop);
      window.clearTimeout(saveTimer.current);
      ro.disconnect();
      barsAbort.current?.abort();
      unsubRef.current?.();
      flushLocal();
      dispose(el);
      chartRef.current = null;
      indicatorIds.current = {};
    };
  }, []);

  // symbol / interval switch + overlay restore
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    flush();
    loadedRef.current = false;
    const key = overlayKey(market, symbol.symbol);
    const intervalChanged = prevIntervalRef.current !== interval;
    prevIntervalRef.current = interval;
    const gen = ++restoreGen.current;
    const tf = INTERVALS.find((t) => t.key === interval) ?? INTERVALS[2];

    chart.setSymbol({ ticker: symbol.symbol, pricePrecision: symbol.pricePrecision });
    chart.setPeriod({ span: tf.span, type: tf.type as any });

    let tries = 0;
    let timer: number | undefined;
    const tick = () => {
      if (restoreGen.current !== gen) return;
      if (!chart.getDataList().length) {
        if (tries++ < 150) {
          timer = window.setTimeout(tick, 80);
        }
        return;
      }
      chart.removeOverlay();
      drawingId.current = null;
      displayKeyRef.current = key;
      const remap = (points: SavedOverlay["points"]) => {
        if (!intervalChanged) return points;
        const list = chart.getDataList();
        if (list.length < 2) return points;
        const range = chart.getVisibleRange();
        const dMin = list[Math.max(0, range.from)]?.timestamp;
        const dMax = list[Math.min(list.length - 1, range.to)]?.timestamp;
        const stamps = points.filter((p) => typeof p.timestamp === "number").map((p) => p.timestamp as number);
        if (!stamps.length || dMin == null || dMax == null) return points;
        const pMin = Math.min(...stamps);
        const pMax = Math.max(...stamps);
        const pSpan = pMax - pMin;
        const dSpan = dMax - dMin;
        return points.map((p) =>
          typeof p.timestamp === "number"
            ? { ...p, timestamp: pSpan > 0 && dSpan > 0 ? Math.round(dMin + ((p.timestamp - pMin) / pSpan) * dSpan) : dMax }
            : p,
        );
      };
      for (const o of store.get().overlays[key] ?? []) {
        chart.createOverlay({
          name: o.name,
          points: remap(o.points) as any,
          styles: o.styles as any,
          extendData: o.extendData,
          lock: false,
          ...overlayEvents,
        });
      }
      loadedRef.current = true;
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [market, symbol.symbol, symbol.pricePrecision, interval, flush]);

  // drawing tool: keep the tool highlighted until the drawing is finished
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (!activeTool) {
      if (drawingId.current) {
        chart.removeOverlay({ id: drawingId.current });
        drawingId.current = null;
      }
      return;
    }
    if (drawingId.current) {
      chart.removeOverlay({ id: drawingId.current });
      drawingId.current = null;
    }
    const fib = activeTool === "fibonacciLine";
    const id = chart.createOverlay({
      name: activeTool,
      lock: false,
      extendData: fib ? store.fib() : undefined,
      ...overlayEvents,
      onDrawEnd: (event) => {
        drawingId.current = null;
        consumedRef.current();
        // ayar paneli otomatik açılmaz; seçili çizim araç çubuğu görünür
        if (event?.overlay) placeSel(event.overlay);
      },
    });
    drawingId.current = typeof id === "string" ? id : null;
  }, [activeTool, toolSeq]);

  // Esc cancels an in-progress drawing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const chart = chartRef.current;
      if (!chart) return;
      if (drawingId.current) {
        chart.removeOverlay({ id: drawingId.current });
        drawingId.current = null;
      }
      consumedRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // indicators
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    for (const ind of indicators) {
      if (indicatorIds.current[ind.name]) continue;
      indicatorIds.current[ind.name] =
        chart.createIndicator(
          ind.paneId ? { name: ind.name, paneId: ind.paneId } : { name: ind.name },
          ind.paneId === "candle_pane",
        ) ?? null;
    }
    for (const name of Object.keys(indicatorIds.current)) {
      if (!indicators.some((i) => i.name === name)) {
        chart.removeIndicator({ id: indicatorIds.current[name] as string });
        delete indicatorIds.current[name];
      }
    }
    fitPanes(chart, holder.current as HTMLElement);
  }, [indicators]);

  // alarm price lines
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const lines = alarmLines ?? [];
    const incomingIds = new Set(lines.map((a) => a.id));

    // remove stale lines
    for (const id of Object.keys(alarmOverlayIds.current)) {
      if (!incomingIds.has(id)) {
        chart.removeOverlay({ id: alarmOverlayIds.current[id] });
        delete alarmOverlayIds.current[id];
      }
    }

    // add / update lines
    for (const alarm of lines) {
      const existingOvId = alarmOverlayIds.current[alarm.id];
      if (existingOvId) {
        // update style (e.g. triggered → grey)
        chart.overrideOverlay({
          id: existingOvId,
          styles: {
            line: {
              color: alarm.triggered ? "#555" : alarm.condition === "above" ? "#26a69a" : "#ef5350",
              style: alarm.triggered ? "solid" : "dashed",
              size: 1,
            },
          },
        });
      } else {
        const ovId = chart.createOverlay({
          name: "horizontalStraightLine",
          points: [{ value: alarm.price }],
          lock: true,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          styles: {
            line: {
              color: alarm.triggered ? "#555" : alarm.condition === "above" ? "#26a69a" : "#ef5350",
              style: alarm.triggered ? "solid" : "dashed",
              size: 1,
            },
          },
        });
        if (typeof ovId === "string") {
          alarmOverlayIds.current[alarm.id] = ovId;
        }
      }
    }
  }, [alarmLines]);

  return (
    <>
      <div className="chart-holder" ref={holder} />
      {sel && (
        <OverlayToolbar
          x={sel.x}
          y={sel.y}
          fib={sel.fib}
          locked={sel.locked}
          onColor={applySelColor}
          onSettings={() => editFibRef.current?.(sel.id)}
          onToggleLock={toggleSelLock}
          onDelete={deleteSel}
          onClose={() => setSel(null)}
        />
      )}
    </>
  );
});

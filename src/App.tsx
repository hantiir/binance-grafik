import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, Calculator, Camera, ChevronDown, DownloadCloud, LayoutGrid, Plus, Star, X } from "lucide-react";
import {
  INTERVALS,
  fmtCountdown,
  fmtFunding,
  fmtPct,
  fmtPrice,
  fmtVol,
  loadFuturesInfo,
  loadSymbols,
  loadTickers,
  subscribeMarkPrice,
  subscribeMiniTickers,
  type FutInfo,
  type Market,
  type Sym,
  type Tick,
} from "./lib/binance";
import { chartKey, store, type FibSettings, type PriceAlert } from "./lib/storage";
import { ChartPanel, type ChartHandle, type AlarmLine } from "./components/ChartPanel";
import { DrawToolbar } from "./components/DrawToolbar";
import { IndicatorMenu } from "./components/IndicatorMenu";
import { SymbolSearch } from "./components/SymbolSearch";
import { Watchlist } from "./components/Watchlist";
import { NotesDrawer } from "./components/NotesDrawer";
import { AlertsModal } from "./components/AlertsModal";
import { FibSettingsModal } from "./components/FibSettingsModal";
import type { UpdateState } from "./globals";
import { PositionCalcModal } from "./components/PositionCalcModal";
import { sendWindowsNotification } from "./lib/notesApi";

const DEFAULT_INDICATORS: { name: string; paneId?: string }[] = [
  { name: "MA", paneId: "candle_pane" },
  { name: "VOL" },
];

const indicatorsFor = (key: string) => {
  const stored = store.get().indicators[key];
  return stored !== undefined ? stored : DEFAULT_INDICATORS;
};

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.24);
    });
    window.setTimeout(() => ctx.close().catch(() => {}), 800);
  } catch {
    /* ignore audio errors */
  }
}

type PaneSlot = { symbol: string; interval: string };

export default function App() {
  const initial = store.get();
  const initialSymbol = initial.market === "futures" ? initial.futSymbol : initial.symbol;
  const [market, setMarket] = useState<Market>(initial.market);
  const [symbols, setSymbols] = useState<Sym[]>([]);
  const [ticks, setTicks] = useState<Record<string, Tick>>({});
  const [layout, setLayout] = useState<1 | 2 | 4>(1);
  const [activePane, setActivePane] = useState(0);
  const [panes, setPanes] = useState<PaneSlot[]>(() =>
    Array.from({ length: 4 }, () => ({ symbol: initialSymbol, interval: initial.interval })),
  );
  const [favorites, setFavorites] = useState(
    initial.market === "futures" ? initial.favoritesFutures : initial.favorites,
  );
  const [tool, setTool] = useState<string | null>(null);
  const [toolSeq, setToolSeq] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [indicatorOpen, setIndicatorOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [fibOpen, setFibOpen] = useState(false);
  const [fib, setFib] = useState<FibSettings>(() => store.fib());
  const [update, setUpdate] = useState<UpdateState>({ status: "idle" });
  const [alerts, setAlerts] = useState<PriceAlert[]>(initial.alerts ?? []);
  const alertsRef = useRef(alerts);
  const marketRef = useRef(market);
  useEffect(() => {
    alertsRef.current = alerts;
    marketRef.current = market;
  }, [alerts, market]);
  const [toast, setToast] = useState<string | null>(null);
  const [indicators, setIndicators] = useState<{ name: string; paneId?: string }[]>(
    indicatorsFor(chartKey(initial.market, initialSymbol, initial.interval)),
  );
  const chartRefs = useRef<(ChartHandle | null)[]>([null, null, null, null]);
  const [error, setError] = useState<string | null>(null);
  const [futInfo, setFutInfo] = useState<FutInfo | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const activeSlot = panes[activePane] ?? panes[0];
  const symbolName = activeSlot.symbol;
  const interval = activeSlot.interval;

  const applyFib = useCallback((next: FibSettings) => {
    setFib(next);
    store.setFib(next);
    for (const r of chartRefs.current) r?.applyFibSettings(next);
  }, []);

  useEffect(() => {
    const api = window.desktop?.update;
    if (!api) return;
    api.get().then(setUpdate).catch(() => {});
    return api.onStatus(setUpdate);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const clock = useMemo(
    () =>
      new Date(now).toLocaleTimeString("tr-TR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "short",
      }),
    [now],
  );

  const bySymbol = useMemo(() => new Map(symbols.map((s) => [s.symbol, s])), [symbols]);
  const symbol = bySymbol.get(symbolName) ?? null;
  const tick = ticks[symbolName];

  useEffect(() => {
    let alive = true;
    loadSymbols(market)
      .then((list) => {
        if (!alive) return;
        setSymbols(list);
        const saved = market === "futures" ? store.get().futSymbol : store.get().symbol;
        const fallback =
          list.find((s) => s.symbol === saved)?.symbol ??
          list.find((s) => s.quote === "USDT")?.symbol ??
          list[0]?.symbol;
        if (!fallback) return;
        setPanes((prev) =>
          prev.map((p, idx) => {
            if (list.some((s) => s.symbol === p.symbol)) return p;
            if (idx === activePane) {
              store.set(market === "futures" ? { futSymbol: fallback } : { symbol: fallback });
              setIndicators(indicatorsFor(chartKey(market, fallback, p.interval)));
            }
            return { ...p, symbol: fallback };
          }),
        );
      })
      .catch((e) => {
        if (!alive) return;
        setError(
          `${market === "futures" ? "Binance vadeli" : "Binance"} sembolleri alınamadı: ${e.message}`,
        );
      });
    return () => {
      alive = false;
    };
  }, [market, activePane]);

  const checkAlerts = useCallback((tickMap: Record<string, Tick>) => {
    const pending = alertsRef.current.filter((a) => !a.triggered && a.market === marketRef.current);
    if (!pending.length) return;
    const hitIds: string[] = [];
    const hitMsgs: string[] = [];
    for (const a of pending) {
      const last = tickMap[a.symbol]?.last;
      if (last === undefined) continue;
      const hit = a.condition === "above" ? last >= a.target : last <= a.target;
      if (hit) {
        hitIds.push(a.id);
        hitMsgs.push(`${a.symbol} ${a.condition === "above" ? "≥" : "≤"} ${a.target}${a.note ? ` (${a.note})` : ""}`);
      }
    }
    if (!hitIds.length) return;
    playBeep();
    const summary = hitMsgs.join(" · ");
    setToast(`Alarm: ${summary}`);
    sendWindowsNotification("Binance Grafik Alarmı", summary);
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification("Binance Grafik Alarmı", { body: hitMsgs.join("\n") });
    }
    setAlerts((prev) => {
      const next = prev.map((a) => (hitIds.includes(a.id) ? { ...a, triggered: true } : a));
      store.set({ alerts: next });
      return next;
    });
  }, []);

  useEffect(() => {
    let alive = true;
    let lastWsAt = 0;
    let loading = false;
    const fetchAll = () => {
      if (!alive || loading) return;
      loading = true;
      loadTickers(market)
        .then((t) => {
          if (!alive) return;
          setTicks((prev) => ({ ...t, ...prev }));
          checkAlerts(t);
        })
        .catch(() => {})
        .finally(() => {
          loading = false;
        });
    };
    fetchAll();
    const unsub = subscribeMiniTickers(market, (patch) => {
      if (!alive) return;
      lastWsAt = Date.now();
      setTicks((prev) => ({ ...prev, ...patch }));
      checkAlerts(patch);
    });
    const fallbackId = window.setInterval(() => {
      if (Date.now() - lastWsAt >= 3000) fetchAll();
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(fallbackId);
      unsub();
    };
  }, [market, checkAlerts]);

  const activeFutSymbol = market === "futures" ? symbol?.symbol : undefined;
  useEffect(() => {
    if (!activeFutSymbol) return;
    let alive = true;
    let lastWsAt = 0;
    let lastOiAt = 0;
    let loading = false;
    const load = () => {
      if (!alive || loading) return;
      loading = true;
      loadFuturesInfo(activeFutSymbol)
        .then((v) => {
          if (alive && v) {
            lastOiAt = Date.now();
            setFutInfo(v);
          }
        })
        .catch(() => {})
        .finally(() => {
          loading = false;
        });
    };
    load();
    const id = window.setInterval(() => {
      const nowMs = Date.now();
      const wsActive = nowMs - lastWsAt < 2500;
      if (!wsActive || nowMs - lastOiAt >= 15000) load();
    }, 2000);
    const unsub = subscribeMarkPrice(activeFutSymbol, (m) => {
      if (!alive) return;
      lastWsAt = Date.now();
      setFutInfo((prev) => ({
        mark: m.mark,
        fundingRate: m.fundingRate,
        nextFunding: m.nextFunding,
        openInterest: prev?.openInterest ?? 0,
      }));
    });
    return () => {
      alive = false;
      window.clearInterval(id);
      unsub();
    };
  }, [activeFutSymbol]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const switchMarket = (next: Market) => {
    if (next === market) return;
    const saved = store.get();
    const nextSym = next === "futures" ? saved.futSymbol : saved.symbol;
    setMarket(next);
    setSymbols([]);
    setTicks({});
    setError(null);
    setFutInfo(null);
    setPanes((prev) => prev.map((p, idx) => (idx === activePane ? { ...p, symbol: nextSym } : p)));
    setFavorites(next === "futures" ? saved.favoritesFutures : saved.favorites);
    setIndicators(indicatorsFor(chartKey(next, nextSym, interval)));
    store.set({ market: next });
  };

  const switchInterval = useCallback(
    (next: string) => {
      setPanes((prev) => prev.map((p, idx) => (idx === activePane ? { ...p, interval: next } : p)));
      store.set({ interval: next });
      setIndicators(indicatorsFor(chartKey(market, symbolName, next)));
    },
    [activePane, market, symbolName],
  );

  // Keyboard shortcuts: 1-9 intervals, / symbol search, N notes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setNotesOpen((v) => !v);
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= INTERVALS.length) {
        switchInterval(INTERVALS[num - 1].key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [switchInterval]);

  const selectPane = (idx: number) => {
    if (idx === activePane) return;
    const slot = panes[idx];
    setActivePane(idx);
    setIndicators(indicatorsFor(chartKey(market, slot.symbol, slot.interval)));
  };

  const changeLayout = (next: 1 | 2 | 4) => {
    setLayout(next);
    if (activePane >= next) setActivePane(0);
  };

  const toggleFavorite = useCallback((s: string) => {
    setFavorites(store.toggleFavorite(s));
  }, [setFavorites]);

  const pick = useCallback(
    (s: Sym) => {
      setPanes((prev) => prev.map((p, idx) => (idx === activePane ? { ...p, symbol: s.symbol } : p)));
      setSearchOpen(false);
      store.set(market === "futures" ? { futSymbol: s.symbol } : { symbol: s.symbol });
      setIndicators(indicatorsFor(chartKey(market, s.symbol, interval)));
    },
    [activePane, market, interval],
  );

  const handleLivePrice = useCallback(
    (sym: string, price: number) => {
      checkAlerts({ [sym]: { last: price, changePct: 0, quoteVol: 0 } });
      setTicks((prev) => {
        const cur = prev[sym];
        if (cur?.last === price) return prev;
        return {
          ...prev,
          [sym]: cur ? { ...cur, last: price } : { last: price, changePct: 0, quoteVol: 0 },
        };
      });
    },
    [checkAlerts],
  );

  const addIndicator = (ind: { name: string; paneId?: string }) => {
    setIndicators((prev) => {
      if (prev.some((p) => p.name === ind.name && p.paneId === ind.paneId)) return prev;
      const next = [...prev, ind];
      store.saveIndicators(chartKey(market, symbolName, interval), next);
      return next;
    });
  };

  const removeIndicator = (name: string) => {
    chartRefs.current[activePane]?.removeIndicator(name);
    setIndicators((prev) => {
      const next = prev.filter((p) => p.name !== name);
      store.saveIndicators(chartKey(market, symbolName, interval), next);
      return next;
    });
  };

  const addAlert = (item: Omit<PriceAlert, "id" | "createdAt">) => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    const nextItem: PriceAlert = {
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
    };
    setAlerts((prev) => {
      const next = [nextItem, ...prev];
      store.set({ alerts: next });
      return next;
    });
  };

  const removeAlert = (id: string) => {
    setAlerts((prev) => {
      const next = prev.filter((a) => a.id !== id);
      store.set({ alerts: next });
      return next;
    });
  };

  const activeAlertCount = alerts.filter((a) => !a.triggered).length;
  const priceColor = (tick?.changePct ?? 0) >= 0 ? "up" : "down";
  const marketLabel = market === "futures" ? "Binance · Perpetual" : "Binance · Spot";
  const fundingCountdown = futInfo ? fmtCountdown(futInfo.nextFunding - now) : "";
  const visiblePanes = panes.slice(0, layout);

  return (
    <div className="app">
      <header className="topbar">
        <button className="sym-btn" onClick={() => setSearchOpen(true)} title="Sembol ara (/)">
          <span className="sym-logo">{symbol?.base.slice(0, 3) ?? "—"}</span>
          <span className="sym-title">
            <b>{symbol ? `${symbol.base}/${symbol.quote}` : symbolName}</b>
            <span className="muted">{marketLabel}</span>
          </span>
          <ChevronDown size={14} />
        </button>

        <div className="market-switch" title="Piyasa">
          <button className={market === "spot" ? "on" : ""} onClick={() => switchMarket("spot")}>
            Spot
          </button>
          <button className={market === "futures" ? "on" : ""} onClick={() => switchMarket("futures")}>
            Vadeli
          </button>
        </div>

        <div className="quote">
          <span className={"quote-price " + priceColor}>{tick ? fmtPrice(tick.last, symbol?.pricePrecision ?? 2) : "—"}</span>
          <span className={"quote-chg " + priceColor}>{tick ? fmtPct(tick.changePct) : ""}</span>
          <span className="muted quote-vol">24s hacim: {tick ? fmtVol(tick.quoteVol) : "—"}</span>
          {market === "futures" && futInfo && (
            <span className="fut-meta">
              <span className="fut-item" title="Mark fiyatı">
                Mark <b>{fmtPrice(futInfo.mark, symbol?.pricePrecision ?? 2)}</b>
              </span>
              <span
                className={"fut-item " + (futInfo.fundingRate >= 0 ? "up" : "down")}
                title="Bir sonraki fonlama oranı ve kalan süre"
              >
                Fonlama <b>{fmtFunding(futInfo.fundingRate)}</b>
                <span className="muted"> ({fundingCountdown})</span>
              </span>
              <span className="fut-item" title="Açık pozisyon (kontrat)">
                Açık poz <b>{fmtVol(futInfo.openInterest)}</b>
              </span>
            </span>
          )}
        </div>

        <div className="intervals">
          {INTERVALS.map((iv, idx) => (
            <button
              key={iv.key}
              className={"interval" + (interval === iv.key ? " active" : "")}
              title={`Kısayol: ${idx + 1}`}
              onClick={() => switchInterval(iv.key)}
            >
              {iv.label}
            </button>
          ))}
        </div>

        <div className="top-actions">
          <button className="btn" onClick={() => setIndicatorOpen(true)}>
            <Plus size={15} /> İndikatör
          </button>
          <div className="layout-switch" title="Çoklu grafik düzeni">
            <LayoutGrid size={13} className="muted" />
            {([1, 2, 4] as const).map((n) => (
              <button key={n} className={layout === n ? "on" : ""} onClick={() => changeLayout(n)}>
                {n}
              </button>
            ))}
          </div>
          <button className="icon-btn badge-btn" title="Fiyat alarmları" onClick={() => setAlertsOpen(true)}>
            <Bell size={16} />
            {activeAlertCount > 0 && <span className="mini-badge">{activeAlertCount}</span>}
          </button>
          <button
            className={"icon-btn" + (update.status === "ready" || update.status === "available" ? " on" : "")}
            title={
              update.status === "ready"
                ? `Sürüm ${update.version} hazır — yeniden başlat`
                : update.status === "downloading"
                  ? `Güncelleme indiriliyor %${update.percent ?? 0}`
                  : "Güncellemeyi denetle"
            }
            onClick={() => {
              if (update.status === "ready") window.desktop?.update.install();
              else window.desktop?.update.check();
            }}
          >
            <DownloadCloud size={16} />
          </button>
          <button className="icon-btn" title="Pozisyon & R:R hesaplayıcı" onClick={() => setCalcOpen(true)}>
            <Calculator size={16} />
          </button>
          <button
            className={"icon-btn" + (favorites.includes(symbolName) ? " on" : "")}
            title="Favorilere ekle"
            onClick={() => toggleFavorite(symbolName)}
          >
            <Star size={16} />
          </button>
          <button
            className="icon-btn"
            title="Grafik görüntüsü indir"
            onClick={() => chartRefs.current[activePane]?.screenshot()}
          >
            <Camera size={16} />
          </button>
        </div>
      </header>

      {indicators.length > 0 && (
        <div className="ind-chips">
          {indicators.map((i) => (
            <span key={i.name} className="chip">
              {i.name}
              <button onClick={() => removeIndicator(i.name)} title="Kaldır">
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {toast && (
        <div className="alert-toast">
          <Bell size={14} />
          <span>{toast}</span>
          <button className="icon-btn" onClick={() => setToast(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      <div className="workspace">
        <DrawToolbar
          active={tool}
          onPick={(id) => {
            setTool(id || null);
            setToolSeq((n) => n + 1);
          }}
          onClear={() => chartRefs.current[activePane]?.clearOverlays()}
          onFibSettings={() => setFibOpen(true)}
        />
        <main className={`chart-area grid-${layout}`}>
          {error && <div className="banner">{error}</div>}
          {update.status === "error" && (
            <div className="banner update">
              Güncelleme denetlenemedi.
              <button className="link-btn" onClick={() => window.desktop?.update.check()}>
                Tekrar dene
              </button>
            </div>
          )}
          {(update.status === "available" || update.status === "downloading" || update.status === "ready") && (
            <div className="banner update">
              <DownloadCloud size={14} />
              {update.status === "ready" ? (
                <>
                  Sürüm {update.version} hazır.
                  <button className="link-btn" onClick={() => window.desktop?.update.install()}>
                    Yeniden başlat ve kur
                  </button>
                </>
              ) : update.status === "downloading" ? (
                <span>Güncelleme indiriliyor… %{update.percent ?? 0}</span>
              ) : (
                <span>Yeni sürüm {update.version} bulundu, indiriliyor…</span>
              )}
            </div>
          )}
          {symbols.length > 0 ? (
            visiblePanes.map((slot, idx) => {
              const slotSym = bySymbol.get(slot.symbol) ?? symbols[0];
              const isActive = idx === activePane;
              const slotIndicators = isActive
                ? indicators
                : indicatorsFor(chartKey(market, slotSym.symbol, slot.interval));
              const slotAlarmLines: AlarmLine[] = alerts
                .filter((a) => a.market === market && a.symbol === slotSym.symbol)
                .map((a) => ({
                  id: a.id,
                  price: a.target,
                  condition: a.condition,
                  triggered: a.triggered ?? false,
                }));
              return (
                <div
                  key={idx}
                  className={"chart-cell" + (layout > 1 && isActive ? " active" : "")}
                  onMouseDown={() => selectPane(idx)}
                >
                  {layout > 1 && (
                    <div className="cell-label">
                      <b>{slotSym.base}/{slotSym.quote}</b> · {slot.interval}
                    </div>
                  )}
                  <ChartPanel
                    ref={(el) => {
                      chartRefs.current[idx] = el;
                    }}
                    market={market}
                    symbol={slotSym}
                    interval={slot.interval}
                    activeTool={isActive ? tool : null}
                    toolSeq={isActive ? toolSeq : 0}
                    onToolConsumed={() => setTool(null)}
                    onLivePrice={handleLivePrice}
                    onEditFib={() => setFibOpen(true)}
                    onFibChanged={setFib}
                    indicators={slotIndicators}
                    alarmLines={slotAlarmLines}
                  />
                </div>
              );
            })
          ) : (
            <div className="loading">Semboller yükleniyor…</div>
          )}
        </main>
        <Watchlist
          symbols={symbols}
          ticks={ticks}
          favorites={favorites}
          active={symbolName}
          onPick={pick}
          onToggleFavorite={toggleFavorite}
          onOpenSearch={() => setSearchOpen(true)}
        />
      </div>

      <footer className="statusbar">
        <span className="dot" />
        <span>Binance {market === "futures" ? "Vadeli (Perpetual)" : "Spot"} · canlı + REST yedekli</span>
        <span className="muted">|</span>
        <span>{symbol ? `${symbol.base}/${symbol.quote}` : "—"}</span>
        <span className="muted">·</span>
        <span>{interval}</span>
        {tool && <span className="draw-hint">Grafikte tıklayarak çiz · Esc ile iptal</span>}
        <span className="spacer" />
        <span className="muted">Kısayollar: 1-9 aralık · / ara · N notlar</span>
        <span className="clock">{clock}</span>
      </footer>

      <NotesDrawer
        open={notesOpen}
        onToggle={() => setNotesOpen((v) => !v)}
        symbol={symbolName}
        market={market}
        interval={interval}
        onCaptureChart={() => chartRefs.current[activePane]?.getScreenshotDataUrl() ?? null}
      />

      {searchOpen && (
        <SymbolSearch
          market={market}
          symbols={symbols}
          ticks={ticks}
          onPick={pick}
          onClose={() => setSearchOpen(false)}
        />
      )}
      {indicatorOpen && (
        <IndicatorMenu onAdd={addIndicator} onClose={() => setIndicatorOpen(false)} />
      )}
      {alertsOpen && (
        <AlertsModal
          market={market}
          symbol={symbolName}
          currentPrice={tick?.last}
          precision={symbol?.pricePrecision ?? 2}
          alerts={alerts}
          onAdd={addAlert}
          onRemove={removeAlert}
          onTestNotify={() => {
            playBeep();
            sendWindowsNotification("Binance Grafik Test", `${symbolName} Windows bildirimi aktif!`);
          }}
          onClose={() => setAlertsOpen(false)}
        />
      )}
      {fibOpen && (
        <FibSettingsModal
          settings={fib}
          symbol={symbolName}
          onChange={applyFib}
          onClose={() => setFibOpen(false)}
        />
      )}
      {calcOpen && (
        <PositionCalcModal
          symbol={symbolName}
          base={symbol?.base ?? symbolName}
          currentPrice={tick?.last}
          precision={symbol?.pricePrecision ?? 2}
          onClose={() => setCalcOpen(false)}
        />
      )}
    </div>
  );
}

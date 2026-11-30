import { useState } from "react";
import { Plus, Star, Trash2 } from "lucide-react";
import { fmtPct, fmtPrice, fmtVol, type Sym, type Tick } from "../lib/binance";

type Props = {
  symbols: Sym[];
  ticks: Record<string, Tick>;
  favorites: string[];
  active: string;
  onPick: (s: Sym) => void;
  onToggleFavorite: (symbol: string) => void;
  onOpenSearch: () => void;
};

type Tab = "list" | "movers";

export function Watchlist({ symbols, ticks, favorites, active, onPick, onToggleFavorite, onOpenSearch }: Props) {
  const [tab, setTab] = useState<Tab>("list");
  const bySymbol = new Map(symbols.map((s) => [s.symbol, s]));

  const favRows = favorites.map((f) => bySymbol.get(f)).filter((s): s is Sym => !!s);
  const movers = symbols
    .filter((s) => s.quote === "USDT")
    .map((s) => ({ s, t: ticks[s.symbol] }))
    .filter((x) => x.t && x.t.quoteVol > 3_000_000)
    .sort((a, b) => Math.abs(b.t!.changePct) - Math.abs(a.t!.changePct))
    .slice(0, 25);

  const rows: { s: Sym; score?: number }[] =
    tab === "list" ? favRows.map((s) => ({ s })) : movers.map((m) => ({ s: m.s }));

  return (
    <aside className="watchlist">
      <div className="wl-head">
        <div className="wl-tabs">
          <button className={"wl-tab" + (tab === "list" ? " active" : "")} onClick={() => setTab("list")}>
            İzleme listesi
          </button>
          <button className={"wl-tab" + (tab === "movers" ? " active" : "")} onClick={() => setTab("movers")}>
            Hareketliler
          </button>
        </div>
        <button className="icon-btn" title="Sembol ekle" onClick={onOpenSearch}>
          <Plus size={16} />
        </button>
      </div>

      {tab === "list" ? (
        <>
          <div className="wl-cols">
            <span>Sembol</span>
            <span>Son</span>
            <span>Değ</span>
          </div>
          <div className="wl-body">
            {rows.map(({ s }) => {
              const t = ticks[s.symbol];
              return (
                <div
                  key={s.symbol}
                  className={"wl-row" + (active === s.symbol ? " active" : "")}
                  onClick={() => onPick(s)}
                >
                  <span className="wl-sym">
                    <b>{s.base}</b>
                    <span className="muted">/{s.quote}</span>
                  </span>
                  <span className="wl-price">{t ? fmtPrice(t.last, s.pricePrecision) : "—"}</span>
                  <span className={"wl-chg " + ((t?.changePct ?? 0) >= 0 ? "up" : "down")}>
                    {t ? fmtPct(t.changePct) : "—"}
                  </span>
                  <button
                    className={"wl-star" + (favorites.includes(s.symbol) ? " on" : "")}
                    title={favorites.includes(s.symbol) ? "Listeden çıkar" : "Listeye ekle"}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(s.symbol);
                    }}
                  >
                    {favorites.includes(s.symbol) ? <Trash2 size={12} /> : <Star size={12} />}
                  </button>
                </div>
              );
            })}
            {rows.length === 0 && <div className="empty">Liste boş — sembol ekle.</div>}
          </div>
          <button className="wl-add" onClick={onOpenSearch}>
            <Plus size={14} /> Sembol ekle
          </button>
        </>
      ) : (
        <div className="wl-body">
          {rows.map(({ s }) => {
            const t = ticks[s.symbol];
            return (
              <div
                key={s.symbol}
                className={"wl-row" + (active === s.symbol ? " active" : "")}
                onClick={() => onPick(s)}
              >
                <span className="wl-sym">
                  <b>{s.base}</b>
                  <span className="muted">/{s.quote}</span>
                </span>
                <span className="wl-price">{t ? fmtPrice(t.last, s.pricePrecision) : "—"}</span>
                <span className={"wl-chg " + ((t?.changePct ?? 0) >= 0 ? "up" : "down")}>
                  {t ? fmtPct(t.changePct) : "—"}
                </span>
                <span className="wl-vol">{t ? fmtVol(t.quoteVol) : ""}</span>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

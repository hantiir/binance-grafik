import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { fmtPct, fmtPrice, type Market, type Sym, type Tick } from "../lib/binance";

type Props = {
  market: Market;
  symbols: Sym[];
  ticks: Record<string, Tick>;
  onPick: (s: Sym) => void;
  onClose: () => void;
};

export function SymbolSearch({ market, symbols, ticks, onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const [quote, setQuote] = useState("USDT");
  const quotes = market === "futures" ? ["USDT", "USDC"] : ["USDT", "TRY", "FDUSD", "USDC", "BTC"];

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    return symbols
      .filter((s) => s.quote === quote)
      .filter((s) => !needle || s.base.includes(needle) || s.symbol.includes(needle))
      .sort((a, b) => (ticks[b.symbol]?.quoteVol ?? 0) - (ticks[a.symbol]?.quoteVol ?? 0))
      .slice(0, 60);
  }, [symbols, q, quote, ticks]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <Search size={15} />
          <input
            autoFocus
            placeholder="Sembol ara (örn. BTC)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="icon-btn" onClick={onClose} title="Kapat">
            <X size={16} />
          </button>
        </div>
        <div className="quote-tabs">
          {quotes.map((qq) => (
            <button
              key={qq}
              className={"quote-tab" + (quote === qq ? " active" : "")}
              onClick={() => setQuote(qq)}
            >
              {qq}
            </button>
          ))}
        </div>
        <div className="modal-list">
          {rows.map((s) => {
            const t = ticks[s.symbol];
            return (
              <button key={s.symbol} className="sym-row" onClick={() => onPick(s)}>
                <span className="sym-name">
                  <b>{s.base}</b>
                  <span className="muted">/{s.quote}</span>
                </span>
                <span className="sym-price">{t ? fmtPrice(t.last, s.pricePrecision) : "—"}</span>
                <span className={"sym-chg " + ((t?.changePct ?? 0) >= 0 ? "up" : "down")}>
                  {t ? fmtPct(t.changePct) : "—"}
                </span>
              </button>
            );
          })}
          {rows.length === 0 && <div className="empty">Sonuç yok</div>}
        </div>
      </div>
    </div>
  );
}

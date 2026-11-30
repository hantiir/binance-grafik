import { useState } from "react";
import { Bell, Plus, Trash2, X } from "lucide-react";
import { fmtPrice, type Market } from "../lib/binance";
import type { PriceAlert } from "../lib/storage";

type Props = {
  market: Market;
  symbol: string;
  currentPrice?: number;
  precision: number;
  alerts: PriceAlert[];
  onAdd: (alert: Omit<PriceAlert, "id" | "createdAt">) => void;
  onRemove: (id: string) => void;
  onTestNotify: () => void;
  onClose: () => void;
};

export function AlertsModal({
  market,
  symbol,
  currentPrice,
  precision,
  alerts,
  onAdd,
  onRemove,
  onTestNotify,
  onClose,
}: Props) {
  const [target, setTarget] = useState(currentPrice ? String(currentPrice) : "");
  const [note, setNote] = useState("");
  const parsed = Number(target.replace(",", "."));
  const condition: "above" | "below" =
    currentPrice !== undefined && Number.isFinite(parsed) && parsed < currentPrice ? "below" : "above";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    onAdd({
      market,
      symbol,
      target: parsed,
      condition,
      note: note.trim() || undefined,
    });
    setNote("");
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <Bell size={15} />
          <span className="modal-title">Fiyat Alarmları · {symbol}</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form className="alert-form" onSubmit={submit}>
          <div className="alert-live">
            <span className="muted">Anlık fiyat:</span>
            <b>{currentPrice !== undefined ? fmtPrice(currentPrice, precision) : "—"}</b>
            {currentPrice !== undefined && (
              <button type="button" className="link-btn" onClick={() => setTarget(String(currentPrice))}>
                Hedefe al
              </button>
            )}
            <button type="button" className="link-btn" style={{ marginLeft: "auto" }} onClick={onTestNotify}>
              Bildirim test et
            </button>
          </div>
          <div className="alert-row">
            <input
              autoFocus
              type="number"
              step="any"
              placeholder="Hedef fiyat"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
            <span className={"tag " + (condition === "above" ? "up" : "down")}>
              {condition === "above" ? "Üstüne çıkınca" : "Altına inince"}
            </span>
          </div>
          <div className="alert-row">
            <input
              placeholder="Alarm notu (isteğe bağlı)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button type="submit" className="btn">
              <Plus size={14} /> Ekle
            </button>
          </div>
        </form>

        <div className="modal-list">
          {alerts.map((a) => (
            <div key={a.id} className={"alert-item" + (a.triggered ? " triggered" : "")}>
              <div className="alert-info">
                <b>
                  {a.symbol} <span className="muted">({a.market === "futures" ? "Vadeli" : "Spot"})</span>
                </b>
                <span>
                  {a.condition === "above" ? "≥" : "≤"} {fmtPrice(a.target, precision)}
                  {a.note ? ` · ${a.note}` : ""}
                </span>
              </div>
              {a.triggered && <span className="tag">Tetiklendi</span>}
              <button className="icon-btn" title="Sil" onClick={() => onRemove(a.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {alerts.length === 0 && <div className="empty">Henüz alarm yok.</div>}
        </div>
      </div>
    </div>
  );
}

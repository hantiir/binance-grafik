import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";

const INDICATORS: { name: string; label: string; overlay?: boolean }[] = [
  { name: "MA", label: "Hareketli ortalama (MA)", overlay: true },
  { name: "EMA", label: "Üssel hareketli ortalama (EMA)", overlay: true },
  { name: "SMA", label: "SMA", overlay: true },
  { name: "BOLL", label: "Bollinger bantları", overlay: true },
  { name: "SAR", label: "Parabolik SAR", overlay: true },
  { name: "BBI", label: "BBI", overlay: true },
  { name: "VOL", label: "Hacim" },
  { name: "MACD", label: "MACD" },
  { name: "RSI", label: "RSI" },
  { name: "KDJ", label: "KDJ" },
  { name: "WR", label: "Williams %R" },
  { name: "CCI", label: "CCI" },
  { name: "DMI", label: "DMI" },
  { name: "OBV", label: "OBV" },
  { name: "TRIX", label: "TRIX" },
  { name: "PSY", label: "PSY" },
  { name: "ROC", label: "ROC" },
  { name: "MTM", label: "Momentum" },
  { name: "AO", label: "Awesome oscillator" },
  { name: "DMA", label: "DMA" },
  { name: "CR", label: "CR" },
  { name: "BRAR", label: "BRAR" },
  { name: "EMV", label: "EMV" },
  { name: "VR", label: "VR" },
  { name: "PVT", label: "PVT" },
  { name: "AVP", label: "AVP" },
  { name: "BIAS", label: "BIAS" },
];

type Props = {
  onAdd: (ind: { name: string; paneId?: string }) => void;
  onClose: () => void;
};

export function IndicatorMenu({ onAdd, onClose }: Props) {
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return INDICATORS.filter((i) => !n || i.label.toLowerCase().includes(n) || i.name.toLowerCase().includes(n));
  }, [q]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <Search size={15} />
          <input autoFocus placeholder="İndikatör ara" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-list">
          {rows.map((i) => (
            <button
              key={i.name}
              className="ind-row"
              onClick={() => {
                onAdd({ name: i.name, paneId: i.overlay ? "candle_pane" : undefined });
                onClose();
              }}
            >
              <span>{i.label}</span>
              <span className="tag">{i.overlay ? "fiyat üstü" : "panel"}</span>
            </button>
          ))}
        </div>
        <div className="modal-foot muted">Eklediğin indikatörler sembol/aralık bazında saklanır.</div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { Plus, RotateCcw, Trash2, X } from "lucide-react";
import { DEFAULT_FIB, sanitizeFib, type FibSettings } from "../lib/storage";

type Props = {
  settings: FibSettings;
  symbol: string;
  onChange: (next: FibSettings) => void;
  onClose: () => void;
};

export function FibSettingsModal({ settings, symbol, onChange, onClose }: Props) {
  const [draft, setDraft] = useState<FibSettings>(sanitizeFib(settings));

  const apply = (next: FibSettings) => {
    const clean = sanitizeFib(next);
    setDraft(clean);
    onChange(clean);
  };

  const patch = (p: Partial<FibSettings>) => apply({ ...draft, ...p });

  const setLevel = (index: number, p: Partial<FibSettings["levels"][number]>) => {
    apply({ ...draft, levels: draft.levels.map((l, i) => (i === index ? { ...l, ...p } : l)) });
  };

  const removeLevel = (index: number) => {
    apply({ ...draft, levels: draft.levels.filter((_, i) => i !== index) });
  };

  const addLevel = () => {
    const last = draft.levels[draft.levels.length - 1]?.ratio ?? 1;
    const prev = draft.levels[draft.levels.length - 2]?.ratio ?? 0;
    apply({
      ...draft,
      levels: [...draft.levels, { ratio: Math.min(100, (last + prev) / 2 || last + 0.1), color: "#8b9bb8", visible: true }],
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal fib-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span className="modal-title">Fib düzeltmesi · {symbol}</span>
          <button className="icon-btn" onClick={onClose} title="Kapat">
            <X size={16} />
          </button>
        </div>

        <div className="fib-body">
          <div className="fib-section">
            <label className="fib-switch" title="Seviyeler logaritmik fiyat uzayında hesaplanır">
              <input type="checkbox" checked={draft.log} onChange={(e) => patch({ log: e.target.checked })} />
              <span>Logaritmik</span>
            </label>
            <label className="fib-switch">
              <input type="checkbox" checked={draft.labels} onChange={(e) => patch({ labels: e.target.checked })} />
              <span>Fiyat etiketleri</span>
            </label>
            <label className="fib-switch">
              <input type="checkbox" checked={draft.fill} onChange={(e) => patch({ fill: e.target.checked })} />
              <span>Bant dolgusu</span>
            </label>
            <label className="fib-switch">
              <input type="checkbox" checked={draft.trendLine} onChange={(e) => patch({ trendLine: e.target.checked })} />
              <span>Trend çizgisi</span>
            </label>
          </div>

          <div className="fib-section">
            <span className="muted">Uzat</span>
            <select
              value={draft.extend}
              onChange={(e) => patch({ extend: e.target.value as FibSettings["extend"] })}
            >
              <option value="none">Yok</option>
              <option value="left">Sola</option>
              <option value="right">Sağa</option>
              <option value="both">Her iki yöne</option>
            </select>
            <button className="link-btn" onClick={() => apply(DEFAULT_FIB)} title="Varsayılan seviyelere dön">
              <RotateCcw size={13} /> Sıfırla
            </button>
          </div>

          <div className="fib-levels">
            {draft.levels.map((level, index) => (
              <div className="fib-level" key={index}>
                <input
                  type="checkbox"
                  checked={level.visible}
                  onChange={(e) => setLevel(index, { visible: e.target.checked })}
                  title="Seviyeyi göster"
                />
                <input
                  className="fib-ratio"
                  type="number"
                  step="any"
                  min="0"
                  max="100"
                  value={level.ratio}
                  onChange={(e) => setLevel(index, { ratio: Number(e.target.value) })}
                />
                <span className="fib-pct muted">{Number((level.ratio * 100).toFixed(3))}%</span>
                <input
                  className="fib-color"
                  type="color"
                  value={level.color}
                  onChange={(e) => setLevel(index, { color: e.target.value })}
                />
                <button className="icon-btn" onClick={() => removeLevel(index)} title="Seviyeyi sil">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <button className="btn ghost fib-add" onClick={addLevel}>
              <Plus size={14} /> Seviye ekle
            </button>
          </div>
        </div>

        <div className="modal-foot">
          <span className="muted">Değişiklikler anında uygulanır</span>
          <button className="btn" onClick={onClose}>
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
}

import { Lock, Settings2, Trash2, Unlock, X } from "lucide-react";

const PALETTE = ["#e0b341", "#dfe6f2", "#16c784", "#ea3943", "#4f8cff", "#a97bff"];

type Props = {
  x: number;
  y: number;
  fib: boolean;
  locked: boolean;
  onColor: (color: string) => void;
  onSettings: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
  onClose: () => void;
};

export function OverlayToolbar({ x, y, fib, locked, onColor, onSettings, onToggleLock, onDelete, onClose }: Props) {
  return (
    <div className="ov-toolbar" style={{ left: x, top: y }} onMouseDown={(e) => e.stopPropagation()}>
      {PALETTE.map((c) => (
        <button
          key={c}
          className="ov-swatch"
          style={{ background: c }}
          title={c}
          onClick={() => onColor(c)}
        />
      ))}
      <div className="ov-sep" />
      {fib && (
        <button className="ov-btn" title="Fibonacci ayarları" onClick={onSettings}>
          <Settings2 size={14} />
        </button>
      )}
      <button className="ov-btn" title={locked ? "Kilidi aç" : "Kilitle"} onClick={onToggleLock}>
        {locked ? <Lock size={14} /> : <Unlock size={14} />}
      </button>
      <button className="ov-btn danger" title="Sil" onClick={onDelete}>
        <Trash2 size={14} />
      </button>
      <button className="ov-btn" title="Kapat" onClick={onClose}>
        <X size={14} />
      </button>
    </div>
  );
}

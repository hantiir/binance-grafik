import { useState } from "react";
import { Calculator, X } from "lucide-react";
import { fmtPrice } from "../lib/binance";

type Props = {
  symbol: string;
  base: string;
  currentPrice?: number;
  precision: number;
  onClose: () => void;
};

export function PositionCalcModal({ symbol, base, currentPrice, precision, onClose }: Props) {
  const [balance, setBalance] = useState("1000");
  const [riskPct, setRiskPct] = useState("1");
  const [leverage, setLeverage] = useState("10");
  const [entry, setEntry] = useState(currentPrice ? String(currentPrice) : "");
  const [stop, setStop] = useState("");
  const [tp, setTp] = useState("");

  const bal = Number(balance);
  const riskP = Number(riskPct);
  const lev = Math.max(1, Number(leverage) || 1);
  const en = Number(entry);
  const sl = Number(stop);
  const target = Number(tp);

  const valid = bal > 0 && riskP > 0 && en > 0 && sl > 0 && en !== sl;
  const side = en > sl ? "LONG" : "SHORT";
  const riskUsd = valid ? (bal * riskP) / 100 : 0;
  const stopDist = valid ? Math.abs(en - sl) : 0;
  const qty = valid && stopDist > 0 ? riskUsd / stopDist : 0;
  const notional = qty * en;
  const margin = notional / lev;
  const rewardDist = valid && target > 0 ? (side === "LONG" ? target - en : en - target) : 0;
  const rr = stopDist > 0 && rewardDist > 0 ? rewardDist / stopDist : 0;
  const profitUsd = qty * rewardDist;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <Calculator size={15} />
          <span className="modal-title">Pozisyon & R:R Hesaplayıcı · {symbol}</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="calc-body">
          <div className="calc-grid">
            <label>
              <span>Kasa (USDT)</span>
              <input type="number" step="any" value={balance} onChange={(e) => setBalance(e.target.value)} />
            </label>
            <label>
              <span>Risk (%)</span>
              <input type="number" step="any" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} />
            </label>
            <label>
              <span>Kaldıraç (x)</span>
              <input type="number" min="1" max="125" value={leverage} onChange={(e) => setLeverage(e.target.value)} />
            </label>
            <label>
              <span>
                Giriş{" "}
                {currentPrice !== undefined && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setEntry(String(currentPrice))}
                  >
                    (Güncel: {fmtPrice(currentPrice, precision)})
                  </button>
                )}
              </span>
              <input type="number" step="any" value={entry} onChange={(e) => setEntry(e.target.value)} />
            </label>
            <label>
              <span>Stop-Loss</span>
              <input type="number" step="any" placeholder="Stop fiyatı" value={stop} onChange={(e) => setStop(e.target.value)} />
            </label>
            <label>
              <span>Take-Profit</span>
              <input type="number" step="any" placeholder="Hedef fiyatı" value={tp} onChange={(e) => setTp(e.target.value)} />
            </label>
          </div>

          {valid ? (
            <div className="calc-res">
              <div className="calc-stat">
                <span className="muted">Yön</span>
                <b className={side === "LONG" ? "up" : "down"}>{side}</b>
              </div>
              <div className="calc-stat">
                <span className="muted">R:R Oranı</span>
                <b>{rr > 0 ? `1 : ${rr.toFixed(2)}` : "—"}</b>
              </div>
              <div className="calc-stat">
                <span className="muted">Risk Tutarı</span>
                <b className="down">-${riskUsd.toFixed(2)}</b>
              </div>
              <div className="calc-stat">
                <span className="muted">Potansiyel Kâr</span>
                <b className="up">{profitUsd > 0 ? `+$${profitUsd.toFixed(2)}` : "—"}</b>
              </div>
              <div className="calc-stat">
                <span className="muted">Pozisyon ({base})</span>
                <b>{qty.toFixed(4)}</b>
              </div>
              <div className="calc-stat">
                <span className="muted">Büyüklük / Marjin</span>
                <b>
                  ${notional.toFixed(2)} <span className="muted">/ ${margin.toFixed(2)}</span>
                </b>
              </div>
            </div>
          ) : (
            <div className="empty">Hesaplama için giriş ve stop-loss fiyatlarını girin.</div>
          )}
        </div>
      </div>
    </div>
  );
}

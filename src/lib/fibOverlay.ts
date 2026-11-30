import { registerOverlay } from "klinecharts";
import { fmtPrice } from "./binance";
import { sanitizeFib, store, type FibSettings } from "./storage";

export type FibExtendData = FibSettings;

let registered = false;


/**
 * TradingView tarzı Fibonacci düzeltmesi.
 * - Seviyeler, renkler ve görünürlük ayarlanabilir
 * - Logaritmik (yatay yüzde) veya lineer hesaplama
 * - Sol/sağ uzatma, dolgu ve trend çizgisi seçenekleri
 */
export function registerFibOverlay() {
  if (registered) return;
  registered = true;

  registerOverlay<FibExtendData>({
    name: "fibonacciLine",
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay, bounding, yAxis, chart }) => {
      if (coordinates.length < 2) return [];
      const points = overlay.points;
      const v0 = points[0]?.value;
      const v1 = points[1]?.value;
      if (typeof v0 !== "number" || typeof v1 !== "number") return [];

      const settings = sanitizeFib(overlay.extendData ?? store.fib());
      const precision = chart.getSymbol()?.pricePrecision ?? 2;
      const useLog = settings.log && v0 > 0 && v1 > 0;

      const { x: x0, y: y0 } = coordinates[0];
      const { x: x1, y: y1 } = coordinates[1];

      // Logaritmik modda fiyat log uzayında interpole edilir, pixel'e yAxis ile çevrilir
      const priceAt = (ratio: number) => {
        if (useLog) {
          return Math.exp(Math.log(v0) + ratio * (Math.log(v1) - Math.log(v0)));
        }
        return v0 + ratio * (v1 - v0);
      };
      const yAt = (ratio: number) => {
        if (useLog && yAxis) {
          const y = yAxis.convertToPixel(priceAt(ratio));
          if (Number.isFinite(y)) return y;
        }
        return y0 + ratio * (y1 - y0);
      };

      const leftEdge = settings.extend === "left" || settings.extend === "both" ? 0 : Math.min(x0, x1);
      const rightEdge = settings.extend === "right" || settings.extend === "both" ? bounding.width : Math.max(x0, x1);

      const visible = settings.levels.filter((l) => l.visible).sort((a, b) => a.ratio - b.ratio);

      // Seviye bantları arasında dolgu
      const fills: { coordinates: { x: number; y: number }[]; color: string }[] = [];
      if (settings.fill && visible.length > 1) {
        for (let i = 0; i < visible.length - 1; i++) {
          const yA = yAt(visible[i].ratio);
          const yB = yAt(visible[i + 1].ratio);
          if (!Number.isFinite(yA) || !Number.isFinite(yB)) continue;
          fills.push({
            coordinates: [
              { x: leftEdge, y: yA },
              { x: rightEdge, y: yA },
              { x: rightEdge, y: yB },
              { x: leftEdge, y: yB },
            ],
            color: visible[i + 1].color,
          });
        }
      }

      const lines: { coordinates: { x: number; y: number }[]; color: string; size: number }[] = [];
      const texts: { x: number; y: number; text: string; color: string }[] = [];
      for (const level of visible) {
        const y = yAt(level.ratio);
        if (!Number.isFinite(y)) continue;
        const edge = level.ratio === 0 || level.ratio === 1;
        lines.push({
          coordinates: [
            { x: leftEdge, y },
            { x: rightEdge, y },
          ],
          color: level.color,
          size: edge ? 2 : 1,
        });
        texts.push({
          x: rightEdge - 4,
          y,
          text: `${fmtPrice(priceAt(level.ratio), precision)}  ${Number((level.ratio * 100).toFixed(3))}%`,
          color: level.color,
        });
      }

      const figures: unknown[] = [];

      for (const f of fills) {
        figures.push({
          type: "polygon",
          ignoreEvent: true,
          attrs: { coordinates: f.coordinates },
          styles: { color: hexAlpha(f.color, 0.2), style: "fill", borderSize: 0 },
        });
      }

      if (settings.trendLine) {
        figures.push({
          type: "line",
          ignoreEvent: true,
          attrs: { coordinates: [coordinates[0], coordinates[1]] },
          styles: { color: "#7d8aa3", size: 1, style: "dashed" },
        });
      }

      figures.push({
        type: "line",
        attrs: lines.map((l) => ({ coordinates: l.coordinates })),
        styles: lines.map((l) => ({ color: l.color, size: l.size })),
      });

      if (settings.labels) {
        figures.push({
          type: "text",
          ignoreEvent: true,
          attrs: texts.map((t) => ({ x: t.x, y: t.y, text: t.text, baseline: "bottom", align: "right" })),
          styles: texts.map((t) => ({ color: t.color, size: 11, weight: "500" })),
        });
      }

      return figures as never;
    },
  });
}

/** #rrggbb → rgba(...) */
function hexAlpha(hex: string, alpha: number) {
  const raw = hex.replace("#", "");
  if (raw.length !== 6) return `rgba(125,138,163,${alpha})`;
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

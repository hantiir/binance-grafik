export const UP = "#26a69a";
export const DOWN = "#ef5350";
export const BG = "#131722";
export const PANEL = "#1e222d";
export const BORDER = "#2a2e39";
export const TEXT = "#d1d4dc";
export const MUTED = "#787b86";
export const ACCENT = "#2962ff";

const dashedGrid = {
  show: true,
  size: 1,
  color: "#1e222d",
  style: "dashed",
  dashedValue: [2, 2],
};

const axis = {
  show: true,
  size: 44,
  axisLine: { show: true, color: BORDER, size: 1 },
  tickText: { show: true, color: MUTED, size: 11, family: "Inter, Segoe UI, sans-serif", weight: "normal" },
  tickLine: { show: true, size: 1, length: 3, color: BORDER },
};

export const chartStyles: any = {
  grid: { show: true, horizontal: dashedGrid, vertical: dashedGrid },
  candle: {
    type: "candle_solid",
    bar: {
      compareRule: "current_open",
      upColor: UP,
      downColor: DOWN,
      noChangeColor: MUTED,
      upBorderColor: UP,
      downBorderColor: DOWN,
      noChangeBorderColor: MUTED,
      upWickColor: UP,
      downWickColor: DOWN,
      noChangeWickColor: MUTED,
    },
    priceMark: {
      show: true,
      high: { show: true, color: MUTED, textSize: 10 },
      low: { show: true, color: MUTED, textSize: 10 },
      last: {
        show: true,
        upColor: UP,
        downColor: DOWN,
        noChangeColor: MUTED,
        text: {
          show: true,
          color: "#ffffff",
          size: 11,
          family: "Inter, Segoe UI, sans-serif",
          weight: "bold",
          paddingLeft: 4,
          paddingRight: 4,
          paddingTop: 2,
          paddingBottom: 2,
          borderRadius: 2,
        },
      },
    },
    tooltip: {
      showRule: "always",
      showType: "standard",
      text: { color: TEXT, size: 12, family: "Inter, Segoe UI, sans-serif" },
      rect: { position: "fixed", paddingLeft: 8, paddingRight: 8, paddingTop: 4, paddingBottom: 4, offsetLeft: 8, offsetTop: 8, borderRadius: 3, borderSize: 1, borderColor: BORDER, color: "rgba(30,34,45,0.9)" },
    },
  },
  indicator: {
    ohlc: { upColor: UP, downColor: DOWN, noChangeColor: MUTED },
    bars: [{ upColor: UP, downColor: DOWN, noChangeColor: MUTED }],
    tooltip: { title: { showName: true, showParams: false }, showRule: "always" },
    lastValueMark: { show: false },
  },
  xAxis: { ...axis, size: 26 },
  yAxis: { ...axis, size: 64 },
  separator: { size: 1, color: BORDER },
  crosshair: {
    show: true,
    horizontal: {
      show: true,
      line: { show: true, style: "dashed", dashedValue: [4, 2], size: 1, color: "#758696" },
      text: { show: true, color: "#ffffff", size: 11, family: "Inter, Segoe UI, sans-serif", paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2, borderRadius: 2, backgroundColor: "#363a45" },
    },
    vertical: {
      show: true,
      line: { show: true, style: "dashed", dashedValue: [4, 2], size: 1, color: "#758696" },
      text: { show: true, color: "#ffffff", size: 11, family: "Inter, Segoe UI, sans-serif", paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2, borderRadius: 2, backgroundColor: "#363a45" },
    },
  },
  overlay: {
    point: { color: ACCENT, borderColor: "#ffffff", borderSize: 1, radius: 4, activeRadius: 6, activeBorderSize: 2 },
    line: { style: "solid", color: ACCENT, size: 1.5, dashedValue: [2, 2] },
    rect: { style: "fill", color: "rgba(41,98,255,0.1)", borderColor: ACCENT, borderSize: 1, borderStyle: "solid" },
    polygon: { style: "fill", color: "rgba(41,98,255,0.1)", borderColor: ACCENT, borderSize: 1 },
    circle: { style: "fill", color: "rgba(41,98,255,0.1)", borderColor: ACCENT, borderSize: 1 },
    text: { color: "#ffffff", size: 12, family: "Inter, Segoe UI, sans-serif", backgroundColor: ACCENT },
  },
};

import {
  ArrowUpRight,
  Box,
  Circle,
  Fan,
  Gauge,
  Minus,
  MousePointer2,
  MoveVertical,
  Pencil,
  Rows3,
  Ruler,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingUp,
  Triangle,
  Type,
  Waves,
} from "lucide-react";

const TOOLS: { id: string; label: string; Icon: typeof Minus }[] = [
  { id: "segment", label: "Trend çizgisi", Icon: TrendingUp },
  { id: "rayLine", label: "Işın", Icon: ArrowUpRight },
  { id: "horizontalStraightLine", label: "Yatay çizgi", Icon: Minus },
  { id: "verticalStraightLine", label: "Dikey çizgi", Icon: MoveVertical },
  { id: "parallelStraightLine", label: "Paralel kanal", Icon: Rows3 },
  { id: "fibonacciLine", label: "Fibonacci düzeltme", Icon: Ruler },
  { id: "fibonacciExtension", label: "Fibonacci uzantı", Icon: Ruler },
  { id: "fibonacciSpeedResistanceFan", label: "Fibonacci yelpaze", Icon: Fan },
  { id: "rect", label: "Dikdörtgen", Icon: Square },
  { id: "circle", label: "Daire", Icon: Circle },
  { id: "triangle", label: "Üçgen", Icon: Triangle },
  { id: "arrow", label: "Ok", Icon: ArrowUpRight },
  { id: "brush", label: "Fırça", Icon: Pencil },
  { id: "simpleAnnotation", label: "Metin", Icon: Type },
  { id: "anyWaves", label: "Dalga", Icon: Waves },
  { id: "fiveWaves", label: "5 dalga", Icon: Waves },
  { id: "eightWaves", label: "8 dalga", Icon: Waves },
  { id: "gannBox", label: "Gann kutusu", Icon: Box },
  { id: "measure", label: "Ölçüm", Icon: Gauge },
];

type Props = {
  active: string | null;
  onPick: (id: string) => void;
  onClear: () => void;
  onFibSettings: () => void;
};

export function DrawToolbar({ active, onPick, onClear, onFibSettings }: Props) {
  return (
    <div className="toolbar">
      <button className={"tool" + (active === null ? " active" : "")} title="İmleç" onClick={() => onPick("")}>
        <MousePointer2 size={17} />
      </button>
      <div className="tool-sep" />
      {TOOLS.map(({ id, label, Icon }) => (
        <button
          key={id}
          className={"tool" + (active === id ? " active" : "")}
          title={label}
          onClick={() => onPick(id)}
          onContextMenu={
            id === "fibonacciLine"
              ? (e) => {
                  e.preventDefault();
                  onFibSettings();
                }
              : undefined
          }
        >
          <Icon size={17} />
        </button>
      ))}
      <div className="tool-sep" />
      <button className="tool" title="Fibonacci ayarları" onClick={onFibSettings}>
        <SlidersHorizontal size={17} />
      </button>
      <button className="tool danger" title="Çizimleri temizle" onClick={onClear}>
        <Trash2 size={17} />
      </button>
    </div>
  );
}

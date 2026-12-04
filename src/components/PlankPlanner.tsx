import { useDeferredValue, useMemo, useState } from "react";
import { Btn, Range } from "@/components/ui-bits";
import {
  DEFAULT_COUNTS,
  FLAT_KINDS,
  layoutFlat,
  type Cell,
  type FlatKind,
  type FlatLayout,
  type PieceCounts,
} from "@/geometry/plankLayout";

const C = 44;
const PAD = 18;
const FILL: Record<FlatKind, string> = {
  I: "#f2c9a0",
  O: "#e9b384",
  T: "#f5d9b5",
  L: "#dfa873",
  S: "#eec08f",
};

/** Outline of a set of cells as an SVG path, in pixels. */
const outline = (cells: Cell[]) => {
  const has = new Set(cells.map(([x, y]) => `${x},${y}`));
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    `M${x1 * C} ${y1 * C}L${x2 * C} ${y2 * C}`;
  return cells
    .flatMap(([x, y]) => [
      has.has(`${x - 1},${y}`) ? "" : line(x, y, x, y + 1),
      has.has(`${x + 1},${y}`) ? "" : line(x + 1, y, x + 1, y + 1),
      has.has(`${x},${y - 1}`) ? "" : line(x, y, x + 1, y),
      has.has(`${x},${y + 1}`) ? "" : line(x, y + 1, x + 1, y + 1),
    ])
    .join("");
};

/** The plank from above: pieces to mark out, and each spare cube crossed out. */
function PlankDrawing({ flat }: { flat: FlatLayout }) {
  const { width: W, length: N } = flat;
  return (
    <svg width={N * C + PAD * 2} height={W * C + PAD * 2 + 20} className="block">
      <g transform={`translate(${PAD},${PAD})`} stroke="var(--foreground)">
        {flat.placements.map((p, i) => (
          <g key={i}>
            {p.cells.map(([x, y]) => (
              <rect
                key={`${x},${y}`}
                x={x * C}
                y={y * C}
                width={C}
                height={C}
                fill={FILL[p.kind]}
                strokeOpacity={0.12}
              />
            ))}
            <path d={outline(p.cells)} strokeWidth={1.5} strokeDasharray="5 4" />
            <text
              x={(p.cells[1]![0] + 0.5) * C}
              y={(p.cells[1]![1] + 0.5) * C + 4}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              stroke="none"
              fill="#5b3a1c"
            >
              {p.kind}
            </text>
          </g>
        ))}
        {flat.spare.map(([x, y]) => (
          <g key={`${x},${y}`} transform={`translate(${x * C},${y * C})`} strokeOpacity={0.35}>
            <rect width={C} height={C} fill="var(--muted)" strokeDasharray="5 4" />
            <path d={`M10 10L${C - 10} ${C - 10}M${C - 10} 10L10 ${C - 10}`} />
          </g>
        ))}
        {Array.from({ length: N + 1 }, (_, x) => (
          <text
            key={x}
            x={x * C}
            y={W * C + 22}
            textAnchor="middle"
            fontSize="9"
            fontFamily="monospace"
            stroke="none"
            fill="var(--muted-foreground)"
          >
            {x}
          </text>
        ))}
      </g>
    </svg>
  );
}

const heading = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

/** Marking-out plan for sawing solid flat tetracubes from a plank with a straight saw. */
export function PlankPlanner() {
  const [counts, setCounts] = useState<PieceCounts>(DEFAULT_COUNTS);
  const [width, setWidth] = useState(3);
  // The layout search takes a second or two; keep the controls responsive while it runs.
  const input = useDeferredValue(useMemo(() => ({ counts, width }), [counts, width]));
  const flat = useMemo(() => layoutFlat(input.counts, input.width), [input]);

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-background lg:flex-row lg:overflow-hidden">
      <div className="order-2 w-full shrink-0 space-y-3 bg-card p-4 lg:order-1 lg:w-72 lg:overflow-y-auto lg:border-r lg:border-border">
        <Range
          label="Plank width"
          value={width}
          min={2}
          max={8}
          step={1}
          onChange={setWidth}
          fmt={(v) => `${v} units`}
        />
        <h3 className={heading}>Flat pieces</h3>
        {FLAT_KINDS.map(({ kind, label }) => (
          <div key={kind} className="flex items-center justify-between text-sm">
            <span>{label}</span>
            <span className="flex items-center gap-1">
              {[-1, 1].map((d) => (
                <Btn
                  key={d}
                  variant="outline"
                  className={`h-7 w-7 px-0 ${d > 0 ? "order-last" : ""}`}
                  disabled={counts[kind] + d < 0 || counts[kind] + d > 8}
                  onClick={() => setCounts((c) => ({ ...c, [kind]: c[kind] + d }))}
                >
                  {d > 0 ? "+" : "−"}
                </Btn>
              ))}
              <span className="w-5 text-center font-mono text-xs">{counts[kind]}</span>
            </span>
          </div>
        ))}
        <dl className="grid grid-cols-2 gap-y-1 border-t border-border pt-3 text-xs">
          <dt className="text-muted-foreground">Plank</dt>
          <dd className="text-right font-mono">
            1 × {flat.width} × {flat.length} units
          </dd>
          <dt className="text-muted-foreground">Spare cubes</dt>
          <dd className="text-right font-mono">{flat.spare.length}</dd>
        </dl>
        <p className="text-xs text-muted-foreground">
          Every cut is straight through or one inside corner (two straight cuts that meet).
          Crossed-out cubes are spare wood. Lengths exclude saw kerf.
        </p>
      </div>

      <figure className="order-1 min-w-0 space-y-1 p-4 lg:order-2 lg:flex-1 lg:overflow-y-auto">
        <figcaption className={heading}>Plank 1 unit thick, seen from above</figcaption>
        <div className="overflow-x-auto rounded-md border border-border bg-card">
          <PlankDrawing flat={flat} />
        </div>
      </figure>
    </div>
  );
}

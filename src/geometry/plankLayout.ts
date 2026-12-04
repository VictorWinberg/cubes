export type FlatKind = "I" | "O" | "T" | "L" | "S";
export type PieceCounts = Record<FlatKind, number>;
export type Cell = readonly [x: number, y: number];
export type FlatPlacement = { kind: FlatKind; cells: Cell[] };
export type FlatLayout = {
  width: number;
  length: number;
  placements: FlatPlacement[];
  spare: Cell[];
};

export const DEFAULT_COUNTS: PieceCounts = { I: 2, O: 2, T: 1, L: 2, S: 2 };
export const FLAT_KINDS = Object.keys(DEFAULT_COUNTS) as FlatKind[];

const BASE: Record<FlatKind, string> = {
  I: "00 10 20 30",
  O: "00 10 01 11",
  T: "00 10 20 11",
  L: "00 10 20 01",
  S: "00 10 11 21",
};

const CANDIDATES = FLAT_KINDS.flatMap((kind) => {
  const seen = new Map<string, Cell[]>();
  let cur: Cell[] = BASE[kind].split(" ").map((c) => [+c[0]!, +c[1]!]);
  for (let i = 0; i < 8; i++) {
    const sorted = [...cur].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const [ax, ay] = sorted[0]!;
    const shape = sorted.map(([x, y]) => [x - ax, y - ay] as const);
    seen.set(shape.join("|"), shape);
    cur = cur.map(([x, y]) => (i === 3 ? [-x, y] : [-y, x]));
  }
  return [...seen.values()].map((shape) => ({ kind, shape }));
});

const total = (counts: PieceCounts) => FLAT_KINDS.reduce((n, kind) => n + counts[kind], 0);

/**
 * Can a straight saw take the layout apart? Each cut must split the part being held along one
 * edge-to-edge path with at most one turn. `owner` holds a piece id per cell, or -1 for spare
 * wood, which the saw may pass through. Cuts never get in each other's way, so it is enough to
 * keep making any cut that is possible and see whether every piece comes free.
 */
export const sawable = (owner: ArrayLike<number>, width: number, length: number): boolean => {
  const cut = new Uint8Array(width * length * 2);
  // The uncut wall leaving corner (x, y) in direction d (+x, +y, -x, -y), or -1 if there is none.
  const wall = (x: number, y: number, d: number) => {
    const [cx, cy] = [x - +(d === 2), y - +(d === 3)];
    const w = (cx * width + cy) * 2 + (d % 2);
    return cx >= d % 2 && cx < length && cy >= 1 - (d % 2) && cy < width && !cut[w] ? w : -1;
  };
  const joins = (w: number) => owner[w >> 1] === owner[(w >> 1) - (w % 2 ? width : 1)];
  const inner = (x: number, y: number) => [0, 1, 2, 3].every((d) => wall(x, y, d) >= 0);
  // The walls from corner (x, y) to the edge of the part, or null if a piece is in the way.
  const leg = (x: number, y: number, d: number) => {
    const walls: number[] = [];
    do {
      const w = wall(x, y, d);
      if (w < 0 || (owner[w >> 1]! >= 0 && joins(w))) return null;
      walls.push(w);
      x += [1, 0, -1, 0][d]!;
      y += [0, 1, 0, -1][d]!;
    } while (inner(x, y));
    return walls;
  };

  for (let more = true; more;) {
    more = false;
    for (let v = 0; v < (length + 1) * (width + 1) * 4; v++) {
      const [x, y, d] = [Math.floor(v / 4 / (width + 1)), (v >> 2) % (width + 1), v % 4];
      const turn = inner(x, y) ? leg(x, y, (d + 1) % 4) : [];
      const walls = turn && leg(x, y, d)?.concat(turn);
      if (walls) more = true;
      for (const w of walls ?? []) cut[w] = 1;
    }
  }
  return Array.from(owner).every((_, c) =>
    [0, 1].every((d) => wall(Math.floor(c / width), c % width, d) < 0 || joins(c * 2 + d)),
  );
};

const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const fill = (width: number, length: number, counts: PieceCounts, random: () => number) => {
  const grid = new Uint8Array(width * length);
  const left = { ...counts };
  const placed: FlatPlacement[] = [];
  const pieces = total(counts);
  let spare = width * length - pieces * 4;
  let nodes = 0;
  const order = [...CANDIDATES];
  for (let k = order.length - 1; k > 0; k--) {
    const j = Math.floor(random() * (k + 1));
    [order[k], order[j]] = [order[j]!, order[k]!];
  }

  const search = (from: number): boolean => {
    if (placed.length === pieces) return true;
    let i = from;
    while (grid[i]) i++;
    if (i >= grid.length || ++nodes > 2500) return false;
    const [x0, y0] = [Math.floor(i / width), i % width];
    const skip = () => {
      spare--;
      grid[i] = 1;
      if (search(i + 1)) return true;
      grid[i] = 0;
      spare++;
      return false;
    };

    const skipFirst = spare > 0 && random() < 0.3;
    if (skipFirst && skip()) return true;
    for (const { kind, shape } of order) {
      if (left[kind] === 0) continue;
      const cells = shape.map(([dx, dy]) => [x0 + dx, y0 + dy] as const);
      if (cells.some(([x, y]) => x >= length || y < 0 || y >= width || grid[x * width + y]))
        continue;
      for (const [x, y] of cells) grid[x * width + y] = 1;
      left[kind]--;
      placed.push({ kind, cells });
      if (search(i + 1)) return true;
      placed.pop();
      left[kind]++;
      for (const [x, y] of cells) grid[x * width + y] = 0;
    }
    return spare > 0 && !skipFirst && skip();
  };

  return search(0) ? placed : null;
};

/** The shortest plank for which the search finds a layout a straight saw can take apart. */
export const layoutFlat = (counts: PieceCounts, width: number): FlatLayout => {
  if (total(counts) === 0) return { width, length: 0, placements: [], spare: [] };
  for (let length = Math.ceil((total(counts) * 4) / width); ; length++) {
    const random = mulberry32(width * 7919 + length);
    for (let r = 0, fits = 0; r < 1000 && (fits > 0 || r < 50); r++) {
      const placements = fill(width, length, counts, random);
      if (!placements) continue;
      fits++;
      const owner = new Int8Array(width * length).fill(-1);
      placements.forEach((p, i) => p.cells.forEach(([x, y]) => (owner[x * width + y] = i)));
      if (!sawable(owner, width, length)) continue;
      const spare = Array.from(owner).flatMap((id, c): Cell[] =>
        id >= 0 ? [] : [[Math.floor(c / width), c % width]],
      );
      return { width, length, placements, spare };
    }
  }
};

/**
 * Nest flat tetracubes on a plank one cube thick so they can be sawn out as solid pieces
 * with a straight saw: every cut is either straight through or a single inside corner.
 */

/** Flat pieces as cut from a plank. A flat piece can be flipped over, so J = L and Z = S. */
export type FlatKind = "I" | "O" | "T" | "L" | "S";
export type PieceCounts = Record<FlatKind, number>;
/** Plank cell: x runs along the plank, y across it. */
export type Cell = readonly [x: number, y: number];

export const FLAT_KINDS: { kind: FlatKind; label: string }[] = [
  { kind: "I", label: "I" },
  { kind: "O", label: "O" },
  { kind: "T", label: "T" },
  { kind: "L", label: "L / J" },
  { kind: "S", label: "S / Z" },
];

/** T costs the most spare wood, so the default set has only one. */
export const DEFAULT_COUNTS: PieceCounts = { I: 2, O: 2, T: 1, L: 2, S: 2 };

const BASE: Record<FlatKind, [number, number][]> = {
  I: [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  O: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  T: [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
  L: [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
  ],
  S: [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
  ],
};

/** Every rotation and flip of each piece, shifted so its first cell in scan order is (0,0). */
const CANDIDATES = FLAT_KINDS.flatMap(({ kind }) => {
  const seen = new Map<string, Cell[]>();
  let cur: Cell[] = BASE[kind];
  for (let i = 0; i < 8; i++) {
    const sorted = [...cur].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const [ax, ay] = sorted[0]!;
    const shape = sorted.map(([x, y]) => [x - ax, y - ay] as const);
    seen.set(shape.join("|"), shape);
    cur = cur.map(([x, y]) => (i === 3 ? [-x, y] : [-y, x]) as Cell);
  }
  return [...seen.values()].map((shape) => ({ kind, shape }));
});

export interface FlatPlacement {
  kind: FlatKind;
  cells: Cell[];
}

export interface FlatLayout {
  /** Plank width and used length, in cubes. */
  width: number;
  length: number;
  placements: FlatPlacement[];
  /** Cells of the used length that belong to no piece. */
  spare: Cell[];
}

/** Above this many regions in one part, only straight lines and single regions are tried. */
const SPLIT_ENUM_LIMIT = 11;

/**
 * Can a straight saw take this layout apart? Each cut must split the part being held in two
 * along one path from edge to edge with at most one turn (two straight cuts that meet).
 * `owner` holds a region id for every cell: pieces first, then one id per patch of spare wood.
 */
export const sawable = (owner: ArrayLike<number>, width: number, length: number): boolean => {
  const count = Math.max(...Array.from(owner)) + 1;
  const cells: number[][] = Array.from({ length: count }, () => []);
  const adj: Set<number>[] = Array.from({ length: count }, () => new Set());
  // Bounding box per region: [minX, maxX, minY, maxY].
  const box = Array.from({ length: count }, () => [Infinity, -Infinity, Infinity, -Infinity]);
  for (let c = 0; c < width * length; c++) {
    const [x, y, id] = [Math.floor(c / width), c % width, owner[c]!];
    cells[id]!.push(c);
    const b = box[id]!;
    box[id] = [Math.min(b[0]!, x), Math.max(b[1]!, x), Math.min(b[2]!, y), Math.max(b[3]!, y)];
    for (const n of [x + 1 < length ? c + width : c, y + 1 < width ? c + 1 : c]) {
      adj[id]!.add(owner[n]!);
      adj[owner[n]!]!.add(id);
    }
  }

  /** 0 = not in the current part, 1 = side A, 2 = side B. */
  const side = new Uint8Array(count);
  const connected = (ids: number[], s: number) => {
    const seen = new Set([ids[0]!]);
    const stack = [ids[0]!];
    while (stack.length) {
      for (const n of adj[stack.pop()!]!) {
        if (side[n] === s && !seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    return seen.size === ids.length;
  };

  /** Turns along the border between sides A and B, or null if it is not one open path. */
  const borderTurns = (a: number[]): number | null => {
    // Per grid point on the border: [horizontal edges, vertical edges].
    const points = new Map<number, [number, number]>();
    const edge = (x: number, y: number, vertical: 0 | 1) => {
      for (const k of [x * 1000 + y, (x + 1 - vertical) * 1000 + y + vertical]) {
        const p = points.get(k) ?? [0, 0];
        p[vertical]++;
        points.set(k, p);
      }
    };
    for (const c of a.flatMap((id) => cells[id]!)) {
      const [x, y] = [Math.floor(c / width), c % width];
      if (x + 1 < length && side[owner[c + width]!] === 2) edge(x + 1, y, 1);
      if (x > 0 && side[owner[c - width]!] === 2) edge(x, y, 1);
      if (y + 1 < width && side[owner[c + 1]!] === 2) edge(x, y + 1, 0);
      if (y > 0 && side[owner[c - 1]!] === 2) edge(x, y, 0);
    }
    let ends = 0;
    let turns = 0;
    for (const [h, v] of points.values()) {
      if (h + v > 2) return null;
      if (h + v === 1) ends++;
      else if (h === 1) turns++;
    }
    return ends === 2 ? turns : null;
  };

  const split = (ids: number[]): boolean => {
    if (ids.length < 2) return true;
    let best: { turns: number; a: number[]; b: number[] } | undefined;
    const attempt = (a: number[]) => {
      if (best?.turns === 0 || a.length === 0 || a.length === ids.length) return;
      for (const id of ids) side[id] = 2;
      for (const id of a) side[id] = 1;
      const b = ids.filter((id) => side[id] === 2);
      const turns = connected(a, 1) && connected(b, 2) ? borderTurns(a) : null;
      if (turns !== null && turns < (best?.turns ?? 2)) best = { turns, a, b };
      for (const id of ids) side[id] = 0;
    };

    // Straight lines first: cheap, and a straight cut is always the best next move.
    for (const [lo, hi] of [
      [0, 1],
      [2, 3],
    ] as const) {
      for (const stop of new Set(ids.map((id) => box[id]![hi]! + 1))) {
        if (ids.every((id) => box[id]![hi]! < stop || box[id]![lo]! >= stop)) {
          attempt(ids.filter((id) => box[id]![hi]! < stop));
        }
      }
    }
    if (ids.length <= SPLIT_ENUM_LIMIT) {
      const rest = ids.slice(1);
      for (let mask = 1; mask < 1 << rest.length; mask++) {
        attempt(rest.filter((_, i) => mask & (1 << i)));
      }
    } else {
      for (const id of ids) attempt([id]);
    }
    return !!best && split(best.a) && split(best.b);
  };

  return split(Array.from({ length: count }, (_, i) => i));
};

/** Random restarts per plank length before trying a longer plank. */
const RESTARTS = 1000;
const RESTART_NODES = 2500;

/** Small seeded generator so the same inputs always give the same plan. */
const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * One randomised depth-first fill of the plank, left to right, trying the pieces in a fresh
 * random order. Returns the first complete layout, or null if the node budget runs out.
 * Spare wood is left when nothing fits, and sometimes before trying a piece.
 */
const fill = (
  width: number,
  length: number,
  counts: PieceCounts,
  random: () => number,
): FlatPlacement[] | null => {
  const total = FLAT_KINDS.reduce((n, { kind }) => n + counts[kind], 0);
  const grid = new Uint8Array(width * length);
  const left = { ...counts };
  const placed: FlatPlacement[] = [];
  let spare = width * length - total * 4;
  let nodes = 0;
  const order = [...CANDIDATES];
  for (let k = order.length - 1; k > 0; k--) {
    const j = Math.floor(random() * (k + 1));
    [order[k], order[j]] = [order[j]!, order[k]!];
  }

  const search = (from: number): boolean => {
    if (placed.length === total) return true;
    let i = from;
    while (grid[i]) i++;
    if (i >= grid.length || ++nodes > RESTART_NODES) return false;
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
      const cells = shape.map(([dx, dy]) => [x0 + dx, y0 + dy] as const);
      if (
        left[kind] === 0 ||
        cells.some(([x, y]) => x >= length || y < 0 || y >= width || grid[x * width + y])
      ) {
        continue;
      }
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

/** Region id per cell: piece index, then one id per connected patch of spare wood. */
const regions = (width: number, length: number, placements: FlatPlacement[]) => {
  const owner = new Int16Array(width * length).fill(-1);
  placements.forEach((p, i) => p.cells.forEach(([x, y]) => (owner[x * width + y] = i)));
  let next = placements.length;
  for (let i = 0; i < owner.length; i++) {
    if (owner[i] !== -1) continue;
    const stack = [i];
    owner[i] = next;
    while (stack.length) {
      const c = stack.pop()!;
      const y = c % width;
      for (const n of [c - width, c + width, y > 0 ? c - 1 : -1, y + 1 < width ? c + 1 : -1]) {
        if (owner[n] === -1) {
          owner[n] = next;
          stack.push(n);
        }
      }
    }
    next++;
  }
  return owner;
};

/**
 * Nest the pieces on a plank `width` cubes wide: the shortest plank for which the search
 * finds a layout a straight saw can take apart. Longer planks leave more spare wood, which
 * is what makes the awkward shapes reachable.
 */
export const layoutFlat = (counts: PieceCounts, width: number): FlatLayout => {
  const total = FLAT_KINDS.reduce((n, { kind }) => n + counts[kind], 0);
  if (total === 0) return { width, length: 0, placements: [], spare: [] };
  for (let length = Math.ceil((total * 4) / width); ; length++) {
    const random = mulberry32(width * 7919 + length);
    // If the pieces never even fit at this length, stop early and try a longer plank.
    for (let r = 0, fits = 0; r < RESTARTS && (fits > 0 || r < 50); r++) {
      const placements = fill(width, length, counts, random);
      if (!placements) continue;
      fits++;
      const owner = regions(width, length, placements);
      if (!sawable(owner, width, length)) continue;
      const spare: Cell[] = [];
      owner.forEach((id, c) => {
        if (id >= total) spare.push([Math.floor(c / width), c % width]);
      });
      return { width, length, placements, spare };
    }
  }
};

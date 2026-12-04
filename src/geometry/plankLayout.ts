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
 * edge-to-edge path with at most one turn. `owner` holds a region id per cell.
 */
export const sawable = (owner: ArrayLike<number>, width: number, length: number): boolean => {
  const count = Math.max(...Array.from(owner)) + 1;
  const cells: number[][] = Array.from({ length: count }, () => []);
  const adj = Array.from({ length: count }, () => new Set<number>());
  const box = Array.from({ length: count }, () => [Infinity, -Infinity, Infinity, -Infinity]);
  for (let c = 0; c < width * length; c++) {
    const [x, y, b] = [Math.floor(c / width), c % width, box[owner[c]!]!];
    cells[owner[c]!]!.push(c);
    box[owner[c]!] = [
      Math.min(b[0]!, x),
      Math.max(b[1]!, x),
      Math.min(b[2]!, y),
      Math.max(b[3]!, y),
    ];
  }
  for (let c = 0; c < width * length; c++) {
    for (const n of [c + width < width * length ? c + width : c, (c + 1) % width ? c + 1 : c]) {
      adj[owner[c]!]!.add(owner[n]!);
      adj[owner[n]!]!.add(owner[c]!);
    }
  }
  const side = new Uint8Array(count);
  const connected = (ids: number[]) => {
    const seen = new Set([ids[0]!]);
    const stack = [ids[0]!];
    while (stack.length) {
      for (const n of adj[stack.pop()!]!) {
        if (side[n] === side[ids[0]!] && !seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    return seen.size === ids.length;
  };

  const borderTurns = (a: number[]): number | null => {
    const points = new Map<number, [number, number]>();
    const edge = (x: number, y: number, vertical: 0 | 1) => {
      for (const k of [x * 1000 + y, (x + 1 - vertical) * 1000 + y + vertical]) {
        const p = points.get(k) ?? [0, 0];
        p[vertical]++;
        points.set(k, p);
      }
    };
    for (const id of a)
      for (const c of cells[id]!) {
        const x = Math.floor(c / width);
        const y = c % width;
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
      const turns = connected(a) && connected(b) ? borderTurns(a) : null;
      if (turns !== null && turns < (best?.turns ?? 2)) best = { turns, a, b };
      for (const id of ids) side[id] = 0;
    };

    for (const lo of [0, 2]) {
      for (const stop of new Set(ids.map((id) => box[id]![lo + 1]! + 1))) {
        if (ids.every((id) => box[id]![lo + 1]! < stop || box[id]![lo]! >= stop)) {
          attempt(ids.filter((id) => box[id]![lo + 1]! < stop));
        }
      }
    }
    if (ids.length <= 11) {
      for (let mask = 1; mask < 1 << (ids.length - 1); mask++) {
        attempt(ids.filter((_, i) => i > 0 && mask & (1 << (i - 1))));
      }
    } else {
      for (const id of ids) attempt([id]);
    }
    return !!best && split(best.a) && split(best.b);
  };

  return split(Array.from({ length: count }, (_, i) => i));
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

/** The shortest plank for which the search finds a layout a straight saw can take apart. */
export const layoutFlat = (counts: PieceCounts, width: number): FlatLayout => {
  if (total(counts) === 0) return { width, length: 0, placements: [], spare: [] };
  for (let length = Math.ceil((total(counts) * 4) / width); ; length++) {
    const random = mulberry32(width * 7919 + length);
    for (let r = 0, fits = 0; r < 1000 && (fits > 0 || r < 50); r++) {
      const placements = fill(width, length, counts, random);
      if (!placements) continue;
      fits++;
      const owner = regions(width, length, placements);
      if (!sawable(owner, width, length)) continue;
      const spare = Array.from(owner).flatMap((id, c): Cell[] =>
        id < placements.length ? [] : [[Math.floor(c / width), c % width]],
      );
      return { width, length, placements, spare };
    }
  }
};

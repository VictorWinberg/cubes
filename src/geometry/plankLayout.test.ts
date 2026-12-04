import { describe, expect, it } from "vitest";
import { validateShape } from "./shapeValidator";
import { DEFAULT_COUNTS, FLAT_KINDS, layoutFlat, sawable, type PieceCounts } from "./plankLayout";

const none: PieceCounts = { I: 0, O: 0, T: 0, L: 0, S: 0 };

const expectValid = (counts: PieceCounts, width: number) => {
  const flat = layoutFlat(counts, width);
  const seen = new Set<string>();
  for (const p of flat.placements) {
    expect(validateShape(p.cells.map(([x, y]) => ({ x, y, z: 0 }))).valid).toBe(true);
    for (const [x, y] of [...p.cells, ...flat.spare]) {
      expect(x >= 0 && x < flat.length && y >= 0 && y < width).toBe(true);
    }
    for (const [x, y] of p.cells) {
      expect(seen.has(`${x},${y}`)).toBe(false);
      seen.add(`${x},${y}`);
    }
  }
  for (const { kind } of FLAT_KINDS) {
    expect(flat.placements.filter((p) => p.kind === kind).length).toBe(counts[kind]);
  }
  expect(flat.spare.length).toBe(width * flat.length - seen.size);
  return flat;
};

describe("plankLayout", () => {
  it("tells apart layouts a straight saw can and cannot cut", () => {
    // Two O pieces side by side: one straight cut.
    expect(sawable([0, 0, 0, 0, 1, 1, 1, 1], 2, 4)).toBe(true);
    // An L in a 2 × 3 block: the spare domino comes out as one inside corner.
    expect(sawable([0, 0, 0, 1, 0, 1], 2, 3)).toBe(true);
    // Two L pieces interlocked in a 2 × 4 block: the border has two turns.
    expect(sawable([0, 0, 0, 1, 0, 1, 1, 1], 2, 4)).toBe(false);
  });

  it("packs rectangles with no spare wood", () => {
    expect(expectValid({ ...none, I: 3, O: 2 }, 4).spare).toEqual([]);
    expect(layoutFlat(none, 4).length).toBe(0);
  });

  it("grows the plank until a straight saw can free every piece", () => {
    const pair = expectValid({ ...none, L: 2 }, 2);
    expect(pair.length).toBeGreaterThan(4);
    expect(expectValid(DEFAULT_COUNTS, 3).spare.length).toBeLessThanOrEqual(6);
  });

  it("is deterministic", () => {
    expect(layoutFlat(DEFAULT_COUNTS, 4)).toEqual(layoutFlat(DEFAULT_COUNTS, 4));
  });
});

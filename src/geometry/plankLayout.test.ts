import { expect, it } from "vitest";
import { DEFAULT_COUNTS, FLAT_KINDS, layoutFlat, sawable } from "./plankLayout";

it("knows which layouts a straight saw can cut", () => {
  expect(sawable([0, 0, 0, 0, 1, 1, 1, 1], 2, 4)).toBe(true);
  expect(sawable([0, 0, 0, 1, 0, 1], 2, 3)).toBe(true);
  expect(sawable([0, 0, 0, 1, 0, 1, 1, 1], 2, 4)).toBe(false);
  expect(sawable([0, -1, 0, 0, -1, 0, 1, 1], 2, 4)).toBe(true);
});

it("lays out the default set on a 3-wide plank", () => {
  const flat = layoutFlat(DEFAULT_COUNTS, 3);
  const cells = [...flat.placements.flatMap((p) => p.cells), ...flat.spare];
  expect(new Set(cells.map(String)).size).toBe(3 * flat.length);
  for (const kind of FLAT_KINDS) {
    expect(flat.placements.filter((p) => p.kind === kind).length).toBe(DEFAULT_COUNTS[kind]);
  }
  expect(flat.spare.length).toBeLessThanOrEqual(4);
});

it("keeps the plank short for sets that need spare wood between pieces", () => {
  expect(layoutFlat({ I: 1, O: 0, T: 3, L: 1, S: 2 }, 2).length).toBe(20);
  expect(layoutFlat({ I: 0, O: 0, T: 2, L: 2, S: 2 }, 4).length).toBe(8);
});

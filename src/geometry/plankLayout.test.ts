import { expect, it } from "vitest";
import { DEFAULT_COUNTS, FLAT_KINDS, layoutFlat, sawable } from "./plankLayout";

it("knows which layouts a straight saw can cut", () => {
  expect(sawable([0, 0, 0, 0, 1, 1, 1, 1], 2, 4)).toBe(true);
  expect(sawable([0, 0, 0, 1, 0, 1], 2, 3)).toBe(true);
  expect(sawable([0, 0, 0, 1, 0, 1, 1, 1], 2, 4)).toBe(false);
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

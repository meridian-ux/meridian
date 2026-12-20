import { fromJson, type JsonObject } from "@bufbuild/protobuf";
import { expect, it } from "vitest";
import { RegionRole, ViewDescriptorSchema } from "@meridian-ux/proto-ts/proto/interaction_pb.js";
import { gridRegionAccessibleName, gridRegionRoleToken, resolveGridLayout } from "./grid_layout.js";

function resolve(grid: JsonObject, placements: Array<JsonObject | undefined>) {
  const view = fromJson(ViewDescriptorSchema, { layout: { grid },
    slots: placements.map((placement, index) => ({ id: `s${index}`, ...(placement ? { placement } : {}) })) });
  const mode = view.layout!.mode;
  if (mode.case !== "grid") throw new Error("fixture is not a grid");
  return resolveGridLayout(mode.value, view.slots);
}
const ids = (resolved: ReturnType<typeof resolve>) =>
  resolved!.regions.map(entry => [entry.region.id, entry.slots.map(item => item.slot.id)]);

it("groups slots by declared region order and never drops one", () => {
  const resolved = resolve({ regions: [{ id: "rail" }, { id: "main", role: "REGION_ROLE_MAIN" }, { id: "vacant" },
    { id: "main", label: "Duplicate" }] },
  [{ region: "main" }, { region: "rail" }, { region: "undeclared" }, undefined, { region: "" }]);
  expect(ids(resolved)).toEqual([["rail", ["s1"]], ["main", ["s0", "s2", "s3", "s4"]]]);
  expect(resolved!.regions[1].region.label).toBe("");
});

it("falls back to the first region when none is MAIN, and to a stack with no regions", () => {
  expect(ids(resolve({ regions: [{ id: "a" }, { id: "b" }] }, [{ region: "b" }, { region: "nowhere" }])))
    .toEqual([["a", ["s1"]], ["b", ["s0"]]]);
  expect(resolve({ columns: 4 }, [undefined])).toBeUndefined();
});

it("resolves columns and spans per size class without units", () => {
  const regions: JsonObject[] = [{ id: "main", columnSpan: 2 }, { id: "rail", columnSpan: 1 }, { id: "wide", columnSpan: 99 }, { id: "full" }];
  const placements = regions.map(region => ({ region: region.id as string }));
  const plain = resolve({ columns: 3, regions }, placements)!;
  expect(plain.columns).toEqual({ compact: 1, medium: 3, expanded: 3 });
  expect(plain.regions.map(entry => entry.span)).toEqual([
    { compact: 1, medium: 2, expanded: 2 }, { compact: 1, medium: 1, expanded: 1 },
    { compact: 1, medium: 3, expanded: 3 }, { compact: 1, medium: 3, expanded: 3 }]);

  const ruled = resolve({ columns: 3, regions, rules: [
    { sizeClass: "SIZE_CLASS_MEDIUM", columns: 2, spans: [{ region: "rail" }, { region: "ghost", columnSpan: 1 }] },
    { sizeClass: "SIZE_CLASS_MEDIUM", columns: 9 },
    { sizeClass: "SIZE_CLASS_COMPACT", spans: [{ region: "main", columnSpan: 1 }] },
    { sizeClass: 0, columns: 7 }, { sizeClass: 99, columns: 7 }] }, placements)!;
  // The first MEDIUM rule wins; a COMPACT rule with no column count inherits the base.
  expect(ruled.columns).toEqual({ compact: 3, medium: 2, expanded: 3 });
  expect(ruled.regions.map(entry => entry.span.medium)).toEqual([2, 2, 2, 2]);
  expect(ruled.regions.map(entry => entry.span.compact)).toEqual([1, 1, 3, 3]);
});

it("clamps track counts and tile spans to what stays legible", () => {
  const resolved = resolve({ columns: 400, regions: [{ id: "tiles", columns: 3 }, { id: "stack" }, { id: "huge", columns: 80 }] },
    [{ region: "tiles", columnSpan: 2 }, { region: "tiles", columnSpan: 9 }, { region: "tiles" },
      { region: "stack", columnSpan: 4 }, { region: "huge" }])!;
  expect(resolved.columns.expanded).toBe(12);
  expect(resolved.regions.map(entry => entry.columns)).toEqual([3, 1, 12]);
  expect(resolved.regions[0].slots.map(item => item.span)).toEqual([2, 3, 1]);
  expect(resolved.regions[1].slots.map(item => item.span)).toEqual([1]);
});

it("names known roles and leaves unknown ones unstyled", () => {
  expect([RegionRole.MAIN, RegionRole.NAVIGATION, RegionRole.SUPPORTING, RegionRole.SUMMARY, RegionRole.UNSPECIFIED, 42 as RegionRole]
    .map(gridRegionRoleToken)).toEqual(["main", "navigation", "supporting", "summary", "", ""]);
});

it("names landmark regions by label, then by id", () => {
  const name = (id: string, label: string, role: RegionRole) => gridRegionAccessibleName({ id, label, role });
  expect(name("nav", "Sections", RegionRole.NAVIGATION)).toBe("Sections");
  expect(name("nav", "", RegionRole.NAVIGATION)).toBe("nav");
  expect(name("rail", "", RegionRole.SUPPORTING)).toBe("rail");
  // Not a landmark without a label: an unnamed group.
  expect(name("main", "", RegionRole.MAIN)).toBeUndefined();
  expect(name("summary", "", RegionRole.SUMMARY)).toBeUndefined();
  expect(name("other", "", RegionRole.UNSPECIFIED)).toBeUndefined();
  expect(name("main", "Main", RegionRole.MAIN)).toBe("Main");
});

// Shared resolution of `Layout.grid` for browser renderers: which slots belong
// to which region, and how many column tracks each size class gets.
//
// Pure data in, pure data out. No lengths or breakpoints appear here: a
// renderer maps the three size classes onto its own stylesheet. The grouping
// rules match the native kernel (`grid_region_groups` in the Rust core), so a
// view reads in the same order on every surface.
import {
  RegionRole,
  SizeClass,
  type GridLayout,
  type Region,
  type Slot,
} from "@meridian-ux/proto-ts/proto/interaction_pb.js";

/** The most column tracks the reference browser renderers keep legible. */
export const MAX_GRID_COLUMNS = 12;

/** One value per size class, narrowest first. */
export interface GridBySizeClass { compact: number; medium: number; expanded: number }

export interface ResolvedGridSlot<S> {
  slot: S;
  /** Tracks of the region's inner grid this slot spans, at least 1. */
  span: number;
}

export interface ResolvedGridRegion<S> {
  region: Region;
  /** Column tracks the region spans in each size class; never above `columns`. */
  span: GridBySizeClass;
  /** Inner tracks for the region's own slots; 1 means the slots stack. */
  columns: number;
  /** The region's slots, in the baseline order they were supplied in. */
  slots: Array<ResolvedGridSlot<S>>;
}

export interface ResolvedGrid<S> {
  columns: GridBySizeClass;
  /** Non-empty regions in declared reading order. */
  regions: Array<ResolvedGridRegion<S>>;
}

const clamp = (value: number, max: number) => Math.min(Math.max(Math.trunc(value) || 1, 1), max);

/**
 * Group `slots` (already in baseline order, header-row slots removed) by region.
 *
 * Returns `undefined` when the grid declares no regions; the caller then draws
 * a position-ordered stack. Otherwise every supplied slot appears in exactly
 * one returned region: the first declaration of an id wins, and a slot naming
 * no declared region joins the first MAIN region, else the first region.
 */
export function resolveGridLayout<S extends Pick<Slot, "placement">>(grid: GridLayout, slots: readonly S[]): ResolvedGrid<S> | undefined {
  const declared: Region[] = [];
  for (const region of grid.regions) if (!declared.some(seen => seen.id === region.id)) declared.push(region);
  if (!declared.length) return undefined;

  const base = clamp(grid.columns, MAX_GRID_COLUMNS);
  const rule = (sizeClass: SizeClass) => grid.rules.find(candidate => candidate.sizeClass === sizeClass);
  const rules = { compact: rule(SizeClass.COMPACT), medium: rule(SizeClass.MEDIUM), expanded: rule(SizeClass.EXPANDED) };
  const columnsFor = (key: keyof GridBySizeClass) => {
    const found = rules[key];
    if (!found) return key === "compact" ? 1 : base;
    return found.columns ? clamp(found.columns, MAX_GRID_COLUMNS) : base;
  };
  const columns: GridBySizeClass = { compact: columnsFor("compact"), medium: columnsFor("medium"), expanded: columnsFor("expanded") };
  const spanFor = (region: Region, key: keyof GridBySizeClass) => {
    const override = rules[key]?.spans.find(span => span.region === region.id);
    const authored = override ? override.columnSpan : region.columnSpan;
    return authored ? clamp(authored, columns[key]) : columns[key];
  };

  const fallback = Math.max(declared.findIndex(region => region.role === RegionRole.MAIN), 0);
  const regions: Array<ResolvedGridRegion<S>> = declared.map(region => ({
    region,
    span: { compact: spanFor(region, "compact"), medium: spanFor(region, "medium"), expanded: spanFor(region, "expanded") },
    columns: clamp(region.columns, MAX_GRID_COLUMNS),
    slots: [],
  }));
  for (const slot of slots) {
    const wanted = slot.placement?.region;
    const index = wanted ? declared.findIndex(region => region.id === wanted) : -1;
    const target = regions[index < 0 ? fallback : index];
    target.slots.push({ slot, span: clamp(slot.placement?.columnSpan ?? 1, target.columns) });
  }
  return { columns, regions: regions.filter(region => region.slots.length > 0) };
}

/** Stable token for a region role, for a `data-region-role` style hook. */
export function gridRegionRoleToken(role: RegionRole): "main" | "navigation" | "supporting" | "summary" | "" {
  switch (role) {
    case RegionRole.MAIN: return "main";
    case RegionRole.NAVIGATION: return "navigation";
    case RegionRole.SUPPORTING: return "supporting";
    case RegionRole.SUMMARY: return "summary";
    default: return "";
  }
}

/**
 * Accessible name for a region's group element. A NAVIGATION or SUPPORTING
 * region is always a landmark (`<nav>`, `<aside>`), so it is always named: its
 * label, or its id when the label is empty, so two such regions never read as
 * identical landmarks. Other regions are named only by their label; without
 * one they are an unnamed group, not a landmark.
 */
export function gridRegionAccessibleName(region: Pick<Region, "id" | "label" | "role">): string | undefined {
  if (region.label) return region.label;
  const role = gridRegionRoleToken(region.role);
  return role === "navigation" || role === "supporting" ? region.id || undefined : undefined;
}

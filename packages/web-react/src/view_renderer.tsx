// ViewRenderer — the composition/layout tier of the React renderer.
//
// Renders a meridian.ui.v1 ViewDescriptor: applies the Layout (list / stacked /
// tabbed / two-column / grid), delegates each Slot's panel to PanelRenderer (so the
// kit-agnostic panel dispatch is reused), and renders view- and slot-level
// Actions via the invoker. The layout STRUCTURE is kit-agnostic; the panels and
// the action affordances come from the active ComponentKit.

import { createContext, useContext, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type { PanelDescriptor } from "@meridian-ux/proto-ts/proto/panel_pb.js";
import type { TablePanel } from "@meridian-ux/proto-ts/proto/table_pb.js";
import { ActionPlacement } from "@meridian-ux/proto-ts/proto/view_pb.js";
import type {
  Slot,
  ViewDescriptor,
} from "@meridian-ux/proto-ts/proto/view_pb.js";
import type { Affordance } from "@meridian-ux/proto-ts/proto/affordance_pb.js";
import { gridRegionAccessibleName, gridRegionRoleToken, normalizeViewActions, resolveGridLayout,
  type GridBySizeClass, type NormalizedAction, type ResolvedGrid } from "@meridian-ux/schemas/uiview";

import { PanelRenderer } from "./panel_renderer.js";
import { useMeridian } from "./provider.js";
import { ActionControl } from "./action_control.js";
import { ActionGroup } from "./action_group.js";
import { referenceHeadingStyle } from "./reference_theme.js";
import {
  EMPTY_SELECTION,
  MeridianInitialDataContext,
  MeridianRecordContext,
  MeridianSelectionContext,
  useMeridianSelection,
  usePagedRows,
  type MeridianInitialData,
  type MeridianSelection,
} from "./pagination.js";

/**
 * Row-scoped actions (ActionPlacement.ROW), provided by ViewRenderer for the
 * active kit's table to render per-row and fire with the row bound (graph-backed rows
 * carry `id`, so the kit invokes `{ id: row.id }`). Empty ⇒ no per-row column.
 */
export const MeridianRowActionsContext = createContext<Affordance[]>([]);
export const MeridianNormalizedRowActionsContext = createContext<readonly NormalizedAction[] | undefined>(undefined);

/**
 * The subject of the view being rendered (ViewDescriptor.subjectKind, e.g. the
 * entity type). The active kit reads this so a no-call action can tell the host's
 * pure semantic resolver which entity the affordance is about. Empty on non-entity views.
 */
export const MeridianViewContext = createContext<{ subjectKind?: string; subjectId?: string }>({});

function ActionsView({ actions, normalizedActions }: { actions: Affordance[]; normalizedActions: readonly NormalizedAction[] }): ReactNode {
  const { kit, mutationInvoker } = useMeridian();
  const { subjectKind, subjectId } = useContext(MeridianViewContext);
  if (normalizedActions.length === 0) return null;
  if (kit.ActionBar) {
    return <kit.ActionBar actions={actions} normalizedActions={normalizedActions} invoker={mutationInvoker} />;
  }
  return (
    <ActionGroup><div className="mer-actions">
      {normalizedActions.map((a, index) => (
        <ActionControl key={a.affordance.id || index} action={a} options={{ subject: { entityType: subjectKind, entityId: subjectId || undefined } }} />
      ))}
    </div></ActionGroup>
  );
}

// A REPEATED sub_view: fetch the row list (sub_view_populate → sub_view_rows_field,
// via usePagedRows in CLIENT mode) and render the sub_view template once per row,
// each wrapped in MeridianRecordContext so its no-populate panels bind to the row.
function RepeatedSubView({ slot }: { slot: Slot }): ReactNode {
  const { invoker } = useMeridian();
  // MUST be a stable object — usePagedRows keys its fetch effect on `panel`
  // identity, so an inline literal would refetch every render (→ setState → loop).
  const listPanel = useMemo(
    () => ({ populate: slot.subViewPopulate, rowsField: slot.subViewRowsField }) as unknown as TablePanel,
    [slot.subViewPopulate, slot.subViewRowsField],
  );
  const paged = usePagedRows(listPanel, invoker);
  const sub = slot.subView;
  if (!sub) return null;
  if (paged.error) return <div className="mer-slot-subview-error">Failed to load.</div>;
  return (
    <>
      {paged.rows.map((row, i) => (
        <MeridianRecordContext.Provider key={i} value={row as Record<string, unknown>}>
          <div className="mer-subview-item" data-subview-item={i}>
            <ViewRenderer view={sub} />
          </div>
        </MeridianRecordContext.Provider>
      ))}
    </>
  );
}

// One slot: an optional title, then EITHER a nested view — repeated per row when
// `sub_view_populate` is set (a dynamic list of sub-views), else a single static
// sub-view (both recursed via ViewRenderer, so every kit gets composition for free)
// — OR a panel, plus any slot (row) actions.
function SlotView({ slot }: { slot: Slot }): ReactNode {
  const selection = useMeridianSelection();
  // Gated on a selection key with no value yet: draw the placeholder INSTEAD of the
  // panel, so its populate never fires scope-less (it would fall back to the view's
  // subject id and fetch the wrong record). The subtree never mounts, so no hook
  // runs. The test is TRUTHINESS, not `!== undefined`: the original gate compared
  // `=== undefined`, so clearing the selection to null RE-OPENED it and fired the
  // very scope-less query it existed to prevent.
  const gate = slot.dependsOnSelectionKey;
  if (gate && !selection.values[gate]) {
    return (
      <section
        className="mer-slot mer-slot-gated"
        data-slot={slot.id}
        data-role={slot.role}
        data-awaiting-selection={gate}
      >
        {slot.title ? <h3 className="mer-slot-title">{slot.title}</h3> : null}
        <div
          className="mer-slot-placeholder"
          style={{
            border: "var(--mer-stroke, 1px) solid var(--mer-border, #e0e0e0)",
            borderRadius: "var(--mer-radius, 8px)",
            padding: "var(--mer-space-4, 16px) var(--mer-space-5, 20px)",
            fontSize: 13,
            opacity: 0.7,
            color: "var(--mer-fg, inherit)",
          }}
        >
          {slot.dependsOnPlaceholder || "Make a selection to view this section."}
        </div>
      </section>
    );
  }
  if (slot.subView) {
    return (
      <section className="mer-slot mer-slot-subview" data-slot={slot.id} data-role={slot.role}>
        {slot.title ? <h3 className="mer-slot-title">{slot.title}</h3> : null}
        {slot.subViewPopulate ? <RepeatedSubView slot={slot} /> : <ViewRenderer view={slot.subView} />}
        <ActionsView actions={slot.affordances?.items ?? []} normalizedActions={normalizeViewActions(slot)} />
      </section>
    );
  }
  const panel = slot.panel as PanelDescriptor | undefined;
  if (!panel) return null;
  const title = slot.title || panel.title;
  return (
    <section className="mer-slot" data-slot={slot.id} data-role={slot.role}>
      {title ? <h3 className="mer-slot-title">{title}</h3> : null}
      <PanelRenderer descriptor={panel} />
      <ActionsView actions={slot.affordances?.items ?? []} normalizedActions={normalizeViewActions(slot)} />
    </section>
  );
}

function byPosition(a: Slot, b: Slot): number {
  return (a.position || 0) - (b.position || 0);
}

function byTabPosition(a: Slot, b: Slot): number {
  return (a.placement?.tabPosition || 0) - (b.placement?.tabPosition || 0);
}

/**
 * A slot pinned INTO the view's header row (Placement.header_row) instead of
 * rendering as its own section — e.g. a scope selector that reads as part of the
 * page's identity. Partitioned in ViewRenderer rather than inside a layout branch,
 * so "inline in the header row" holds under EVERY layout mode.
 */
function isHeaderRow(slot: Slot): boolean {
  return Boolean(slot.placement?.headerRow);
}

/**
 * A slot that becomes a TAB under TabbedLayout. `tab_label` is the predicate: the
 * proto points TabbedLayout at Placement.tab_label / tab_position, and `role` is
 * advisory by contract. A tabbed view's OTHER slots (the header card, a summary)
 * are REGIONS — sections above the strip, not tabs.
 *
 * No "everything is a tab when nothing is labeled" fallback: that rule would be
 * discontinuous (label 5 of 6 slots ⇒ 1 tab + 5 regions), and the degrade without
 * it — a plain stack — loses no content and is obvious to debug.
 */
function isTab(slot: Slot): boolean {
  return Boolean(slot.placement?.tabLabel);
}

/**
 * Renders a ViewDescriptor. The layout mode selects the arrangement of slots.
 * `initialData` (optional) is a server-computed page-0 seed keyed by each table
 * populate's `${service}.${method}`; when present, usePagedRows renders those rows
 * on the first paint (SSR) and skips the initial client refetch on hydration.
 */
export function ViewRenderer({
  view,
  initialData,
  selection,
}: {
  view: ViewDescriptor;
  initialData?: MeridianInitialData;
  /**
   * Host-owned selection bag. Supply it when the host wants to OWN the scope —
   * URL-sync it (`?planYear=123`, shareable + back/forward), persist it, or SEED
   * it server-side so scope-bound panels can SSR at all. Absent ⇒ the view keeps
   * its own state, so kits, tests and the CRD path work standalone.
   */
  selection?: MeridianSelection;
}): ReactNode {
  const { kit, theme } = useMeridian();
  // The view's selection scope. Precedence: host-prop > an enclosing view's scope >
  // this view's own state. The MIDDLE arm is what makes `sub_view` work — a nested
  // ViewRenderer must SHARE the page's bag, not shadow it with a fresh one (selection
  // is per PAGE). Own-state is the fallback for a standalone/top-level view.
  const inherited = useContext(MeridianSelectionContext);
  const [ownValues, setOwnValues] = useState<Record<string, string>>({});
  const own = useMemo<MeridianSelection>(
    () => ({
      values: ownValues,
      set: (key, value) =>
        setOwnValues((current) => {
          const next = value === undefined || value === "" ? undefined : value;
          if (current[key] === next) return current; // no-op publish ⇒ no rerender
          const merged = { ...current };
          if (next === undefined) delete merged[key];
          else merged[key] = next;
          return merged;
        }),
    }),
    [ownValues],
  );
  // `inherited === EMPTY_SELECTION` (the context default) means "no enclosing view",
  // so fall through to own state; a real inherited bag (nested view) wins over own.
  const scope = selection ?? (inherited !== EMPTY_SELECTION ? inherited : own);

  const sorted = [...view.slots].sort(byPosition);
  // Split the header-row slots out BEFORE the layout branch. `header_row` means
  // "render inline in the header row rather than as its own section" — the header
  // row is built right here, so this is the only place the split can hold for
  // tabbed AND twoColumn AND list/stacked alike.
  const headerRowSlots = sorted.filter(isHeaderRow);
  const slots = sorted.filter((s) => !isHeaderRow(s));
  const layout = view.layout?.mode;

  // A grid with no regions resolves to undefined and draws the default stack.
  const grid = layout?.case === "grid" ? resolveGridLayout(layout.value, slots) : undefined;
  let body: ReactNode;
  switch (layout?.case === "grid" && !grid ? "stacked" : layout?.case) {
    case "tabbed":
      body = <TabbedSlots slots={slots} label={`${view.title || view.id || "View"} sections`} />;
      break;
    case "twoColumn":
      body = <TwoColumnSlots slots={slots} />;
      break;
    case "grid":
      body = <GridRegions grid={grid!} />;
      break;
    case "list":
    case "stacked":
    default:
      // list + stacked both render slots in order; a list view is just a
      // single-content-slot stack. Structural gap (kit-neutral) so stacked detail
      // panels (header / sections / related tables) don't butt together — parity
      // with the inline-styled twoColumn / tabbed branches.
      body = (
        <div className="mer-stack" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--mer-space-6, 24px)" }}>
          {slots.map((s) => (
            <SlotView key={s.id} slot={s} />
          ))}
        </div>
      );
  }

  // Header shows non-row actions; ROW actions go per-row in the table (below).
  const selectedActions = normalizeViewActions(view);
  const headerActions = selectedActions.filter(a => a.affordance.placement !== ActionPlacement.ROW);
  const rowActions = selectedActions.filter(a => a.affordance.placement === ActionPlacement.ROW);

  const rendered = (
    <div className="mer-view" data-view={view.id} data-kind={view.kind}
      style={{ ...kit.themeToStyle?.(theme), minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
      {/* Lay the header out as a row (title left, header-row slots + actions/kebab
          right) — kit-neutral inline style, matching the two-column/tabbed branches,
          so consumers don't have to style `mer-view-header` themselves (else title
          + actions stack). */}
      <header
        className="mer-view-header"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--mer-space-4, 16px)", flexWrap: "wrap", marginBottom: "var(--mer-space-4, 16px)" }}
      >
        <h2 className="mer-view-title" style={{ margin: 0, ...referenceHeadingStyle(theme) }}>
          {view.title}
        </h2>
        {/* Placement.header_row slots ride the header row between the title and the
            actions. Rendered through SlotView like any other slot, so panel dispatch,
            data-slot/data-role and slot actions behave identically — only the
            position differs. `margin-left: auto` keeps them grouped with the actions
            on the right when the header wraps. */}
        {headerRowSlots.length > 0 ? (
          <div
            className="mer-view-header-slots"
            style={{ display: "flex", alignItems: "center", gap: "var(--mer-space-3, 12px)", flexWrap: "wrap", marginLeft: "auto" }}
          >
            {headerRowSlots.map((s) => (
              <SlotView key={s.id} slot={s} />
            ))}
          </div>
        ) : null}
        <ActionsView actions={(view.affordances?.items ?? []).filter(a => a.placement !== ActionPlacement.ROW)} normalizedActions={headerActions} />
      </header>
      {body}
    </div>
  );

  // Provide the per-row actions + the view subject to the kit's table (so no-call
  // actions can reach the host's onAction with the entity type), and the SSR seed
  // to the table hooks (no-op when undefined).
  const withRowActions = (
    <MeridianSelectionContext.Provider value={scope}>
      <MeridianViewContext.Provider value={{ subjectKind: view.subjectKind, subjectId: view.subjectId }}>
        <MeridianRowActionsContext.Provider value={(view.affordances?.items ?? []).filter(a => a.placement === ActionPlacement.ROW)}>
          <MeridianNormalizedRowActionsContext.Provider value={rowActions}>
          {rendered}
          </MeridianNormalizedRowActionsContext.Provider>
        </MeridianRowActionsContext.Provider>
      </MeridianViewContext.Provider>
    </MeridianSelectionContext.Provider>
  );
  return initialData ? (
    <MeridianInitialDataContext.Provider value={initialData}>
      {withRowActions}
    </MeridianInitialDataContext.Provider>
  ) : (
    withRowActions
  );
}

function TabbedSlots({ slots, label }: { slots: Slot[]; label: string }): ReactNode {
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(0);
  const id = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Partition: ONLY slots carrying a `tab_label` are tabs. Everything else is a
  // REGION — a normal section rendered ABOVE the strip in `position` order, which
  // is where a detail view's header and summary cards belong. Without this split
  // every slot became a tab, so the header card sat behind a tab labeled "header"
  // and the page had no header at all.
  //
  // `slots` arrives position-sorted and Array#sort is stable, so tabs sharing a
  // tab_position keep their relative position order.
  const tabs = [...slots].filter(isTab).sort(byTabPosition);
  const regions = slots.filter((s) => !isTab(s));
  // Clamp: the tab set is descriptor-derived and can shrink under the retained
  // `active` index (a descriptor swap), which would otherwise render an empty
  // body. -1 ⇒ no tabs at all (regions still render; the strip does not).
  const activeIndex = tabs.length > 0 ? Math.min(active, tabs.length - 1) : -1;
  const focusIndex = tabs.length > 0 ? Math.min(focused, tabs.length - 1) : -1;

  return (
    <div className="mer-tabs">
      {regions.length > 0 ? (
        // Same kit-neutral structural gap as the `.mer-stack` branch — regions are
        // a stack that happens to sit above a tab strip.
        <div className="mer-tab-regions" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--mer-space-6, 24px)", marginBottom: "var(--mer-space-6, 24px)" }}>
          {regions.map((s) => (
            <SlotView key={s.id} slot={s} />
          ))}
        </div>
      ) : null}
      {tabs.length > 0 ? (
        <>
          <div
            className="mer-tabstrip"
            role="tablist"
            aria-label={label}
            onBlur={(event) => {
              // Reenter through the selected tab, not a previously explored tab.
              if (!event.currentTarget.contains(event.relatedTarget)) setFocused(activeIndex);
            }}
            // Structural + affordance styling (kit-neutral). Colors read the --mer-*
            // theme vars a kit exposes (MeridianMuiProvider / htmlKit set these),
            // falling back to sensible defaults so tabs look like tabs in any kit.
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "var(--mer-space-1, 4px)",
              borderBottom: "1px solid var(--mer-border, #e0e0e0)",
              marginBottom: "var(--mer-space-4, 16px)",
            }}
          >
            {tabs.map((s, i) => {
              const isActive = i === activeIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${i}`}
                  aria-controls={`${id}-panel-${i}`}
                  aria-selected={isActive}
                  tabIndex={i === focusIndex ? 0 : -1}
                  ref={(element) => { tabRefs.current[i] = element; }}
                  className={isActive ? "mer-tab active" : "mer-tab"}
                  onFocus={() => setFocused(i)}
                  onClick={() => { setActive(i); setFocused(i); }}
                  onKeyDown={(event) => {
                    if (event.altKey || event.ctrlKey || event.metaKey) return;
                    let next = i;
                    if (event.key === "ArrowRight") next = (i + 1) % tabs.length;
                    else if (event.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
                    else if (event.key === "Home") next = 0;
                    else if (event.key === "End") next = tabs.length - 1;
                    else return;
                    event.preventDefault();
                    // Manual activation: navigation must not mount/fetch a panel
                    // until Enter, Space, or click activates its native button.
                    tabRefs.current[next]?.focus();
                  }}
                  style={{
                    appearance: "none",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    padding: "var(--mer-space-2, 8px) var(--mer-space-3-5, 14px)",
                    fontSize: 14,
                    fontFamily: "inherit",
                    color: isActive ? "var(--mer-accent, #1976d2)" : "var(--mer-fg, inherit)",
                    fontWeight: isActive ? 600 : 400,
                    borderBottom: isActive
                      ? "2px solid var(--mer-accent, #1976d2)"
                      : "2px solid transparent",
                    marginBottom: "-1px",
                    maxWidth: "100%",
                    overflowWrap: "anywhere",
                  }}
                >
                  {/* isTab guarantees a non-empty tab_label — no title/id fallback.
                      Falling back to `id` is what rendered tabs literally labeled
                      "header" and "plan-year-selector". */}
                  {s.placement?.tabLabel}
                </button>
              );
            })}
          </div>
          {tabs.map((slot, i) => (
            <div key={slot.id} role="tabpanel" id={`${id}-panel-${i}`}
              aria-labelledby={`${id}-tab-${i}`} hidden={i !== activeIndex} tabIndex={0}>
              {i === activeIndex ? <SlotView slot={slot} /> : null}
            </div>
          ))}
        </>
      ) : null}
    </div>
  );
}

function TwoColumnSlots({ slots }: { slots: Slot[] }): ReactNode {
  // Column.COLUMN_SIDEBAR = 2; everything else (main / unspecified) is main.
  const sidebar = slots.filter((s) => s.placement?.column === 2);
  const main = slots.filter((s) => s.placement?.column !== 2);
  // Structural flex (kit-neutral): main + sidebar sit side by side, wrapping to
  // stacked on narrow viewports. Without this the columns would stack always.
  return (
    <div
      className="mer-two-column"
      style={{ display: "flex", gap: "var(--mer-space-6, 24px)", alignItems: "flex-start", flexWrap: "wrap" }}
    >
      <div className="mer-col-main" style={{ flex: "2 1 320px", minWidth: 0 }}>
        {main.map((s) => (
          <SlotView key={s.id} slot={s} />
        ))}
      </div>
      <aside className="mer-col-sidebar" aria-label="Sidebar" style={{ flex: "1 1 240px", minWidth: 0 }}>
        {sidebar.map((s) => (
          <SlotView key={s.id} slot={s} />
        ))}
      </aside>
    </div>
  );
}

// Layout.grid breakpoints. Kit-neutral like the inline styles above, but size
// classes need container queries, which an inline style cannot express, so the
// grid carries this one constant rule set. The descriptor supplies only track
// COUNTS (as custom properties); where a size class begins is decided here.
const GRID_CSS = `
.mer-grid-scope{container:mer-grid / inline-size;min-width:0}
.mer-grid{display:grid;align-items:start;min-width:0;gap:var(--mer-space-6,24px);grid-template-columns:repeat(var(--mer-grid-columns-compact,1),minmax(0,1fr))}
.mer-region{container:mer-region / inline-size;min-width:0;grid-column:span var(--mer-region-span-compact,1)}
.mer-region-body{display:grid;align-items:start;min-width:0;gap:var(--mer-space-6,24px);grid-template-columns:minmax(0,1fr)}
.mer-region-item{min-width:0}
@container mer-grid (min-width:600px){.mer-grid{grid-template-columns:repeat(var(--mer-grid-columns-medium,1),minmax(0,1fr))}.mer-region{grid-column:span var(--mer-region-span-medium,1)}}
@container mer-grid (min-width:960px){.mer-grid{grid-template-columns:repeat(var(--mer-grid-columns-expanded,1),minmax(0,1fr))}.mer-region{grid-column:span var(--mer-region-span-expanded,1)}}
@container mer-region (min-width:480px){.mer-region-body{grid-template-columns:repeat(var(--mer-region-columns-medium,1),minmax(0,1fr))}.mer-region-item{grid-column:span var(--mer-tile-span-medium,1)}}
@container mer-region (min-width:840px){.mer-region-body{grid-template-columns:repeat(var(--mer-region-columns-expanded,1),minmax(0,1fr))}.mer-region-item{grid-column:span var(--mer-tile-span-expanded,1)}}
`;

function sizeClassVars(name: string, values: GridBySizeClass): CSSProperties {
  return { [`${name}-compact`]: values.compact, [`${name}-medium`]: values.medium, [`${name}-expanded`]: values.expanded } as CSSProperties;
}

// Named regions in declared reading order. The element order never changes with
// width, so reading and focus order are the authored order on every size class.
function GridRegions({ grid }: { grid: ResolvedGrid<Slot> }): ReactNode {
  return (
    <div className="mer-grid-scope">
      <style>{GRID_CSS}</style>
      <div className="mer-grid" style={sizeClassVars("--mer-grid-columns", grid.columns)}>
        {grid.regions.map(({ region, span, columns, slots }) => {
          const role = gridRegionRoleToken(region.role);
          // A named <section> is a region landmark; an unnamed group stays a <div>.
          // <nav> and <aside> are always named, by the id when there is no label.
          const Group = role === "navigation" ? "nav" : role === "supporting" ? "aside" : region.label ? "section" : "div";
          return (
            <Group key={region.id} className="mer-region" data-region={region.id} data-region-role={role || undefined}
              aria-label={gridRegionAccessibleName(region)} style={sizeClassVars("--mer-region-span", span)}>
              <div className="mer-region-body"
                style={{ "--mer-region-columns-medium": Math.min(columns, 2), "--mer-region-columns-expanded": columns } as CSSProperties}>
                {slots.map(({ slot, span: tiles }) => (
                  <div key={slot.id} className="mer-region-item"
                    style={{ "--mer-tile-span-medium": Math.min(tiles, 2), "--mer-tile-span-expanded": tiles } as CSSProperties}>
                    <SlotView slot={slot} />
                  </div>
                ))}
              </div>
            </Group>
          );
        })}
      </div>
    </div>
  );
}

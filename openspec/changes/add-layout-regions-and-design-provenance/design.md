## Context

`ViewDescriptor.layout` is a oneof whose arms are messages, so a new arrangement is one new arm plus arm-specific options. `Slot.placement` already carries per-arm hints (`tab_*`, `column`, `header_row`). `LAYOUT_REALIZATION.md` fixes the invariants every arm must keep: slots are never dropped, `position` is the baseline order, `header_row` slots stay with the view header, unknown arms degrade to a position-ordered stack, and layout grants no RPC authority.

## Goals / Non-Goals

**Goals**

- Express a detailed screen: several named regions, side by side when space allows, with tile grids inside a region.
- One authored reading order that every surface keeps: wide browser, narrow browser, 80-column terminal, static transcript.
- Responsive behavior the producer can state without knowing any renderer's units.
- A pointer from a view or panel to its design source that is not tied to one design tool.

**Non-Goals**

- Pixel, breakpoint, gap, alignment or z-order control. Those are style and stay in `Theme` and the renderer.
- Row tracks, explicit cell coordinates, overlapping regions, or responsive reordering.
- Collapsible, resizable or draggable regions.
- Rendering or dereferencing provenance. It is metadata for tooling.
- A SwiftUI composed-view host.

## Decisions

### A `grid` arm with named regions

```proto
message GridLayout {
  repeated Region regions = 1;        // reading order
  uint32 columns = 2;                 // equal tracks at the widest size class
  repeated ResponsiveRule rules = 3;  // per size class
}
message Region {
  string id = 1;
  string label = 2;
  RegionRole role = 3;     // MAIN | NAVIGATION | SUPPORTING | SUMMARY
  uint32 column_span = 4;  // tracks; 0 = full row
  uint32 columns = 5;      // inner tracks for this region's slots; 0/1 = stack
}
message ResponsiveRule {
  SizeClass size_class = 1;      // COMPACT | MEDIUM | EXPANDED
  uint32 columns = 2;            // 0 = inherit
  repeated RegionSpan spans = 3; // per-region span override
}
```

`Placement` gains `region` (a region ID) and `column_span` (tracks inside the region's inner grid).

Regions are placed by auto-flow in declared order: each takes `column_span` tracks and wraps to a new row when the row is full. There are no row or cell coordinates. This is enough for header-over-body, body-plus-rail, three-up and dashboard screens, and it has exactly one linearization: the declared order. Explicit coordinates were rejected because they give a second ordering that can disagree with reading order, which is the failure the existing realization contract exists to prevent.

### Semantics on the wire, style in the renderer

Track counts and spans are relative proportions. `RegionRole` names what a region is for, which a renderer maps to a platform landmark (`nav`, `aside`, a labeled group). `SizeClass` names an available-space class. Each renderer or theme decides where its classes begin: a browser uses width breakpoints from its stylesheet, a terminal uses column counts, a static transcript is always compact. Nothing on the wire names a unit.

### Responsive resolution

For a size class, use its rule if one exists. Otherwise COMPACT resolves to one column, and MEDIUM and EXPANDED resolve to the base `columns` and spans. A span larger than the resolved column count clamps to it. Rules never reorder regions. A renderer may always linearize further when tracks would not stay legible; it may never drop a region or slot.

### Fallbacks keep every slot

- A slot whose `region` is empty or names no declared region goes to the first MAIN region, else to the first region.
- A duplicate region ID keeps the first declaration.
- A region with no slots is not drawn.
- A grid with no regions is a position-ordered stack.
- `header_row` keeps its existing meaning. `tab_label` and `column` are ignored by this arm.

### Nesting

A slot may already hold a `sub_view` with its own layout. A nested grid is a `sub_view` whose layout is `grid`. Existing depth and node budgets apply unchanged, so no new recursion limit is needed. Regions do not contain regions.

### Tag choice

The new arm takes tag 6. Tag 5 is what `conformance/layout/unknown.view.binpb` uses to prove unknown-arm degradation, and the fuzz and corpus tests assert those bytes. Assigning 5 would silently turn that fixture into an empty grid. Tag 5 is reserved instead, so the fixture keeps both its bytes and its meaning.

### Provenance

```proto
message DesignProvenance {
  string source_kind = 1;  // open lowercase token, e.g. "figma", "penpot", "sketch"
  string file_key = 2;
  string node_id = 3;
  string version = 4;
}
```

`source_kind` is an open string, not an enum, so a new design tool needs no schema change and the schema names no vendor. There is no URL field: building a link is the host's job, and a URL on the wire would be a navigation target that rendering must not follow. Renderers ignore the message. It changes no layout, admission, request or visible text.

`PanelDescriptor.provenance` takes tag 50 so it stays clear of the `body` oneof's contiguous arm range. Tag 100 is reserved for the same reason as `Layout` tag 5: renderer conformance tests send it as the unknown-body-arm probe.

### Coverage

`coverage.json` gains a `layout` modality over `Layout.mode`. Layout is consumed by renderers of other modalities, so the catalog's modality contract gains a `renderers` list naming the modalities whose renderers must declare a cell. Both gates read it. Every catalog renderer gets a cell for all five arms; cells for the four existing arms restate the audit in `LAYOUT_REALIZATION.md`.

## Risks / Trade-offs

- A grid on an old renderer degrades to a position-ordered stack: region labels and grouping are lost, content is not. Producers that need the grouping on old renderers should order `position` to match reading order.
- Auto-flow cannot express every design. Screens that need exact cell placement remain adhoc panels.
- Adding a required corpus case means every corpus consumer must realize the arm or fail. That is intended, and is why the shared React tier is updated with the web-components renderer.
- Provenance may expose a design file key to anyone who can read the descriptor. Producers should omit it where that is not acceptable.

## Why

`Layout.mode` has four arms: list, stacked, tabbed and two-column. A detailed application screen (a summary strip above a main region with a supporting rail, a tile grid of metrics, a navigation column) cannot be expressed with them, so producers fall back to ad hoc panels that no renderer can degrade, reflow or verify.

Descriptors also carry no pointer back to the design they were built from. A reviewer comparing a rendered view with its design, or a tool regenerating a descriptor after a design changes, has to keep that mapping out of band.

## What Changes

- Add a fifth `Layout.mode` arm, `grid`: named regions in reading order on a relative column-track grid, per-size-class responsive rules, an optional inner tile grid per region, and slot placement by region ID. Nesting reuses `Slot.sub_view`.
- Add `DesignProvenance` (source kind, file key, node ID, optional version) as an optional field on `ViewDescriptor` and `PanelDescriptor`.
- Keep the semantic/style separation: the wire carries track counts, spans, roles and size classes. It carries no pixels, breakpoints, gaps, colors or fonts. Renderers and themes own those.
- Declare layout realization per renderer in `conformance/coverage.json` and have the coverage and renderer-catalog gates check it against `Layout.mode`.
- All changes are wire- and JSON-additive. No tag is renumbered or reused. `Layout` tag 5 and `PanelDescriptor` tag 100 stay unassigned and become reserved, because conformance tests use them as unknown-arm probes.

## Capabilities

### New Capabilities

- `view-layout-regions` — Region/grid layout for composed views, its responsive and degradation contract, and declared per-renderer coverage.
- `design-provenance` — Passive design-source metadata on views and panels.

### Modified Capabilities

None.

## Impact

- `schemas/proto/interaction.proto`, the committed descriptor set, generated TypeScript/Rust/Swift bindings.
- The shared layout corpus (`schemas/conformance/layout`) gains grid cases; every corpus consumer runs them.
- Renderers: web-components, the shared React composition tier (HTML, shadcn, MUI kits), the TUI composed host and the static text projection render the new arm. SwiftUI has no composed-view host and declares the arm missing.
- Generated Rust struct literals for `ViewDescriptor`, `PanelDescriptor`, `Placement` and `Layout` need `..Default::default()` or the new fields. This is the same source-level caveat as earlier additive fields.
- Docs: `LAYOUT_REALIZATION.md`, `DESIGN_LANGUAGE.md`, `conformance/README.md`, `CHANGELOG.md`.

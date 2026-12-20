## 1. Schema

- [ ] 1.1 Add `GridLayout`, `Region`, `RegionRole`, `SizeClass`, `ResponsiveRule`, `RegionSpan`, `Placement.region` / `column_span`, and reserve the unknown-arm probe tags (`Layout` 5, `PanelDescriptor` 100).
- [ ] 1.2 Add `DesignProvenance` and the `provenance` fields on `ViewDescriptor` and `PanelDescriptor`.
- [ ] 1.3 Regenerate the committed descriptor set and the design vocabulary inventory.

## 2. Conformance

- [ ] 2.1 Add grid, responsive, nested and provenance cases to the shared layout corpus without changing existing fixture bytes.
- [ ] 2.2 Declare `Layout.mode` coverage for every catalog renderer and extend the coverage and renderer-catalog gates.

## 3. Renderers

- [ ] 3.1 Static text projection and TUI composed host: labeled regions in reading order.
- [ ] 3.2 Web-components: region grid with size-class reflow.
- [ ] 3.3 Shared React composition tier (HTML, shadcn, MUI kits): region grid with size-class reflow.
- [ ] 3.4 Declare SwiftUI, conversation and launchpad cells honestly.

## 4. Documentation

- [ ] 4.1 Update `LAYOUT_REALIZATION.md`, `DESIGN_LANGUAGE.md`, `conformance/README.md` and `CHANGELOG.md`.

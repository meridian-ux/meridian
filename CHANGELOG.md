# Change summary

## Unreleased — 1.0.0-rc.1 candidate

This unreleased major-1 source line uses `1.0.0-rc.1` metadata and the canonical
Affordance removal contract. Required node CI explicitly selects the reviewed
major-1 FILE reference; both old-line FILE rejections remain required evidence.
This is not a tag, registry publication or deployment announcement. The prior
`1.0.0-alpha.1` preparation supplied validation evidence without an alpha release.
The preceding public source and seven-npm/three-crate rehearsal set had
detached-consumer and extracted-archive verification under the historical npm
names. The `@meridian-ux` namespace candidate requires fresh artifacts and
consumer verification; prior archive checksums do not transfer. The actual tagged
release must still produce and verify its own artifacts before a separately
approved publication. Published 0.x artifacts remain distinct from this line.
The roadmap's completed work and remaining issue criteria remain authoritative
in [ROADMAP.md](ROADMAP.md).

### Intentional breaking changes at the major-1 boundary

- Move the seven first-party npm packages from `@savvifi/meridian-*` to
  `@meridian-ux/{proto-ts,schemas,web-react,mui-kit,chat,launchpad,web}`.
  Update dependency keys and import specifiers together. Historical packages
  remain available under their existing contracts; no aliases, deprecations or
  publications are performed by this source change. All seven new npm names
  and the three crates need separately approved initial publication. See the
  [namespace migration](DISTRIBUTION.md#npm-namespace-migration-for-v1).
- Use one canonical `Affordance.invoke` vocabulary across rows, headers,
  palette commands, chat and forms: RPC, navigation, inline panel, view, URI,
  command and copy. Placement, tone and emphasis remain independent of intent
  and host permission.
- Remove and reserve nine legacy field names and tags: `Affordance.style`,
  four old Command invocation fields, `FormPanel.submit`, and the old Action
  collections on TablePanel, ViewDescriptor and Slot. Remove the empty
  `Command.action` oneof, messages Action/RowAction/OpenPanel and enum
  AffordanceStyle. See the exact [removal inventory](schemas/migration/REMOVAL.md).
  Canonical ConnectTarget actions, ActionPanel and unrelated ResourceAction are
  not retired merely because their names contain “action.”
- Preserve surviving protobuf module import facades, not removed generated
  APIs or descriptor-file ownership. Java holders, Rust recursive types,
  generated exports and stored descriptor consumers need deliberate migration.
  Old binary unknown-field preservation is not policy compatibility; strict
  new JSON rejects removed field names.
- Require explicit host capabilities, current target admission and consent.
  Bare semantic IDs, deep-link metadata and legacy callbacks cannot recover an
  invocation after canonical intent is absent, empty or denied. Opening or
  rendering a request form does not submit it; mutations use actual request
  views and explicit submit controls.

- Region grid layout and design provenance are wire- and JSON-additive but
  source-breaking for generated code:
  - Rust `layout::Mode` and `Layout` are no longer `Copy`, because the new
    `grid` arm owns a list. Code that copied a `Layout` or `Mode` out of a
    reference must `.clone()` it or borrow it (`as_ref()`, `&`).
  - Exhaustive struct literals for `ViewDescriptor`, `PanelDescriptor` and
    `Placement` need the new fields (`provenance` on the descriptors, `region`
    and `column_span` on `Placement`) or `..Default::default()`.
  - Exhaustive matches on `Layout.mode` need a `grid` arm or a default arm:
    Rust `match` on `layout::Mode`, and TypeScript `switch` statements on
    `mode.case` that end in a `never` check. Drawing `grid` as a stack keeps
    the old behavior.

### Wire-additive: region grid layout and design provenance

- `Layout.mode` gains a fifth arm, `grid`: named regions in reading order on a
  relative column-track grid, per-size-class rules, an optional tile grid per
  region, and `Placement.region` / `Placement.column_span`. The wire carries
  track counts, spans, roles and size classes, never lengths or breakpoints.
  See the [region grid contract](schemas/LAYOUT_REALIZATION.md#region-grid).
- `DesignProvenance` (`source_kind`, `file_key`, `node_id`, `version`) is an
  optional field on `ViewDescriptor` (tag 11) and `PanelDescriptor` (tag 50).
  It is passive metadata: no renderer displays or follows it.
- Wire- and JSON-additive. No tag is renumbered or reused, and no existing
  conformance fixture changed. `Layout` tag 5 and `PanelDescriptor` tag 100 are
  now reserved because conformance tests send them as unknown-arm probes. A
  reader without the `grid` arm draws a position-ordered stack.
- Web-components, the shared React composition tier (HTML, shadcn and MUI
  kits), the TUI composed host and the static text projection realize `grid`.
  The TUI and static projection linearize to labeled regions. SwiftUI has no
  composed-view host and declares every layout arm `missing`.
- `conformance/coverage.json` now declares `Layout.mode` realization for every
  catalog renderer; the coverage and renderer-catalog gates enforce it.
- The source-breaking effects on generated code are listed with migration
  notes under the breaking changes above.

### Contract and verification notes

- Web components: every `PanelDescriptor.body` kind is a registered custom
  element (`m-table-panel`, `m-form-panel`, …, plus the generic `m-panel`),
  with `m-view`, slot-only layout elements, `m-host` and `m-theme`. Descriptors
  pass as a property or a base64 protobuf attribute. `@meridian-ux/web/server`
  renders panels and views to markup with declarative shadow DOM layouts that
  is usable with script disabled. The DOM structure of `mount()` and
  `renderView` changes; see the behavior changes below.
- Native and browser-WASM text/masked form validation use the same
  [Rust Unicode regex contract](schemas/FORM_PATTERNS.md). Lookaround and
  backreferences require pattern migration, not a JavaScript fallback.
- Frozen old-reader compatibility checks and actual-removal generated-language
  checks remain separate. Both existing FILE references intentionally reject
  the breaking candidate; neither is silently replaced or downgraded to WIRE.
- The explicit initial removal-line rehearsal checks the complete audited image,
  exact initial cutover, surviving ownership moves and both old-line rejection
  reports before FILE-checking the candidate reference. Running the rehearsal
  grants no release, publication or deployment authority.
- The Studio catalog is regenerated through real installed module compositions
  with strict decoding and the maintained inventory. Its
  [provenance and verification limits](packages/mui-kit/harness/STUDIO-CATALOG.md)
  do not imply every external operation is implemented or admitted.
- SwiftUI remains the documented preview. Its existing tests are required;
  unverified native coverage is explicit, not promoted to full parity.

### Behavior changes in the web renderer

- `mount()` is now a wrapper over the custom elements. The rendered panel sits
  one element below the container, inside the panel's element, not directly in
  it. The container keeps `data-panel` and `data-panel-shape`. Selectors such as
  `container > .meridian-uiview-header` need a descendant combinator or must
  start from the panel element.
- `renderView` uses layout elements (`m-layout-*`) and panel elements
  (`m-table-panel`, …) where it used anonymous `div`s. Class names are
  unchanged, so class selectors keep working; selectors that name `div` or
  count child levels need updating.

### Distribution and remaining release gates

Preparation supports all seven npm packages, including web-components, and three
Rust crate archives. Separately gated bootstrap covers the four new registry
names; resume skips only registry versions whose actual bytes match the verified
artifacts. No live authentication or upload is implied by a passing rehearsal. See
[DISTRIBUTION.md](DISTRIBUTION.md) for detached verification and
[API_STABILITY.md](API_STABILITY.md) for chat/launchpad API boundaries.
No npm/crates.io upload, registry change, image/chart publication, tag or
deployment is announced by this summary.

Version producers, locks and generated manifests agree on 1.0.0. Before a
versioned release, verify registry ownership and trust, configure the approved
release protections, resolve supported-consumer delivery and private integration
approval, and verify the selected FILE policy and exact artifacts on the tagged
release line. Public canonical-contract integration and its rehearsal do not
authorize these remaining steps.
External application rollout, including Aion, does not gate Meridian's release.
Live roadmap automation, production consumer cutover, publication and deployment
remain separately approval-gated.

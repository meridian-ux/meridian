# Layout realization across modalities

This is the layout contract for roadmap #53. It describes how the
[`Layout.mode`](proto/interaction.proto) arms preserve composition as space and
interaction change. The four original arms (`list`, `stacked`, `tabbed`,
`two_column`) needed no schema fields; the `grid` arm and its region vocabulary
are specified in [Region grid](#region-grid) below. The realization table is required
behavior; the implementation audit below is evidence of current support, not an
assertion that every renderer already satisfies it. Panel-level coverage alone
does not prove composed-view support.

## Shared invariants

- A slot retains its identity, title, content, and action meaning when its
  arrangement changes. Do not silently drop a sidebar, an inactive tab's label,
  an unsupported panel, or a nested view.
- Stable `position` order is the baseline; ties retain descriptor order. In
  `two_column`, partition main/sidebar first and retain that order within each
  group. Unspecified or unknown columns belong to main.
- `header_row` slots belong with the view header before the layout body. On a
  narrow surface, they may wrap below the title; wrapping must not hide controls
  or change their bindings.
- In `tabbed`, a nonempty `tab_label` identifies a tab. Other body slots are
  persistent regions above the selector. Order tabs by `tab_position`, then
  baseline order. Slot roles are advisory, not an alternate tab predicate.
- Unset or unknown layout modes degrade to a position-ordered stack. A `list`
  normally has one content slot, but extra authored slots must remain visible.
- Layout does not grant RPC authority. Preserve host admission, selection gates,
  and raw request bindings. A closed selection gate retains its authored
  placeholder; changing tabs is not consent to invoke a mutation.
- Scope gates follow the established browser contract: missing, null, false,
  zero, and empty-string selections keep the gate closed. This is distinct from
  raw row/form bindings, which preserve those values without coercion.

## Required realization table

The browser column applies to web-components and the shared React composition
tier used with HTML, shadcn, and MUI kits. Native cells define the target contract;
they are not claims about complete SwiftUI composition. The implementation audit
below distinguishes the TUI's composed host from extracted-panel proof.

Release scope: SwiftUI remains a preview. Its column is a future realization
target, not a v1 release gate. Existing preview tests still apply, and its
unverified coverage must not be promoted without evidence. The stable TUI and
browser tiers retain their composed-layout acceptance requirements.

| Layout | Browser, wide | Browser, narrow | TUI, including 80 columns | SwiftUI / compact touch surface | Conversation or static text |
|---|---|---|---|---|---|
| `list` | One content region; retain extra slots in baseline order. | Same vertical sequence; preserve labels and usable controls. | One vertical sequence with visible section labels and the panel's native interaction. | One scrollable sequence; extra slots remain reachable. | Labeled sections in baseline order; preserve action labels and destinations as text when interaction is unavailable. |
| `stacked` | Vertical sections in baseline order. | Same sequence, with wrapping instead of horizontal clipping. | Vertical sections; scrolling or explicit section navigation keeps every section reachable. | Vertical sections with native scrolling. | Labeled sections in baseline order. |
| `tabbed` | Persistent regions, then labeled selector and selected panel. | Keep every selector label reachable by wrapping, scrolling, or a native section selector; retain selection and persistent regions. | Persistent regions plus a labeled, keyboard-operable section selector. If the host cannot select sections, expand labeled sections in tab order rather than omit them. | Native tabs or a section selector that preserves authored labels, order, and selected content. No requirement to squeeze all labels into one row. | Expand all tabs as labeled sections in tab order after persistent regions; never emit only the first tab. |
| `two_column` | Main plus sidebar when both remain legible. | Stack main, then a labeled sidebar; retain order within each group. | At 80 columns use main followed by a labeled sidebar, not two clipped columns. Wider terminals may use columns only while both remain usable. | Compact width stacks main then sidebar; a wider split presentation may retain both columns. | Main sections followed by a labeled sidebar group. |

| `grid` | Named regions on the authored column tracks, in declared order. A region's slots may form a tile grid. | One column: every region full width, in declared order, with its accessible name. Intermediate widths use the MEDIUM rule when one is declared. | Labeled region groups in declared order at every width; no side-by-side tracks. | Compact width stacks regions in declared order; a wider presentation may use tracks. | A `Region:` heading per non-empty region in declared order, followed by its sections. |

An interactive renderer may keep inactive tab bodies unmounted; it must preserve
the selector's labels and make every body reachable. A static rendering must
expand them instead. A change to the tab set must leave a valid selection or a
visible empty state, not an out-of-range blank panel. Empty views still retain
their view identity/title and any admitted header actions.

Interactive selectors must expose selection and panel association to their
platform's accessibility system. Browser tab selectors need a named tablist,
associated tabs/panels, and keyboard access to every tab without requiring a
pointer. Terminal selectors must document their keys. Responsive reflow must
retain meaningful reading and focus order. These are acceptance requirements,
not evidence that role attributes alone establish accessibility.

The shared React selector uses manual activation: Left/Right wrap focus,
Home/End reach the first/last tab, and Enter/Space or click selects the panel.
Up/Down retain page scrolling. Only the selected body mounts, so browsing labels
does not fetch inactive content; hidden panel containers retain valid
`aria-controls` targets. Labels wrap at compact widths without changing order.
This follows the [WAI tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
for panels whose activation may load data.

## Region grid

`Layout.grid` arranges a view as named regions on a relative column-track grid.
It is how a detailed screen (a summary strip over a main region with a
supporting rail, a tile grid of metrics, a navigation column) is expressed
without an adhoc panel.

**What is on the wire.** A `GridLayout` has `regions` in reading order, a
`columns` track count, and `rules` per `SizeClass`. A `Region` has an `id`, a
`label`, a `RegionRole` (main, navigation, supporting, summary), a `column_span`
(0 means the full row), and `columns` for an inner tile grid. A slot joins a
region through `Placement.region` and may span several tiles through
`Placement.column_span`.

**What is not on the wire.** No length, breakpoint, gap, alignment, row
coordinate, color, or font. Track counts and spans are proportions. A size class
names an amount of room; each renderer or theme decides where its classes begin.
The reference browser renderers use container queries in their own stylesheets,
so a grid nested in a narrow region reflows to the room it has, not to the
viewport. A terminal and a static transcript are always compact.

**Order.** Regions auto-flow in declared order, each taking its span and
wrapping when a row is full. There are no cell coordinates, so declared order is
the only order: reading order, focus order, and the linearization. Responsive
rules change how many tracks a region spans. They never reorder or drop one.

**Resolution per size class.** Use the first rule declared for the size class.
With no rule, COMPACT is one column and MEDIUM / EXPANDED use `columns` and each
region's own span. A rule's `columns` of 0 inherits `GridLayout.columns`. A span
of 0 is the full row, and a span larger than the resolved column count clamps to
it. Rules for an unspecified or unknown size class, and spans naming an
undeclared region, are ignored.

**Nothing is dropped.**

- A slot whose `region` is empty or undeclared is drawn in the first MAIN
  region, or in the first region when none is MAIN.
- A duplicate region id keeps the first declaration.
- A region with no slots is not drawn, so no empty landmark appears.
- A grid with no regions is a position-ordered stack.
- `header_row` keeps its meaning. `tab_label` and `column` are ignored here.
- A reader without this arm draws a position-ordered stack: grouping and region
  labels are lost, content is not.

**Regions as landmarks.** `label` is the region's accessible name on every
surface and its visible heading on text surfaces. Browser renderers map
NAVIGATION to `nav`, SUPPORTING to `aside`, and any other labeled region to a
named `section`; an unlabeled MAIN, SUMMARY, or unspecified region is a plain
group. A `nav` or `aside` is always a landmark, so it is always named: an
unlabeled NAVIGATION or SUPPORTING region takes its `id` as the accessible name
(`gridRegionAccessibleName`). Authors should still set `label` on these
regions, since an id is rarely good spoken copy. The view's host page owns the
single `main` landmark, so MAIN does not become one.

**Nesting.** A slot in a region may hold a `sub_view` with any layout, including
another grid. The existing depth and node budgets apply unchanged. Regions do
not contain regions.

**Design provenance.** `ViewDescriptor.provenance` and
`PanelDescriptor.provenance` point back to a design source (an open
`source_kind` token, `file_key`, `node_id`, optional `version`). They are passive
metadata. A view renders identically with or without them, and the corpus
asserts that none of their values reach text, markup, or attributes.

Per-renderer status for every arm is declared in the `layout` modality of
[`conformance/coverage.json`](conformance/coverage.json) and enforced by the
coverage and renderer-catalog gates.

## Current implementation audit

| Surface | Source evidence | Verified support and remaining gap |
|---|---|---|
| Shared React composition (HTML, shadcn, MUI) | [`ViewRenderer`, `TabbedSlots`, `TwoColumnSlots`](../packages/web-react/src/view_renderer.tsx); [view tests](../packages/web-react/tests/view.test.ts); [tab interaction tests](../packages/web-react/tests/view_tabs.test.ts) | List/stacked ordering, header-row partition, labeled tabs versus persistent regions, selection clamping, and wrapping main/sidebar are implemented. Two-column flex bases are 320px main / 240px sidebar with a 24px gap; these are current implementation details, not cross-modality units. Tabs provide manual keyboard activation, roving focus, unique tab/panel associations, and wrapping labels. The shared binary corpus has real Chrome geometry, keyboard, association, and resize-retention proof across all three kits at 320/1100px. Separate stateful-panel and actual Conversation host tests verify representative overflow and rich integration, as described below; they do not prove every interaction or host skin. `grid` draws landmark regions in declared order with track counts as custom properties and container-query size classes carried by one constant rule set. |
| Web-components composition | [`renderView`, `disposeView`](../packages/web/src/uiview/view_renderer.ts); [view tests](../packages/web/tests/view_renderer.test.ts); [actual-WASM composition tests](../packages/web/tests/conformance_wasm.test.ts); [Chrome tests](../packages/mui-kit/tests_browser/web_components.js) | Header partition, explicit/persistent tab regions, manual activation, unique associations, and active-only mounting are implemented. Static/repeated nested views preserve host seams; repeated rows bind no-populate record/form/table content and raw submissions. Closed selection gates retain placeholders/labels without reads; the host rerenders with updated selection context. Recursive disposal invalidates obsolete work. Cycles/depth/expansion are bounded. Actual Chrome verifies long-label/manual keyboard behavior at 320px and 1100px columns reflowing main-then-sidebar at 320px. The shared binary corpus has real Chrome section/tab/sidebar geometry and keyboard/reflow proof alongside the native host; separate stateful-panel geometry verifies representative empty/typical/overflow states. Framework-free conversation uses the passive projection below, not the React rich-host adapter. `grid` draws landmark regions in declared order; `meridian.css` owns the container-query size classes, and without that stylesheet the regions stack in reading order. |
| TUI composed host and transcript | [`ViewHost`](../crates/tui/rust/tui/src/view.rs); [whole-view tests](../crates/tui/rust/tui/tests/view_composition.rs); [conversation view arm](../crates/tui/rust/tui/src/conversation.rs) | The composed host renders real PanelView widgets in scrollable labeled sections. All four modes, header partition, stable ties, main-then-sidebar ordering at 80/140 columns, manual tab navigation, persistent regions, nested/repeated ambient records, selection gates, and host-owned submissions have whole-view buffer/interaction tests. Hidden tabs release streams immediately. Opaque-token callbacks route independently of focus. The offline executable accepts `--view`. The older stateful suite still extracts panels and must not be counted as this proof. The shared binary corpus covers fourteen authored composition/gate cases at 80/140 columns alongside the browser consumers; broader stateful overflow and rich conversation integration remain separate. The transcript now expands `Block.view` through the shared bounded static-text kernel, with wire-decoded ConversationEvent/TestBackend proof over the fourteen fixtures; it does not automatically mount the interactive ViewHost. `grid` linearizes to labeled `Region:` groups in declared order at 80 and 140 columns, in both the composed host and the transcript; tracks and tile grids are not drawn. |
| SwiftUI | [local panel preview](../packages/swiftui/Sources/MeridianUI/MeridianPanel.swift); [renderer catalog](conformance/renderer_catalog.json) | The public monorepo now contains the preview and initial panel view-dump evidence. This panel entrypoint does not implement general ViewDescriptor composition; all four layout realizations remain unverified. “Tabbed on iOS” in the required table is a target contract, not a report of current behavior. `grid` is likewise unrealized and is declared `missing` in `coverage.json`. |
| Conversation React / framework-free HTML | [`BlockView` host callback](../packages/chat/src/render_react.tsx); [HTML renderer](../packages/chat/src/render_html.ts); [static projection tests](../packages/chat/tests/view_static.test.tsx); [rich-host browser proof](../packages/mui-kit/tests_browser/conversation.cjs) | Both default paths use the bounded shared native/WASM text projection, preserving authored sections, all labeled tabs, sidebar order, and nested templates. All fourteen shared layout fixtures and 427 panel fixtures exercise both paths; canonical SSE upserts exercise the mounted React conversation. This passive fallback performs no data reads or actions and has no host context. React's optional rich host callback still takes precedence. Its separate local HTTP/SSE browser proof covers all three kits; that fixture-owned adapter does not establish arbitrary external hosts or an interactive framework-free callback. The passive projection lists each grid region as a labeled group in declared order. |
| Launchpad | [command palette schema](proto/command_palette.proto) | Commands route to a panel or view; the palette does not own view arrangement. Verify the destination host, not a second layout implementation in the palette. |

The audit table itself adds no waiver. Layout realization is declared per
renderer and per arm in the `layout` modality of `coverage.json`; the panel
matrix and conversation coverage continue to describe their own scopes. In
particular, neither a panel snapshot nor an opaque host callback may be counted
as an implemented layout.

## Acceptance evidence and remaining limits

This audit describes the implementation and test owners in this checkout.
Integration status and release-candidate checks must be verified separately;
listing a passing local proof is not a roadmap issue closure or a merge waiver.

The shared binary layout corpus now lives in `conformance/layout`, authored by
`tools/layout_corpus.py` against the canonical descriptor set. Seventeen cases
exercise all five modes, stable ties/advisory roles, headers, unknown columns,
unset/future layout arms, nested/repeated views, action labels, six gate
states, and three grid cases: regions with responsive rules and tolerated
authoring errors, a grid nested in a grid, and a grid with no regions. HTML, shadcn, MUI, real-WASM web-components, and the native ViewHost consume
the same bytes and expected slot/content order. The native host executes them
at 80/140 columns. The hermetic
[`layout_browser_test`](../packages/mui-kit/tests_browser/layout.cjs) additionally
verifies 136 real-browser mounts: all seventeen cases across HTML, shadcn, MUI,
and actual-WASM web-components at 320/1100px. It checks visible section bounds,
reading order and reachability, labeled sidebar reflow, row-major region and
tile order, one-column grids at 320px, proportional region tracks and a nested
grid confined to its region at 1100px, long wrapped tab labels,
manual keyboard activation/associations, selection/focus across resize, and
read counts without a live transport. CI explicitly runs browser and native
layout proof targets, including if wildcard discovery changes.
These cases do not establish every overflow/interaction state. The separate
[`conversation_browser_test`](../packages/mui-kit/tests_browser/conversation.cjs)
now mounts the actual React Conversation and host callback through a local
canonical HTTP/SSE stream: seventeen layouts, three kits, and 320/1100px produce
102 rich-host mounts. It verifies reading order, reachable sections, sidebar
geometry, manual tab activation and resize retention, same-ID replacements,
replay suppression, mutation denial/admission, and late-read isolation. This
host-owned adapter does not establish arbitrary external host integrations or
every live snapshot/submission/overflow state. Passive transcript expansion is separately
verified using the same seventeen descriptors through HTML/React and canonical
wire-decoded native ConversationEvents drawn by TestBackend. It does not prove
arbitrary callback integrations, snapshot binding, or live host behavior.

The separate
[`stateful_geometry_test`](../packages/mui-kit/tests_browser/stateful_geometry.cjs)
verifies all 23 panel arms in empty, typical, and overflow states across four
browser realizations at 320/1100px: 552 mounts. Four complete renderer shards
retain every state and width with unchanged per-case deadlines. Existing
computed accessibility verification compares 1,708 trees without recording new
goldens. These are representative initial-state proofs using the repository's
base stylesheet and MUI styles, not every interaction, live PTY, arbitrary host
skin, or composed submission. Bounded local scrolling remains valid.

Retain the following verification requirements on the release candidate. Use
the same binary `ViewDescriptor` fixtures across renderer hosts, including
all five modes, shuffled positions/ties, main/sidebar placement, grid regions
and size classes, labeled tabs and unlabeled regions, header-row slots, nested views, and selection gates.

1. Assert every expected slot remains reachable and labels/actions retain their
   meaning; test unset/unknown modes without changing the wire schema.
2. Compare wide and narrow browser layouts using actual rendered geometry and
   focus/navigation behavior, not only class names or static markup.
3. Render a complete native view at 80 columns and a wider viewport; inspect
   buffers and exercise scrolling/section selection. Extracted panel tests do
   not satisfy this step.
4. Before promoting the SwiftUI preview to full parity, verify its real compact/wide
   composed-view behavior, including tab selection. This future promotion is not a
   v1 release gate. Do not infer it from the browser or an advertised preview.
5. Verify composed conversation hosts and static expansion separately, including
   missing host support. An explicit unsupported placeholder is useful gap
   reporting, not full realization.

This specification and its evidence remain subject to review. Renderer changes
must be integrated and required checks must pass before broader #13/v1
acceptance; publishing the table does not close an implementation gap or promote
unverified coverage. The limitations above remain explicit even when these
representative proofs pass.

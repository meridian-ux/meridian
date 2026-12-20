## ADDED Requirements

### Requirement: Region grid layout arm

`Layout.mode` SHALL offer a `grid` arm that declares named regions in reading order, a relative column-track count, and per-size-class responsive rules. A slot SHALL select its region by ID through `Placement.region`.

#### Scenario: A view declares regions and places slots

- **WHEN** a view's layout is `grid` with regions `summary`, `main` and `rail`, and slots name those regions
- **THEN** a renderer SHALL draw each non-empty region as a labeled group containing its slots in stable `position` order
- **AND** the regions SHALL appear in declared order in reading and focus order

#### Scenario: A slot names no declared region

- **WHEN** a slot's `Placement.region` is empty or matches no declared region
- **THEN** the slot SHALL be drawn in the first region whose role is MAIN, or in the first declared region when none is MAIN
- **AND** the slot SHALL NOT be dropped

#### Scenario: A navigation or supporting region has no label

- **WHEN** a region with role NAVIGATION or SUPPORTING has an empty `label`
- **THEN** a browser renderer SHALL still give its `nav` or `aside` landmark an accessible name, the region's `id`
- **AND** two such regions in one view SHALL NOT be unnamed, identical landmarks

#### Scenario: A grid declares no regions

- **WHEN** a `grid` layout has no regions
- **THEN** the renderer SHALL draw the slots as a position-ordered stack

### Requirement: Layout stays semantic

The layout wire contract SHALL carry only relative track counts, spans, region roles and size classes. It SHALL NOT carry lengths, breakpoints, gaps, colors or fonts.

#### Scenario: A renderer chooses its own breakpoints

- **WHEN** two renderers realize the same `grid` view
- **THEN** each SHALL decide from its own theme or platform where COMPACT, MEDIUM and EXPANDED begin
- **AND** both SHALL keep the same region order, labels, roles and slot membership

### Requirement: Responsive rules never drop or reorder content

A renderer SHALL resolve columns and spans per size class, SHALL linearize to declared reading order when tracks cannot stay legible, and SHALL keep every region label and slot reachable at every size.

#### Scenario: Compact width without a rule

- **WHEN** a `grid` view is drawn in a COMPACT size class and declares no COMPACT rule
- **THEN** the regions SHALL be drawn in one column in declared order, each with its label

#### Scenario: A rule overrides a size class

- **WHEN** a rule for MEDIUM sets `columns` and a region span
- **THEN** a renderer in the MEDIUM size class SHALL use those values, clamping a span to the resolved column count

#### Scenario: A static or terminal surface

- **WHEN** a `grid` view is projected to static text or drawn in a terminal
- **THEN** every non-empty region SHALL appear as a labeled group in declared order followed by its slots

### Requirement: Nested layouts compose

A slot inside a `grid` region SHALL be able to hold a nested view with any layout arm, including `grid`, under the existing depth and node limits.

#### Scenario: A grid inside a grid

- **WHEN** a slot in a region holds a `sub_view` whose layout is `grid`
- **THEN** the nested regions SHALL be drawn inside that slot in their own declared order

### Requirement: Compatible addition

The change SHALL be wire- and JSON-additive: no existing field number, name or fixture byte SHALL change, and readers without the arm SHALL degrade it to a position-ordered stack.

#### Scenario: Existing fixtures are regenerated

- **WHEN** the layout corpus generator runs after the schema change
- **THEN** every previously committed fixture file SHALL be byte-identical

### Requirement: Declared layout coverage

`conformance/coverage.json` SHALL declare, for every renderer in `renderer_catalog.json` and every `Layout.mode` arm, whether the renderer realizes it, with a reason for every cell that is not `renders`. The coverage and renderer-catalog gates SHALL fail when an arm or renderer has no cell.

#### Scenario: A layout arm is added without coverage

- **WHEN** `Layout.mode` gains an arm that `coverage.json` does not declare
- **THEN** the coverage gate SHALL fail and name the arm

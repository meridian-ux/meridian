## ADDED Requirements

### Requirement: Design provenance on views and panels

`ViewDescriptor` and `PanelDescriptor` SHALL accept an optional `DesignProvenance` naming a design source kind, a file key and a node ID. The source kind SHALL be an open token so that no design tool is named by the schema.

#### Scenario: A producer records where a view was designed

- **WHEN** a producer sets `provenance` with a source kind, file key and node ID on a view
- **THEN** the values SHALL round-trip unchanged through binary and JSON encodings

#### Scenario: An unknown source kind

- **WHEN** `source_kind` is a token the consumer does not recognize
- **THEN** the consumer SHALL treat the provenance as opaque and SHALL NOT reject the descriptor

### Requirement: Provenance is passive

A renderer SHALL NOT display provenance, follow it, or let it change layout, admission, requests or visible text.

#### Scenario: A descriptor with and without provenance

- **WHEN** the same view is rendered with and without `provenance`
- **THEN** the rendered output and the issued RPC calls SHALL be identical

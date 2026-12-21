## ADDED Requirements

### Requirement: Additive-compatible consumer rehearsal

The consumer rehearsal SHALL admit the current full-module descriptor image using the major-1 FILE maintenance check against the digest-pinned removal reference, and SHALL NOT require whole-image equality with the reviewed removal.

#### Scenario: A FILE-compatible addition is proposed

- **WHEN** current source adds a message, enum, field, file or service without changing a surviving declaration
- **THEN** the rehearsal SHALL pass and SHALL run every language consumer check against the image containing the addition

#### Scenario: A retired name is reused

- **WHEN** current source declares a retired full name under any declaration kind, including a value of a top-level enum or a top-level extension, reuses a retired field name or tag, drops a retirement reservation, or restores the retired `Command.action` oneof
- **THEN** the rehearsal SHALL fail before any consumer check runs

#### Scenario: The surviving contract is broken

- **WHEN** current source deletes, renumbers, retypes or moves a declaration present in the frozen removal reference
- **THEN** the rehearsal SHALL fail with the FILE report

### Requirement: Frozen references stay immutable evidence

The rehearsal SHALL verify the pinned SHA-256 digest of each frozen reference on every run, SHALL require both old release lines to reject the current image with the explicit compatibility exit code, and SHALL NOT rewrite a reference, digest, FILE rule or release-line selector.

#### Scenario: A frozen reference or its digest is altered

- **WHEN** a frozen reference no longer matches its pinned digest
- **THEN** the rehearsal SHALL fail and SHALL NOT fall back to another baseline

#### Scenario: An old release line does not reject

- **WHEN** a comparison against the maintained 0.x or pre-removal additive reference succeeds or fails for an operational reason
- **THEN** the rehearsal SHALL fail rather than count the result as evidence

### Requirement: Exact check on request

The exact whole-image removal check SHALL remain available as an explicitly requested mode and SHALL continue to reject unrelated additions.

#### Scenario: An exact audit is requested

- **WHEN** the `v1-removal-candidate` line is evaluated against an image containing a FILE-compatible addition
- **THEN** it SHALL fail and report that the image differs from the exact reviewed removal

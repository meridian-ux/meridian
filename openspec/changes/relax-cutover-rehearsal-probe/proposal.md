## Why

The consumer rehearsal (`schemas/tools/affordance_removal_probe.mjs`) compiles current source and required the whole descriptor image to equal the digest-pinned pre-removal image with only the reviewed Affordance removals applied. Any schema addition failed it, however compatible, in four CI jobs (`node`, `affordance-java`, `affordance-rust`, `swiftui`). The removal has landed, so that check now blocks ordinary additive evolution that the major-1 FILE maintenance policy, which CI also runs, already accepts.

## What Changes

- The rehearsal admits the current image with the existing `v1-maintenance-proposal` evaluator instead of whole-image equality.
- The frozen references and their SHA-256 digests are not modified.
- The exact whole-image check stays available on request (`compatibility_line.mjs --line v1-removal-candidate`, `affordance_removal.mjs --check`) but is no longer run against current source in CI.
- `schemas/compat/README.md` states what the rehearsal guarantees and what it no longer does.

Guarantees kept:

- Retired full names, field names and tags, their reservations and the retired `Command.action` oneof stay retired.
- The current image is FILE-compatible with the frozen removal reference; breaking the surviving contract fails.
- Both old release lines still reject the image with Buf exit 100; tool failure or unexpected success fails.
- Legacy consumers compile against both historical images and canonical consumers compile against the current image in every language job.

Guarantee given up:

- Current source is no longer proven to be exactly the reviewed removal. FILE-compatible additions pass on ordinary pull-request review without a separate whole-image cutover review, and the image handed to the language consumer checks may contain them.

## Capabilities

### New Capabilities

- `schema-compatibility-rehearsal` — What the cross-language consumer rehearsal accepts and rejects.

### Modified Capabilities

None.

## Impact

`schemas/tools/affordance_removal_probe.mjs` and its tests, the current-source assertion in `schemas/tools/affordance_removal.test.mjs`, `schemas/compat/README.md`, `schemas/migration/REMOVAL.md`, and one step name in `.github/workflows/ci.yml`. No schema, generated binding, frozen reference, digest, `buf.yaml` rule, release-line selector, package version or publication step changes. This change grants no merge, release or publication approval.

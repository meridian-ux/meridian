## 1. Acceptance

- [x] 1.1 Switch the rehearsal used by the `node`, `affordance-java`, `affordance-rust` and `swiftui` jobs from exact equality to the major-1 maintenance check.
- [x] 1.2 Leave every frozen reference and pinned digest unchanged and keep the explicit exact check available on request.
- [x] 1.3 Test that a compatible addition passes, that reuse of a retired name, tag or reservation fails, and that a breaking change fails, at descriptor level and from real `.proto` source.
- [x] 1.4 Document in `schemas/compat/README.md` what the rehearsal guarantees and what it no longer does.
- [ ] 1.5 Owner review of the policy change as its own pull request.

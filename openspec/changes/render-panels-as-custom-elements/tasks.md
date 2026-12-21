## 1. Specification

- [x] 1.1 Describe the element set, naming, descriptor contract, server rendering, and theming.

## 2. Elements

- [x] 2.1 Add the element base class, `<m-host>`, and one element per panel kind.
- [x] 2.2 Rebuild `mount()` as a wrapper over the elements without changing its contract.
- [x] 2.3 Add slot-only layout elements and `<m-view>`.
- [x] 2.4 Add `<m-theme>`.

## 3. Server rendering

- [x] 3.1 Emit panels and views as element markup with declarative shadow DOM layouts.
- [x] 3.2 Emit script-dependent controls disabled and live-connection shapes as placeholders.

## 4. Acceptance

- [x] 4.1 Render every conformance fixture through its element and compare with the committed semantic snapshot.
- [x] 4.2 Test that a server-rendered page is readable and usable with script disabled.
- [ ] 4.3 Reuse server-rendered nodes on upgrade instead of rendering again.

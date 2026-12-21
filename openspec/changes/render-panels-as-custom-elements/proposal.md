## Why

The web output is a renderer function that builds DOM behind `mount(container, descriptor, theme, invoker)`. Only the chat and assistant panels are registered custom elements, so an author cannot place a panel in markup, a server cannot send a page that reads before script loads, and a theme reaches the DOM through a separate imperative call.

## What Changes

- Add a dependency-free element base class and one registered custom element per `PanelDescriptor.body` kind, plus a generic `<m-panel>` that dispatches on the body.
- Define the descriptor-passing contract: a `descriptor` property, or a `descriptor` attribute holding the base64 protobuf binary, with host seams supplied by property or by an enclosing `<m-host>`.
- Add slot-only layout elements whose templates can be sent as declarative shadow DOM, and an `<m-view>` element for a `ViewDescriptor`.
- Add server rendering that emits the same elements with their content, and layouts as declarative shadow DOM.
- Add `<m-theme>`, which scopes a theme to its subtree through custom properties.
- Keep `renderPanel`, `renderView`, and `webComponentsRenderer().mount()` working; `mount()` becomes a thin wrapper over the elements.

## Capabilities

### New Capabilities

- `web-custom-elements` — Element set, naming, descriptor contract, server rendering, and theming for the web-components renderer.

### Modified Capabilities

None.

## Design

### Element set and naming

Every tag starts with `m-`, matching `<m-chat-panel>` and `<m-assistant-panel>`. A panel tag is the body case in kebab case followed by `-panel`:

| Body case | Tag | Body case | Tag |
| --- | --- | --- | --- |
| `table` | `m-table-panel` | `gallery` | `m-gallery-panel` |
| `lro` | `m-lro-panel` | `media` | `m-media-panel` |
| `adhoc` | `m-adhoc-panel` | `steps` | `m-steps-panel` |
| `form` | `m-form-panel` | `llmPrompt` | `m-llm-prompt-panel` |
| `prompt` | `m-prompt-panel` | `chart` | `m-chart-panel` |
| `terminal` | `m-terminal-panel` | `choice` | `m-choice-panel` |
| `grammar` | `m-grammar-panel` | `snippet` | `m-snippet-panel` |
| `stat` | `m-stat-panel` | `action` | `m-action-panel` |
| `stream` | `m-stream-panel` | `copyValue` | `m-copy-value-panel` |
| `detailHeader` | `m-detail-header-panel` | `connectFlow` | `m-connect-flow-panel` |
| `recordCard` | `m-record-card-panel` | `catalog` | `m-catalog-panel` |
| `resourceCards` | `m-resource-cards-panel` | | |

`<m-panel>` accepts any body, including an unset one. `<m-view>` renders a `ViewDescriptor`. `<m-layout-stack>`, `<m-layout-two-column>`, and `<m-layout-tabbed>` are the slot-only layouts. `<m-host>` supplies host seams to its subtree. `<m-theme>` supplies a theme to its subtree.

Panel and view elements render into their own light DOM, so the existing `.meridian-uiview-*` and `mer-*` class contract and `meridian.css` continue to apply. Only layouts own a shadow root.

### Descriptor contract

- The `descriptor` property takes a canonical `PanelDescriptor` message and wins over the attribute.
- The `descriptor` attribute takes the standard base64 encoding of the protobuf binary `PanelDescriptor`. `<m-view>` takes a `ViewDescriptor` the same way through `view`.
- Host seams (`wasm`, `invoker`, `context`, `admission`, and the rest of the render options) are properties only. An element reads them from its own `host` and `invoker` properties, then from the nearest enclosing `<m-host>`.
- An element that lacks a descriptor, a core, or an invoker leaves its existing children in place and renders once they arrive. This is what keeps server-rendered content visible until a host is attached.
- A kind-specific element rejects a descriptor of another kind with a visible error instead of drawing it.
- `managed` marks an element whose owner drives rendering; it neither renders nor releases resources on its own. `mount()` and `<m-view>` use it.

### Server rendering

`renderPanelToString` and `renderViewToString` run the same render functions against a DOM supplied by the server and serialize the result. Populate calls go through the server's invoker, so rows and record fields are in the markup. Layout elements are serialized with a `<template shadowrootmode="open">` child holding the same template the element attaches in the browser.

With script disabled, content, links, media controls, and disclosure widgets work. Controls that need script are emitted disabled, so the page offers no control that silently does nothing. Shapes that hold a live connection (terminal, stream) emit their documented placeholder. A tabbed view emits every tab's section in order.

On upgrade an element renders again from its descriptor. It does not reuse server-rendered nodes.

### Theming

`<m-theme>` takes a `theme` property or a `theme` attribute holding the theme as proto3 JSON, and a `mode` attribute. It sets the `--mer-*` custom properties on itself with `display: contents`, so they inherit through its subtree and across layout shadow boundaries. The server emits the same properties as an inline style on the element. Calling `applyTheme` remains supported.

## Impact

- `packages/web`: new `src/elements/` and `src/server.ts`; `mount()` wraps the elements; `renderView` creates layout and panel elements instead of anonymous `div`s; `theme/web/theme.ts` gains the theme element.
- No proto change. The semantic conformance snapshots do not change.
- A panel mounted through `mount()` is now one element deeper than the container. The container keeps `data-panel` and `data-panel-shape`.

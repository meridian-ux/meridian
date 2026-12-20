## ADDED Requirements

### Requirement: One custom element per panel kind

The web-components renderer SHALL register one custom element for every `PanelDescriptor.body` case it draws, named `m-` plus the body case in kebab case plus `-panel`, and a generic `m-panel` element that accepts any body.

#### Scenario: A conformance fixture renders through its element

- **WHEN** a conformance fixture's descriptor is assigned to the element for its body case
- **THEN** the element SHALL contain the same semantic DOM that `renderPanel` produces for that descriptor
- **AND** the set of panel tags SHALL equal the set of supported body cases

#### Scenario: A descriptor of another kind is assigned

- **WHEN** a kind-specific element receives a descriptor whose body is a different case
- **THEN** the element SHALL show an error and SHALL NOT draw the descriptor

### Requirement: Descriptor-passing contract

A panel element SHALL accept its descriptor as a `descriptor` property holding a `PanelDescriptor` message or as a `descriptor` attribute holding the base64 protobuf binary, and SHALL take host seams from its own properties or from the nearest enclosing `m-host` element.

#### Scenario: A descriptor arrives as an attribute

- **WHEN** an element is parsed with a `descriptor` attribute inside an `m-host` that has a core and an invoker
- **THEN** the element SHALL decode the attribute and render the panel

#### Scenario: No host is available

- **WHEN** an element has a descriptor but no core or invoker
- **THEN** the element SHALL leave its existing children unchanged
- **AND** it SHALL render when a host becomes available

### Requirement: Mount compatibility

`webComponentsRenderer().mount()` SHALL keep its options, return value, and error behavior while rendering through the panel elements.

#### Scenario: An existing consumer mounts a panel

- **WHEN** a consumer calls `mount()` with a container and a descriptor
- **THEN** the container SHALL contain the element for that body case with the rendered panel
- **AND** `update` and `unmount` SHALL behave as before, including release of live resources

### Requirement: Slot-only layouts

Layout elements SHALL own a shadow root that contains only styles and slots, and the same template SHALL be usable as declarative shadow DOM.

#### Scenario: A view is rendered in the browser

- **WHEN** `renderView` draws a view
- **THEN** its sections SHALL be light-DOM children of the layout element for the view's layout mode

### Requirement: Server rendering

The package SHALL provide server render functions that return markup for a panel or a view using the same elements, with layouts as declarative shadow DOM.

#### Scenario: A page is opened with script disabled

- **WHEN** a browser with script disabled loads a server-rendered view
- **THEN** titles, fetched rows, and record fields SHALL be visible
- **AND** links SHALL be navigable
- **AND** every control that needs script SHALL be disabled
- **AND** selectable table rows SHALL NOT be focusable or carry `aria-selected`
- **AND** layout shadow roots SHALL be attached by the parser

#### Scenario: Script loads after a server render

- **WHEN** the elements are registered and a host is attached
- **THEN** each element SHALL render from its descriptor attribute and its controls SHALL become active

### Requirement: Theme through the element tree

An `m-theme` element SHALL apply a theme to its subtree through `--mer-*` custom properties without a separate imperative call.

#### Scenario: A theme wraps a panel

- **WHEN** a panel element is a descendant of an `m-theme` element with a theme
- **THEN** the panel SHALL resolve the theme's custom properties, including inside a layout's slotted content

#### Scenario: A theme is server rendered

- **WHEN** the server emits an `m-theme` element for a theme
- **THEN** the custom properties SHALL be present in the markup as an inline style

// Names, templates and codecs shared by the Meridian custom elements and the
// server renderer. This module defines no element class and touches no DOM
// global at import time, so a server can load it before it installs a DOM.

/** `PanelDescriptor.body` case → the custom element that renders it. */
export const PANEL_TAGS = {
  table: "m-table-panel",
  lro: "m-lro-panel",
  adhoc: "m-adhoc-panel",
  form: "m-form-panel",
  prompt: "m-prompt-panel",
  terminal: "m-terminal-panel",
  grammar: "m-grammar-panel",
  stat: "m-stat-panel",
  stream: "m-stream-panel",
  detailHeader: "m-detail-header-panel",
  recordCard: "m-record-card-panel",
  resourceCards: "m-resource-cards-panel",
  gallery: "m-gallery-panel",
  media: "m-media-panel",
  steps: "m-steps-panel",
  llmPrompt: "m-llm-prompt-panel",
  chart: "m-chart-panel",
  choice: "m-choice-panel",
  snippet: "m-snippet-panel",
  action: "m-action-panel",
  copyValue: "m-copy-value-panel",
  connectFlow: "m-connect-flow-panel",
  catalog: "m-catalog-panel",
} as const;

export type PanelBody = keyof typeof PANEL_TAGS;

/** Accepts any body, including an unset or unknown one. */
export const GENERIC_PANEL_TAG = "m-panel";
export const VIEW_TAG = "m-view";
export const HOST_TAG = "m-host";

/** The element for a body case; the generic element when there is none. */
export function panelTag(bodyCase: string | undefined): string {
  return bodyCase && Object.hasOwn(PANEL_TAGS, bodyCase)
    ? PANEL_TAGS[bodyCase as PanelBody]
    : GENERIC_PANEL_TAG;
}

// Layouts are slot-only: a shadow root holding styles and slots, nothing else.
// The same string is attached by the element in the browser and emitted by the
// server inside <template shadowrootmode="open">, so the two cannot drift.
// Host rules mirror meridian.css; a page stylesheet still overrides them.
const GAP = "var(--mer-space-6, calc(var(--mer-unit, 4px) * 6))";

export const LAYOUT_TEMPLATES = {
  "m-layout-stack":
    `<style>:host{display:grid;gap:${GAP}}</style><slot></slot>`,
  "m-layout-two-column":
    `<style>:host{display:flex;flex-wrap:wrap;align-items:start;gap:${GAP}}` +
    `::slotted(*){flex:1 1 320px;min-width:0}::slotted([slot=sidebar]){flex:0 1 240px}</style>` +
    `<slot></slot><slot name="sidebar"></slot>`,
  "m-layout-tabbed":
    `<style>:host{display:grid;gap:${GAP}}</style>` +
    `<slot></slot><slot name="tabs"></slot><slot name="panels"></slot>`,
} as const;

export type LayoutTag = keyof typeof LAYOUT_TEMPLATES;

/** `Layout.mode` case → layout element. List and stacked share one template. */
export function layoutTag(modeCase: string | undefined): LayoutTag {
  if (modeCase === "twoColumn") return "m-layout-two-column";
  if (modeCase === "tabbed") return "m-layout-tabbed";
  return "m-layout-stack";
}

/**
 * Custom elements are inline until told otherwise. `:where()` keeps the rule at
 * zero specificity so any page rule wins. A server puts this in the page once.
 */
export const ELEMENTS_CSS =
  `:where(${[GENERIC_PANEL_TAG, ...Object.values(PANEL_TAGS), VIEW_TAG].join(",")}){display:block}` +
  `:where(${HOST_TAG},m-theme){display:contents}`;

const STYLED = new WeakSet<Node>();

/**
 * Make {@link ELEMENTS_CSS} apply in the document or shadow root that holds
 * `node`. Idempotent per root; a detached subtree is skipped until it connects.
 */
export function ensureElementStyles(node: Node): void {
  const root = node.getRootNode();
  if (STYLED.has(root) || (root.nodeType !== 9 && root.nodeType !== 11)) return;
  STYLED.add(root);
  const scope = root as Document | ShadowRoot;
  try {
    if ("adoptedStyleSheets" in scope) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(ELEMENTS_CSS);
      scope.adoptedStyleSheets = [...scope.adoptedStyleSheets, sheet];
      return;
    }
  } catch {
    // No constructable stylesheets here; fall through to a <style> element.
  }
  const doc = (root.nodeType === 9 ? root : root.ownerDocument) as Document;
  const style = doc.createElement("style");
  style.dataset.meridianElements = "";
  style.textContent = ELEMENTS_CSS;
  ((root as Document).head ?? root).appendChild(style);
}

/** Standard base64 of protobuf binary: the wire form of a descriptor attribute. */
export function encodeAttribute(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function decodeAttribute(value: string): Uint8Array {
  const binary = atob(value.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

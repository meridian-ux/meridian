// Slot-only layout elements. Each owns a shadow root built from the template in
// ./tags.ts and has no behavior: what a view puts in the layout stays in the
// light DOM, so it is styled by the page and readable before any script runs.

import { defineElement } from "./base.js";
import { LAYOUT_TEMPLATES, ensureElementStyles, type LayoutTag } from "./tags.js";

function layoutElement(tag: LayoutTag): CustomElementConstructor {
  return class extends HTMLElement {
    constructor() {
      super();
      // A parser that understands declarative shadow DOM has already attached
      // the server's copy of this template.
      if (!this.shadowRoot) this.attachShadow({ mode: "open" }).innerHTML = LAYOUT_TEMPLATES[tag];
    }

    connectedCallback(): void {
      ensureElementStyles(this);
      // A parser without declarative shadow DOM leaves the template as a child.
      for (const child of Array.from(this.children))
        if (child.localName === "template" && child.hasAttribute("shadowrootmode")) child.remove();
    }
  };
}

/** Define the layout elements. Idempotent; a no-op without a custom element registry. */
export function registerLayoutElements(): void {
  if (typeof customElements === "undefined") return;
  for (const tag of Object.keys(LAYOUT_TEMPLATES) as LayoutTag[]) defineElement(tag, layoutElement(tag));
}

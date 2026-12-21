// Server rendering for the Meridian custom elements.
//
// These functions run the SAME render functions the elements use, against a
// DOM the server supplies, and serialize the result. Nothing here is a second
// implementation of a shape. Install a DOM (jsdom, happy-dom, linkedom) as
// globals before importing this module.
//
// The markup is readable and usable with script disabled:
//   * populate calls go through the server's invoker, so data is in the page;
//   * layouts are emitted as declarative shadow DOM;
//   * controls that need script are emitted disabled, never silently dead;
//   * shapes that hold a live connection emit their placeholder.
// When script loads, each element renders again from its descriptor attribute.

import { toBinary } from "@bufbuild/protobuf";
import {
  PanelDescriptorSchema,
  type PanelDescriptor,
} from "@meridian-ux/proto-ts/proto/panel_pb.js";
import { ViewDescriptorSchema, type ViewDescriptor } from "@meridian-ux/proto-ts/proto/view_pb.js";
import type { RenderContext } from "@meridian-ux/schemas/uiview";

import {
  ELEMENTS_CSS,
  LAYOUT_TEMPLATES,
  VIEW_TAG,
  encodeAttribute,
  panelTag,
} from "./elements/tags.js";
import { disposePanel, renderPanel, type RenderPanelOptions } from "./uiview/renderer.js";
import { disposeView, renderView } from "./uiview/view_renderer.js";

export { ELEMENTS_CSS };

/**
 * Host seams for a server render. `streamInvoker` is absent on purpose: a
 * subscription cannot outlive the response, so streams draw their placeholder.
 */
export type ServerRenderOptions = Omit<
  RenderPanelOptions,
  "root" | "descriptor" | "static" | "streamInvoker" | "context"
> & {
  context?: RenderContext;
  /**
   * Put the descriptor on the element so it can render again once script
   * loads. Default true; pass false for a page that never loads script.
   */
  embedDescriptor?: boolean;
};

const EMPTY_CONTEXT: RenderContext = {
  currentResourcePath: null,
  uiIdentity: null,
  selectedRow: null,
  formValues: {},
};

function requireDocument(): Document {
  if (typeof document === "undefined")
    throw new Error("Meridian server rendering needs a DOM. Install one (for example jsdom) as globals first.");
  return document;
}

// A button is wired by script in every shape, so without script it does
// nothing. Emitting it disabled keeps the page honest until the element
// upgrades and draws live controls in its place. Selecting a table row needs
// script too, so selectable rows leave the tab order and drop aria-selected.
function finishStatic(root: HTMLElement): void {
  for (const control of root.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
    'button, input[type="button"], input[type="submit"], input[type="reset"]',
  )) control.setAttribute("disabled", "");
  for (const row of root.querySelectorAll("tr[tabindex], tr[aria-selected]")) {
    row.removeAttribute("tabindex");
    row.removeAttribute("aria-selected");
  }
  for (const tag of Object.keys(LAYOUT_TEMPLATES) as Array<keyof typeof LAYOUT_TEMPLATES>) {
    for (const layout of root.querySelectorAll(tag)) {
      const template = root.ownerDocument.createElement("template");
      template.setAttribute("shadowrootmode", "open");
      template.innerHTML = LAYOUT_TEMPLATES[tag];
      layout.prepend(template);
    }
  }
}

/** Render one panel to markup: its custom element with the panel drawn inside. */
export async function renderPanelToString(
  descriptor: PanelDescriptor,
  options: ServerRenderOptions,
): Promise<string> {
  const { embedDescriptor = true, ...host } = options;
  const root = requireDocument().createElement(panelTag(descriptor.body.case));
  if (embedDescriptor)
    root.setAttribute("descriptor", encodeAttribute(toBinary(PanelDescriptorSchema, descriptor)));
  try {
    await renderPanel({ context: EMPTY_CONTEXT, ...host, root, descriptor, static: true });
  } finally {
    disposePanel(root);
  }
  finishStatic(root);
  return root.outerHTML;
}

/** Render a view to markup: `<m-view>` with its layout as declarative shadow DOM. */
export async function renderViewToString(
  view: ViewDescriptor,
  options: ServerRenderOptions,
): Promise<string> {
  const { embedDescriptor = true, ...host } = options;
  const root = requireDocument().createElement(VIEW_TAG);
  if (embedDescriptor)
    root.setAttribute("view", encodeAttribute(toBinary(ViewDescriptorSchema, view)));
  try {
    await renderView({ context: EMPTY_CONTEXT, ...host, root, view, static: true });
  } finally {
    disposeView(root);
  }
  finishStatic(root);
  return root.outerHTML;
}

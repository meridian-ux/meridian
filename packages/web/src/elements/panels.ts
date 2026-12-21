// One custom element per PanelDescriptor body kind. Each is the `root` that
// renderPanel draws into, so the elements add a declarative surface without a
// second copy of any shape's rendering.

import { fromBinary } from "@bufbuild/protobuf";
import {
  PanelDescriptorSchema,
  type PanelDescriptor,
} from "@meridian-ux/proto-ts/proto/panel_pb.js";
import type { RenderContext } from "@meridian-ux/schemas/uiview";

import { disposePanel, renderPanel } from "../uiview/renderer.js";
import { MeridianElement, defineElement, registerHostElement, type ElementHost } from "./base.js";
import {
  GENERIC_PANEL_TAG,
  PANEL_TAGS,
  decodeAttribute,
  panelTag,
  type PanelBody,
} from "./tags.js";

const EMPTY_CONTEXT: RenderContext = {
  currentResourcePath: null,
  uiIdentity: null,
  selectedRow: null,
  formValues: {},
};

/**
 * `<m-panel>`: renders any PanelDescriptor. The kind-specific elements below
 * extend it and accept only their own body case.
 *
 * The descriptor arrives as the `descriptor` property (a canonical message) or
 * the `descriptor` attribute (base64 of the protobuf binary). The property wins.
 */
export class MPanel extends MeridianElement {
  /** The body case this element accepts; undefined accepts all. */
  static readonly bodyCase: PanelBody | undefined = undefined;

  static override get observedAttributes(): string[] {
    return ["descriptor"];
  }

  #descriptor: PanelDescriptor | undefined;

  get descriptor(): PanelDescriptor | undefined {
    if (this.#descriptor) return this.#descriptor;
    const encoded = this.getAttribute("descriptor");
    return encoded ? fromBinary(PanelDescriptorSchema, decodeAttribute(encoded)) : undefined;
  }
  set descriptor(value: PanelDescriptor | undefined) {
    this.#descriptor = value;
    this.refresh();
  }

  protected override prepare(host: ElementHost): (() => Promise<void>) | undefined {
    const descriptor = this.descriptor;
    const { wasm, invoker } = host;
    if (!descriptor || !wasm || !invoker) return undefined;
    const expected = (this.constructor as typeof MPanel).bodyCase;
    const actual = descriptor.body.case;
    if (expected && actual !== expected) {
      disposePanel(this);
      this.replaceChildren();
      throw new Error(
        `<${this.localName}> renders "${expected}" panels, but panel "${descriptor.panelId}" has ` +
        `${actual ? `a "${actual}"` : "no"} body. Use <${panelTag(actual)}>.`,
      );
    }
    return () => renderPanel({ context: EMPTY_CONTEXT, ...host, wasm, invoker, root: this, descriptor });
  }

  protected override release(): void {
    disposePanel(this);
  }
}

function panelElement(bodyCase: PanelBody): typeof MPanel {
  return class extends MPanel {
    static override readonly bodyCase = bodyCase;
  };
}

/** Body case → element class, in the order of {@link PANEL_TAGS}. */
export const PANEL_ELEMENTS = Object.fromEntries(
  (Object.keys(PANEL_TAGS) as PanelBody[]).map((body) => [body, panelElement(body)]),
) as Record<PanelBody, typeof MPanel>;

/** Define `<m-panel>`, every `<m-*-panel>` and `<m-host>`. Idempotent. */
export function registerPanelElements(): void {
  registerHostElement();
  defineElement(GENERIC_PANEL_TAG, MPanel);
  for (const [body, ctor] of Object.entries(PANEL_ELEMENTS))
    defineElement(PANEL_TAGS[body as PanelBody], ctor);
}

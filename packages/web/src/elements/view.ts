// `<m-view>`: a ViewDescriptor as an element. renderView draws into it and
// arranges the view's sections in the layout elements.

import { fromBinary } from "@bufbuild/protobuf";
import { ViewDescriptorSchema, type ViewDescriptor } from "@meridian-ux/proto-ts/proto/view_pb.js";
import type { RenderContext } from "@meridian-ux/schemas/uiview";

import { disposeView, renderView } from "../uiview/view_renderer.js";
import { MeridianElement, defineElement, type ElementHost } from "./base.js";
import { registerLayoutElements } from "./layouts.js";
import { registerPanelElements } from "./panels.js";
import { VIEW_TAG, decodeAttribute } from "./tags.js";

const EMPTY_CONTEXT: RenderContext = {
  currentResourcePath: null,
  uiIdentity: null,
  selectedRow: null,
  formValues: {},
};

/**
 * The view arrives as the `view` property (a canonical message) or the `view`
 * attribute (base64 of the protobuf binary). The property wins.
 */
export class MView extends MeridianElement {
  static override get observedAttributes(): string[] {
    return ["view"];
  }

  #view: ViewDescriptor | undefined;

  get view(): ViewDescriptor | undefined {
    if (this.#view) return this.#view;
    const encoded = this.getAttribute("view");
    return encoded ? fromBinary(ViewDescriptorSchema, decodeAttribute(encoded)) : undefined;
  }
  set view(value: ViewDescriptor | undefined) {
    this.#view = value;
    this.refresh();
  }

  protected override prepare(host: ElementHost): (() => Promise<void>) | undefined {
    const view = this.view;
    const { wasm, invoker } = host;
    if (!view || !wasm || !invoker) return undefined;
    return () => renderView({ context: EMPTY_CONTEXT, ...host, wasm, invoker, root: this, view });
  }

  protected override release(): void {
    disposeView(this);
  }
}

/** Define every Meridian panel, view, layout and host element. Idempotent. */
export function registerMeridianElements(): void {
  registerPanelElements();
  registerLayoutElements();
  defineElement(VIEW_TAG, MView);
}

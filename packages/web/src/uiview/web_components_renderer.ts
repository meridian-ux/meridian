// The reference WebRenderer: meridian's built-in web-components renderer,
// adapted to the seam. It is React-free — proof the seam is not anchored to any
// web framework.
//
// `mount` is a thin wrapper over the panel custom elements (../elements): it
// places the element for the descriptor's body kind in the container and
// drives it. The element speaks the canonical protobuf-es PanelDescriptor end
// to end through renderPanel (./renderer.ts). No JSON / snake_case DTO bridge.

import type { PanelDescriptor } from "@meridian-ux/proto-ts/proto/panel_pb.js";
import type {
  MountOptions,
  RenderContext,
  WebRenderer,
} from "@meridian-ux/schemas/uiview";

import type { ElementHost } from "../elements/base.js";
import { registerPanelElements, type MPanel } from "../elements/panels.js";
import { panelTag } from "../elements/tags.js";
import type { UiviewWasm } from "./renderer.js";

const EMPTY_CONTEXT: RenderContext = {
  currentResourcePath: null,
  uiIdentity: null,
  selectedRow: null,
  formValues: {},
};

/**
 * The reference {@link WebRenderer}. The host supplies the initialized wasm
 * bindings (it calls the uiview wasm `init()` first). A theme reaches the panel
 * through the element tree: an enclosing `<m-theme>` (or `applyTheme` on any
 * ancestor) sets the `--mer-*` custom properties the panel inherits, so `mount`
 * accepts `theme` but does not bind it.
 */
export function webComponentsRenderer(wasm: UiviewWasm): WebRenderer {
  return {
    id: "web-components",
    async mount(opts: MountOptions) {
      registerPanelElements();
      const host: ElementHost = {
        wasm,
        invoker: opts.invoker,
        admission: opts.admission,
        invocation: opts.invocation,
        onPromptResponse: opts.onPromptResponse,
        streamInvoker: opts.streamInvoker,
        context: opts.context ?? EMPTY_CONTEXT,
        // Adhoc factories from the seam registry are (container, descriptor)
        // over the canonical descriptor — exactly what renderPanel hands them.
        adhocFactories: opts.adhoc as ElementHost["adhocFactories"],
        renderIcon: opts.renderIcon as ElementHost["renderIcon"],
        resolveHref: opts.resolveHref as ElementHost["resolveHref"],
        renderGrammar: opts.renderGrammar as ElementHost["renderGrammar"],
      };

      let element: MPanel | undefined;
      const render = (descriptor: PanelDescriptor) => {
        const tag = panelTag(descriptor.body.case);
        if (element?.localName !== tag) {
          // A different body kind is a different element. Release the old
          // one's live resources before it leaves the DOM.
          element?.dispose();
          element = document.createElement(tag) as MPanel;
          // mount owns the lifecycle: the element renders when told to and is
          // torn down by `unmount`, exactly as the container was before.
          element.managed = true;
          element.host = host;
          opts.container.replaceChildren(element);
        }
        element.descriptor = descriptor;
        // The container keeps the kit-neutral identity hosts already read.
        opts.container.dataset.panel = descriptor.panelId;
        opts.container.dataset.panelShape = descriptor.body.case || "unset";
        return element.render();
      };

      await render(opts.descriptor);
      return {
        update: (descriptor: PanelDescriptor) => render(descriptor),
        unmount: () => {
          // Release live resources (a terminal's socket, a stream's
          // subscription) BEFORE dropping the DOM — clearing innerHTML alone
          // left them running.
          element?.dispose();
          element = undefined;
          opts.container.innerHTML = "";
        },
      };
    },
  };
}

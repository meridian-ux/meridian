// The base class for Meridian's data-driven custom elements. No framework: a
// property setter schedules one render per microtask, and the subclass says
// how to draw and how to release what it drew.

import type { RpcInvoker } from "@meridian-ux/schemas/uiview";

import type { RenderPanelOptions } from "../uiview/renderer.js";
import { HOST_TAG, ensureElementStyles } from "./tags.js";

/** Every host seam a panel or view can take, minus what the element owns. */
export type ElementHost = Partial<Omit<RenderPanelOptions, "root" | "descriptor">>;

export type ElementState = "pending" | "ready" | "error";

/**
 * Supplies host seams to every Meridian element in its subtree, so a page sets
 * the core and the invoker once instead of on each panel.
 */
export class MHost extends HTMLElement {
  #host: ElementHost | undefined;

  get host(): ElementHost | undefined {
    return this.#host;
  }
  set host(value: ElementHost | undefined) {
    this.#host = value;
    for (const element of this.querySelectorAll("*"))
      if (element instanceof MeridianElement) element.refresh();
  }

  connectedCallback(): void {
    ensureElementStyles(this);
  }
}

function enclosingHost(element: Node): ElementHost | undefined {
  let node: Node | null = element;
  while (node) {
    node = node.parentNode ?? (node as Partial<ShadowRoot>).host ?? null;
    if (node instanceof MHost) return node.host;
  }
  return undefined;
}

export abstract class MeridianElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return [];
  }

  #host: ElementHost | undefined;
  #generation = 0;
  #settled: Promise<void> = Promise.resolve();
  /** The one error alert this element shows; replaced, never stacked. */
  #alert: HTMLElement | undefined;

  /** Host seams for this element; they win over an enclosing `<m-host>`. */
  get host(): ElementHost | undefined {
    return this.#host;
  }
  set host(value: ElementHost | undefined) {
    this.#host = value;
    this.refresh();
  }

  /** Shorthand for `host.invoker`. */
  get invoker(): RpcInvoker | undefined {
    return this.#host?.invoker;
  }
  set invoker(value: RpcInvoker | undefined) {
    this.host = { ...this.#host, invoker: value };
  }

  /**
   * An owner drives this element: it does not render or release resources on
   * its own. Set by `mount()` and by a view for the panels it lays out.
   */
  get managed(): boolean {
    return this.hasAttribute("managed");
  }
  set managed(value: boolean) {
    this.toggleAttribute("managed", value);
  }

  /** `pending` until the inputs are complete, then `ready` or `error`. */
  get state(): ElementState {
    return (this.getAttribute("state") as ElementState | null) ?? "pending";
  }

  /** Settles when the most recently requested render has finished. */
  get rendered(): Promise<void> {
    return this.#settled;
  }

  connectedCallback(): void {
    ensureElementStyles(this);
    this.refresh();
  }

  disconnectedCallback(): void {
    if (!this.managed) this.dispose();
  }

  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (before !== after) this.refresh();
  }

  /** Request a render on the next microtask. Coalesces repeated requests. */
  refresh(): void {
    if (this.managed || !this.isConnected) return;
    const generation = ++this.#generation;
    this.#settled = Promise.resolve().then(async () => {
      if (generation !== this.#generation || this.managed || !this.isConnected) return;
      try {
        await this.#draw();
      } catch (reason) {
        if (generation !== this.#generation) return;
        this.setAttribute("state", "error");
        const error = this.ownerDocument.createElement("p");
        error.setAttribute("role", "alert");
        error.textContent = reason instanceof Error ? reason.message : String(reason);
        // Replace an earlier error rather than adding to it, so assistive
        // technology announces only the current one.
        if (this.#alert?.parentNode === this) this.#alert.replaceWith(error);
        else this.append(error);
        this.#alert = error;
        this.dispatchEvent(new CustomEvent("meridian-error", { bubbles: true, composed: true, detail: reason }));
      }
    });
  }

  /**
   * Render now and report failure to the caller. Supersedes a pending
   * {@link refresh}. Rejects when an input is missing.
   */
  render(): Promise<void> {
    this.#generation++;
    const done = this.#draw(true);
    this.#settled = done.catch(() => undefined);
    return done;
  }

  async #draw(strict = false): Promise<void> {
    const host = { ...enclosingHost(this), ...this.#host };
    const draw = this.prepare(host);
    if (!draw) {
      // Leave existing children alone: they may be server-rendered content
      // that stays readable until a host is attached.
      this.setAttribute("state", "pending");
      if (strict) throw new Error(`<${this.localName}> needs a descriptor, a core and an invoker to render.`);
      return;
    }
    await draw();
    this.#alert?.remove();
    this.#alert = undefined;
    this.setAttribute("state", "ready");
    this.dispatchEvent(new CustomEvent("meridian-rendered", { bubbles: true, composed: true }));
  }

  /** Release live resources now. The rendered DOM is left in place. */
  dispose(): void {
    this.#generation++;
    this.release();
  }

  /** Return the draw step, or nothing while an input is still missing. */
  protected abstract prepare(host: ElementHost): (() => Promise<void>) | undefined;

  /** Release live resources (sockets, subscriptions) without touching the DOM. */
  protected abstract release(): void;
}

export function defineElement(tag: string, ctor: CustomElementConstructor): void {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}

export function registerHostElement(): void {
  defineElement(HOST_TAG, MHost);
}

// @vitest-environment jsdom
//
// The custom element surface: one element per PanelDescriptor body kind, the
// descriptor-passing contract, host resolution, lifecycle, the mount() wrapper,
// the slot-only layouts and the theme element.

import { create, toBinary } from "@bufbuild/protobuf";
import {
  PanelDescriptorSchema,
  type PanelDescriptor,
} from "@meridian-ux/proto-ts/proto/panel_pb.js";
import { ViewDescriptorSchema } from "@meridian-ux/proto-ts/proto/view_pb.js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ELEMENTS_CSS,
  GENERIC_PANEL_TAG,
  LAYOUT_TEMPLATES,
  MHost,
  MPanel,
  MView,
  PANEL_ELEMENTS,
  PANEL_TAGS,
  encodeAttribute,
  panelTag,
  registerMeridianElements,
  type ElementHost,
} from "../src/elements/index.js";
import { SUPPORTED_BODIES, renderPanel } from "../src/uiview/renderer.js";
import type { UiviewWasm } from "../src/uiview/renderer.js";
import { webComponentsRenderer } from "../src/uiview/web_components_renderer.js";
import { registerThemeElement, themeElementMarkup } from "../theme/web/theme.js";
import { adhocFixture, snippetFixture, streamFixture, tableFixture } from "./fixtures.js";
import { FIXTURES } from "../../../schemas/conformance/fixtures.js";
import { normalizeDom } from "../../../schemas/conformance/normalize_dom.js";

const wasm: UiviewWasm = {
  renderTable: () => [{ raw: { name: "Ada" }, cells: ["Ada", "ada@acme.dev"] }],
  buildPopulateRequest: () => ({}),
  readPath: () => null,
  buildRequest: () => ({}),
  renderTablePanel: () => [],
  formatLroMetadata: (m) => JSON.stringify(m),
};
const context = { currentResourcePath: "users/1", uiIdentity: null, selectedRow: null, formValues: {} };
const host = (extra: ElementHost = {}): ElementHost => ({
  wasm, context, invoker: { invoke: async () => ({}) },
  adhocFactories: { "overview-dashboard": () => undefined }, ...extra,
});
const attribute = (descriptor: PanelDescriptor) => encodeAttribute(toBinary(PanelDescriptorSchema, descriptor));

beforeAll(() => {
  registerMeridianElements();
  registerThemeElement();
  // The terminal fixture opens xterm; give jsdom the two seams it probes.
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => null });
  Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({
    matches: false, media: "", onchange: null, addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
  }) });
});
afterEach(() => document.body.replaceChildren());

describe("the panel element set", () => {
  it("has exactly one tag per supported body case, each registered to its own class", () => {
    expect(Object.keys(PANEL_TAGS).sort()).toEqual([...SUPPORTED_BODIES].sort());
    expect(new Set(Object.values(PANEL_TAGS)).size).toBe(SUPPORTED_BODIES.length);
    for (const body of SUPPORTED_BODIES) {
      expect(PANEL_TAGS[body]).toMatch(/^m-[a-z]+(-[a-z]+)*-panel$/);
      expect(customElements.get(PANEL_TAGS[body])).toBe(PANEL_ELEMENTS[body]);
      expect(PANEL_ELEMENTS[body].bodyCase).toBe(body);
    }
    expect(customElements.get(GENERIC_PANEL_TAG)).toBe(MPanel);
    expect(panelTag(undefined)).toBe(GENERIC_PANEL_TAG);
    expect(panelTag("constructor")).toBe(GENERIC_PANEL_TAG);
  });

  it("covers every body case in the conformance corpus", () => {
    const cases = new Set(FIXTURES.map((fixture) => fixture.descriptor.body.case).filter(Boolean));
    expect([...cases].sort()).toEqual([...SUPPORTED_BODIES].sort());
  });

  // The element is the root renderPanel draws into, so the two must agree on
  // every fixture. conformance.test.ts pins the same output to the goldens.
  for (const fixture of FIXTURES) {
    it(`draws the ${fixture.name} fixture exactly as renderPanel does`, async () => {
      const plain = document.createElement("div");
      document.body.append(plain);
      await renderPanel({ ...host(), wasm, invoker: host().invoker!, context, root: plain, descriptor: fixture.descriptor });
      const expected = normalizeDom(plain);
      plain.remove();

      const element = document.createElement(panelTag(fixture.descriptor.body.case)) as MPanel;
      element.host = host();
      element.descriptor = fixture.descriptor;
      document.body.append(element);
      await element.rendered;
      expect(normalizeDom(element)).toBe(expected);
      expect(element.dataset.panelShape).toBe(fixture.descriptor.body.case || "unset");
    });
  }
});

describe("the descriptor-passing contract", () => {
  it("renders from a base64 protobuf attribute inside <m-host>", async () => {
    document.body.innerHTML = `<m-host><m-snippet-panel descriptor="${attribute(snippetFixture)}"></m-snippet-panel></m-host>`;
    const element = document.querySelector<MPanel>("m-snippet-panel")!;
    await element.rendered;
    expect(element.state).toBe("pending");
    document.querySelector<MHost>("m-host")!.host = host();
    await element.rendered;
    expect(element.state).toBe("ready");
    expect(element.querySelector(".meridian-uiview-header")?.textContent).toBe(snippetFixture.title);
    expect(element.descriptor?.panelId).toBe(snippetFixture.panelId);
  });

  it("prefers the property over the attribute and its own host over <m-host>", async () => {
    const outer = vi.fn(async () => ({})), own = vi.fn(async () => ({}));
    document.body.innerHTML = `<m-host><m-panel descriptor="${attribute(snippetFixture)}"></m-panel></m-host>`;
    document.querySelector<MHost>("m-host")!.host = host({ invoker: { invoke: outer } });
    const element = document.querySelector<MPanel>("m-panel")!;
    element.descriptor = tableFixture;
    element.invoker = { invoke: own };
    await element.rendered;
    expect(element.dataset.panelShape).toBe("table");
    expect(own).toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it("keeps existing children until a host is available, then renders", async () => {
    document.body.innerHTML = `<m-snippet-panel descriptor="${attribute(snippetFixture)}"><p id="server">Server content</p></m-snippet-panel>`;
    const element = document.querySelector<MPanel>("m-snippet-panel")!;
    await element.rendered;
    expect(element.state).toBe("pending");
    expect(element.querySelector("#server")?.textContent).toBe("Server content");
    await expect(element.render()).rejects.toThrow(/needs a descriptor, a core and an invoker/);
    element.host = host();
    await element.rendered;
    expect(element.querySelector("#server")).toBeNull();
    expect(element.state).toBe("ready");
  });

  it("rejects a descriptor of another kind with a visible error", async () => {
    const element = document.createElement("m-table-panel") as MPanel;
    const errors: unknown[] = [];
    element.addEventListener("meridian-error", (event) => errors.push((event as CustomEvent).detail));
    element.host = host();
    element.descriptor = snippetFixture;
    document.body.append(element);
    await element.rendered;
    expect(element.state).toBe("error");
    expect(element.querySelector('[role="alert"]')?.textContent).toMatch(/renders "table" panels.*"snippet" body.*<m-snippet-panel>/);
    expect(element.querySelector(".meridian-uiview-header")).toBeNull();
    expect(errors).toHaveLength(1);
  });

  it("reports a malformed attribute instead of throwing out of a callback", async () => {
    document.body.innerHTML = `<m-panel descriptor="not base64 protobuf"></m-panel>`;
    const element = document.querySelector<MPanel>("m-panel")!;
    element.host = host();
    await element.rendered;
    expect(element.state).toBe("error");
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("keeps one alert across repeated failed refreshes", async () => {
    document.body.innerHTML = `<m-panel descriptor="not base64 protobuf"></m-panel>`;
    const element = document.querySelector<MPanel>("m-panel")!;
    element.host = host();
    await element.rendered;
    for (const attribute of ["still not protobuf", "%%%"]) {
      element.setAttribute("descriptor", attribute);
      await element.rendered;
    }
    expect(element.state).toBe("error");
    // A screen reader must not meet stale errors again: one alert, the latest.
    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);

    element.descriptor = snippetFixture;
    await element.rendered;
    expect(element.state).toBe("ready");
    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(0);
  });

  it("coalesces property changes into one render", async () => {
    const invoke = vi.fn(async () => ({}));
    const element = document.createElement("m-table-panel") as MPanel;
    document.body.append(element);
    element.host = host();
    element.invoker = { invoke };
    element.descriptor = tableFixture;
    await element.rendered;
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});

describe("element lifecycle", () => {
  const streaming = () => {
    const close = vi.fn();
    const subscribe = vi.fn(() => ({ close }));
    return { close, subscribe, host: host({ streamInvoker: { subscribe } }) };
  };

  it("releases live resources on disconnect and renders again on reconnect", async () => {
    const live = streaming();
    const element = document.createElement("m-stream-panel") as MPanel;
    element.host = live.host;
    element.descriptor = streamFixture;
    document.body.append(element);
    await element.rendered;
    expect(live.subscribe).toHaveBeenCalledTimes(1);
    element.remove();
    expect(live.close).toHaveBeenCalledTimes(1);
    document.body.append(element);
    await element.rendered;
    expect(live.subscribe).toHaveBeenCalledTimes(2);
  });

  it("leaves a managed element to its owner", async () => {
    const live = streaming();
    const element = document.createElement("m-stream-panel") as MPanel;
    element.managed = true;
    element.host = live.host;
    element.descriptor = streamFixture;
    document.body.append(element);
    await element.rendered;
    expect(live.subscribe).not.toHaveBeenCalled();
    await element.render();
    expect(live.subscribe).toHaveBeenCalledTimes(1);
    element.remove();
    expect(live.close).not.toHaveBeenCalled();
    element.dispose();
    expect(live.close).toHaveBeenCalledTimes(1);
  });
});

describe("mount() over the elements", () => {
  it("places the element for the body kind and keeps the container contract", async () => {
    const container = document.createElement("div"); // Detached, as existing hosts mount.
    const handle = await webComponentsRenderer(wasm).mount({ container, descriptor: tableFixture, invoker: { invoke: async () => ({}) } });
    const element = container.firstElementChild as MPanel;
    expect(container.children).toHaveLength(1);
    expect(element).toBeInstanceOf(PANEL_ELEMENTS.table);
    expect(element.managed).toBe(true);
    expect(container.dataset.panel).toBe(tableFixture.panelId);
    expect(container.dataset.panelShape).toBe("table");
    expect(container.querySelector(".meridian-uiview-header")?.textContent).toBe(tableFixture.title);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);

    await handle.update(create(PanelDescriptorSchema, { ...tableFixture, title: "Renamed" }));
    expect(container.firstElementChild).toBe(element);
    expect(element.querySelector(".meridian-uiview-header")?.textContent).toBe("Renamed");

    await handle.update(snippetFixture);
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toBeInstanceOf(PANEL_ELEMENTS.snippet);
    expect(container.dataset.panelShape).toBe("snippet");
    handle.unmount();
    expect(container.childNodes).toHaveLength(0);
  });

  it("releases a stream on kind change and on unmount", async () => {
    const close = vi.fn();
    const streamInvoker = { subscribe: vi.fn(() => ({ close })) };
    const container = document.createElement("div");
    document.body.append(container);
    const handle = await webComponentsRenderer(wasm).mount({ container, descriptor: streamFixture, invoker: { invoke: async () => ({}) }, streamInvoker });
    expect(streamInvoker.subscribe).toHaveBeenCalledTimes(1);
    await handle.update(snippetFixture);
    expect(close).toHaveBeenCalledTimes(1);
    await handle.update(streamFixture);
    handle.unmount();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("still rejects when the render fails", async () => {
    const container = document.createElement("div");
    await expect(webComponentsRenderer(wasm).mount({ container, descriptor: adhocFixture, invoker: { invoke: async () => ({}) },
      adhoc: { "my-handler": () => { throw new Error("factory failed"); } } })).rejects.toThrow("factory failed");
  });
});

describe("slot-only layouts and <m-view>", () => {
  const view = (mode: "stacked" | "twoColumn" | "tabbed") => create(ViewDescriptorSchema, {
    id: "overview", title: "Overview", layout: { mode: { case: mode, value: {} } },
    slots: [
      { id: "main", position: 1, panel: tableFixture, placement: { tabLabel: mode === "tabbed" ? "Users" : "" } },
      { id: "side", position: 2, panel: snippetFixture, placement: { column: 2, tabLabel: mode === "tabbed" ? "Install" : "" } },
    ],
  });

  it("gives every layout a shadow root that holds only styles and slots", () => {
    for (const [tag, template] of Object.entries(LAYOUT_TEMPLATES)) {
      const layout = document.createElement(tag);
      expect(layout.shadowRoot?.innerHTML).toBe(template);
      const tags = [...layout.shadowRoot!.querySelectorAll("*")].map((node) => node.localName);
      expect(new Set(tags)).toEqual(new Set(["style", "slot"]));
    }
  });

  it("renders a view from its attribute and slots sections into the layout", async () => {
    const encoded = encodeAttribute(toBinary(ViewDescriptorSchema, view("twoColumn")));
    document.body.innerHTML = `<m-host><m-view view="${encoded}"></m-view></m-host>`;
    document.querySelector<MHost>("m-host")!.host = host();
    const element = document.querySelector<MView>("m-view")!;
    await element.rendered;
    expect(element.state).toBe("ready");
    const layout = element.querySelector("m-layout-two-column")!;
    expect(layout.classList.contains("meridian-uiview-view-body")).toBe(true);
    expect(layout.shadowRoot!.querySelector('slot[name="sidebar"]')).not.toBeNull();
    const [main, side] = [...layout.children] as HTMLElement[];
    expect(main.slot).toBe("");
    expect(side.slot).toBe("sidebar");
    const table = main.querySelector<MPanel>("m-table-panel")!;
    expect(table).toBeInstanceOf(PANEL_ELEMENTS.table);
    expect(table.managed).toBe(true);
    expect(table.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(side.querySelector("m-snippet-panel .meridian-uiview-header")?.textContent).toBe(snippetFixture.title);
  });

  it("uses the stack layout for stacked views and named slots for tabs", async () => {
    for (const [mode, tag] of [["stacked", "m-layout-stack"], ["tabbed", "m-layout-tabbed"]] as const) {
      const element = document.createElement("m-view") as MView;
      element.host = host();
      element.view = view(mode);
      document.body.append(element);
      await element.rendered;
      expect(element.querySelector(":scope > .meridian-uiview-view-body")?.localName).toBe(tag);
    }
    const tabbed = document.querySelector("m-layout-tabbed")!;
    expect(tabbed.querySelector<HTMLElement>('[role="tablist"]')!.slot).toBe("tabs");
    expect([...tabbed.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map((panel) => panel.slot)).toEqual(["panels", "panels"]);
  });

  it("installs the block-display rule where the elements live", () => {
    document.body.append(document.createElement("m-panel"));
    expect(document.querySelector("style[data-meridian-elements]")?.textContent).toBe(ELEMENTS_CSS);
    expect(ELEMENTS_CSS).toContain("m-table-panel");
  });
});

describe("<m-theme>", () => {
  const theme = { light: { accent: "#0a58ca" }, dark: { accent: "#6ea8fe" }, metrics: { radius_px: 6 } };

  it("applies a theme to its subtree as custom properties, by property or attribute", () => {
    document.body.innerHTML = `<m-theme mode="light"><m-panel></m-panel></m-theme>`;
    const element = document.querySelector<HTMLElement & { theme?: object }>("m-theme")!;
    element.theme = theme;
    expect(element.style.getPropertyValue("--mer-accent")).toBe("#0a58ca");
    expect(element.style.display).toBe("contents");
    element.setAttribute("mode", "dark");
    expect(element.style.getPropertyValue("--mer-accent")).toBe("#6ea8fe");

    document.body.innerHTML = `<m-theme theme='${JSON.stringify(theme)}'></m-theme>`;
    expect(document.querySelector<HTMLElement>("m-theme")!.style.getPropertyValue("--mer-radius")).toBe("6px");
  });

  it("emits the same properties as server markup and drops unsafe values", () => {
    const markup = themeElementMarkup({ ...theme, typography: { sans: 'x; } body { display: none' } }, "light", "<p>inner</p>");
    expect(markup).toContain("--mer-accent:#0a58ca");
    expect(markup).toContain(' style="display:contents;--mer-accent:#0a58ca;--mer-radius:6px">');
    document.body.innerHTML = markup;
    const element = document.querySelector<HTMLElement>("m-theme")!;
    expect(element.style.getPropertyValue("--mer-accent")).toBe("#0a58ca");
    expect(element.getAttribute("mode")).toBe("light");
    expect(element.querySelector("p")?.textContent).toBe("inner");
  });

  it("rejects a mode other than light or dark instead of writing it into markup", () => {
    // The mode often reaches server code untyped, from a cookie or query string.
    const payload = 'dark"><img src=x onerror=alert(1)>';
    expect(() => themeElementMarkup({}, payload as "dark")).toThrow(TypeError);
    for (const mode of ["", "Dark", "auto", "light "]) expect(() => themeElementMarkup({}, mode as "dark")).toThrow(TypeError);
    document.body.innerHTML = themeElementMarkup({}, "dark");
    expect(document.querySelector("m-theme")!.getAttribute("mode")).toBe("dark");
    expect(document.querySelector("img")).toBeNull();
  });
});

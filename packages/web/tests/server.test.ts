// @vitest-environment jsdom
//
// Server rendering: the markup the server sends must be readable and usable
// with script disabled, and must upgrade once the elements are registered.
//
// "Script disabled" is modelled by parsing the markup into a detached document:
// it has no browsing context, so nothing runs and no custom element upgrades,
// even though this test file registers the elements. jsdom does not attach
// declarative shadow roots, so that part is asserted on the markup here and in
// a real browser with scripting off by tools/check_noscript_page.mjs.

import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { PanelDescriptorSchema } from "@meridian-ux/proto-ts/proto/panel_pb.js";
import { ViewDescriptorSchema } from "@meridian-ux/proto-ts/proto/view_pb.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LAYOUT_TEMPLATES,
  MeridianElement,
  PANEL_TAGS,
  decodeAttribute,
  panelTag,
  registerMeridianElements,
  type MHost,
  type MPanel,
  type MView,
} from "../src/elements/index.js";
import { ELEMENTS_CSS, renderPanelToString, renderViewToString } from "../src/server.js";
import type { UiviewWasm } from "../src/uiview/renderer.js";
import { themeElementMarkup } from "../theme/web/theme.js";
import { snippetFixture, streamFixture, tableFixture, tableWithActionsFixture } from "./fixtures.js";
import { FIXTURES } from "../../../schemas/conformance/fixtures.js";

const ROWS = [
  { raw: { name: "Ada" }, cells: ["Ada", "ada@acme.dev"] },
  { raw: { name: "Linus" }, cells: ["Linus", "linus@acme.dev"] },
];
const wasm: UiviewWasm = {
  renderTable: () => ROWS,
  buildPopulateRequest: () => ({}),
  readPath: () => null,
  buildRequest: () => ({}),
  renderTablePanel: () => ROWS,
  formatLroMetadata: (m) => JSON.stringify(m),
};
const options = () => ({ wasm, invoker: { invoke: vi.fn(async () => ({})) } });
// The builds table: a host-resolved link column and per-row actions.
const BUILDS = [
  { raw: { name: "b1", repo: "acme/web", phase: "Succeeded" }, cells: ["acme/web", "Succeeded"] },
  { raw: { name: "b2", repo: "acme/api", phase: "Running" }, cells: ["acme/api", "Running"] },
];
const viewOptions = () => ({
  ...options(), wasm: { ...wasm, renderTable: () => BUILDS, renderTablePanel: () => BUILDS },
  resolveHref: ({ id }: { id: string }) => `/builds/${id}`,
});

/** Parse markup the way a browser with script disabled would: nothing runs. */
function withoutScript(markup: string): Document {
  const page = document.implementation.createHTMLDocument("");
  page.body.innerHTML = markup;
  for (const element of page.body.querySelectorAll("*")) expect(element).not.toBeInstanceOf(MeridianElement);
  return page;
}

const view = (mode: "stacked" | "twoColumn" | "tabbed") => create(ViewDescriptorSchema, {
  id: "overview", title: "Team overview", layout: { mode: { case: mode, value: {} } },
  slots: [
    { id: "users", position: 1, panel: tableWithActionsFixture, placement: { tabLabel: mode === "tabbed" ? "Users" : "" } },
    { id: "config", position: 2, panel: snippetFixture, placement: { column: 2, tabLabel: mode === "tabbed" ? "Config" : "" } },
    { id: "docs", position: 3, placement: { tabLabel: mode === "tabbed" ? "Docs" : "" }, panel: create(PanelDescriptorSchema, {
      panelId: "docs", title: "Docs",
      body: { case: "grammar", value: { language: 1, source: "Builds run on **every** push." } },
    }) },
  ],
});

afterEach(() => document.body.replaceChildren());

describe("renderPanelToString", () => {
  for (const fixture of FIXTURES) {
    it(`emits the ${fixture.name} fixture as its element, readable without script`, async () => {
      const markup = await renderPanelToString(fixture.descriptor, {
        ...options(), adhocFactories: { "overview-dashboard": (slot) => { slot.textContent = "Dashboard"; } },
      });
      const page = withoutScript(markup);
      const element = page.body.firstElementChild as HTMLElement;
      expect(page.body.children).toHaveLength(1);
      expect(element.localName).toBe(panelTag(fixture.descriptor.body.case));
      expect(element.dataset.panel).toBe(fixture.descriptor.panelId);
      expect(element.querySelector(".meridian-uiview-header")?.textContent).toBe(fixture.descriptor.title);
      // The descriptor round-trips, so the element can render again on upgrade.
      const decoded = fromBinary(PanelDescriptorSchema, decodeAttribute(element.getAttribute("descriptor")!));
      expect(toBinary(PanelDescriptorSchema, decoded)).toEqual(toBinary(PanelDescriptorSchema, fixture.descriptor));
      // No control is offered that would silently do nothing.
      expect(element.querySelectorAll("button:not([disabled])")).toHaveLength(0);
      // Inert data blocks (a grammar's source) are allowed; executable script is not.
      expect(element.querySelector('script:not([type="text/plain"])')).toBeNull();
    });
  }

  it("puts populated rows in the markup through the server's invoker", async () => {
    const host = options();
    const page = withoutScript(await renderPanelToString(tableFixture, host));
    expect(host.invoker.invoke).toHaveBeenCalledTimes(1);
    expect([...page.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Name", "Email"]);
    expect([...page.querySelectorAll("tbody tr")].map((tr) => tr.textContent)).toEqual(["Adaada@acme.dev", "Linuslinus@acme.dev"]);
  });

  it("draws placeholders for live-connection shapes instead of connecting", async () => {
    const socket = vi.fn();
    vi.stubGlobal("WebSocket", socket);
    try {
      const terminal = FIXTURES.find((fixture) => fixture.descriptor.body.case === "terminal")!;
      const page = withoutScript(await renderPanelToString(terminal.descriptor, options()));
      expect(page.querySelector(".meridian-uiview-meta")?.textContent).toMatch(/connects when this page becomes interactive/);
      expect(page.querySelector(".xterm")).toBeNull();
      expect(socket).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
    const stream = withoutScript(await renderPanelToString(streamFixture, options()));
    expect(stream.body.textContent).toMatch(/not live|unavailable|stream/i);
  });

  it("leaves selectable rows out of the tab order until script loads", async () => {
    const page = withoutScript(await renderPanelToString(tableWithActionsFixture, options()));
    const rows = [...page.querySelectorAll("m-table-panel tbody tr")];
    expect(rows).toHaveLength(2);
    // Selecting a row needs script, like the buttons beside it: nothing to tab onto.
    expect(rows.filter((row) => row.hasAttribute("tabindex") || row.hasAttribute("aria-selected"))).toEqual([]);
    expect(page.querySelectorAll("[tabindex]:not(a)")).toHaveLength(0);
    expect(page.querySelectorAll("button:not([disabled])")).toHaveLength(0);
  });

  it("omits the descriptor on request", async () => {
    const markup = await renderPanelToString(snippetFixture, { ...options(), embedDescriptor: false });
    expect(markup).not.toContain("descriptor=");
    expect(markup.startsWith(`<${PANEL_TAGS.snippet}`)).toBe(true);
  });
});

describe("renderViewToString", () => {
  it("emits the layout as declarative shadow DOM with sections in the light DOM", async () => {
    const markup = await renderViewToString(view("twoColumn"), viewOptions());
    expect(markup).toContain(`<m-layout-two-column class="meridian-uiview-view-body meridian-uiview-two-column"><template shadowrootmode="open">${LAYOUT_TEMPLATES["m-layout-two-column"]}</template>`);
    const page = withoutScript(markup);
    const layout = page.querySelector("m-layout-two-column")!;
    const template = layout.firstElementChild as HTMLTemplateElement;
    expect([...template.content.querySelectorAll("*")].map((node) => node.localName).sort()).toEqual(["slot", "slot", "style"]);
    const [main, side] = [...layout.children].slice(1);
    expect(main.getAttribute("slot")).toBeNull();
    expect(side.getAttribute("slot")).toBe("sidebar");
    expect(main.querySelector("m-table-panel tbody tr")?.textContent).toContain("acme/web");
    expect(side.querySelector("m-snippet-panel pre")?.textContent).toContain('"demo"');
  });

  it("is usable with script disabled: readable, navigable, and without dead controls", async () => {
    const markup = themeElementMarkup({ light: { accent: "#0a58ca", bg: "#ffffff" } }, "light",
      await renderViewToString(view("twoColumn"), viewOptions()));
    if (process.env.MERIDIAN_WRITE_SSR_PAGE) {
      mkdirSync(dirname(process.env.MERIDIAN_WRITE_SSR_PAGE), { recursive: true });
      writeFileSync(process.env.MERIDIAN_WRITE_SSR_PAGE,
        `<!doctype html><html><head><meta charset="utf-8"><title>Team overview</title><style>${ELEMENTS_CSS}</style></head><body>${markup}</body></html>`);
    }
    const page = withoutScript(markup);
    // Readable: the view title, every section, fetched rows and static content.
    expect(page.querySelector(".meridian-uiview-view-title")?.textContent).toBe("Team overview");
    expect([...page.querySelectorAll<HTMLElement>("[data-slot]")].map((section) => section.dataset.slot)).toEqual(["users", "docs", "config"]);
    expect(page.querySelectorAll("m-table-panel tbody tr")).toHaveLength(2);
    expect(page.body.textContent).toContain("acme/api");
    expect(page.querySelector("m-grammar-panel strong")?.textContent).toBe("every");
    expect(page.body.textContent).not.toContain("Loading…");
    // Navigable: host-resolved links are real anchors.
    expect([...page.querySelectorAll("m-table-panel tbody a")].map((a) => a.getAttribute("href"))).toEqual(["/builds/acme/web", "/builds/acme/api"]);
    // Honest: script-wired controls are present but disabled.
    const buttons = [...page.querySelectorAll("button")];
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every((button) => button.hasAttribute("disabled"))).toBe(true);
    // Themed and laid out by markup alone.
    expect(page.querySelector<HTMLElement>("m-theme")!.style.getPropertyValue("--mer-accent")).toBe("#0a58ca");
    expect(page.querySelector("m-layout-two-column > template[shadowrootmode=open]")).not.toBeNull();
    expect(page.querySelector('script:not([type="text/plain"])')).toBeNull();
  });

  it("draws every tab's section in order when no script can switch tabs", async () => {
    const page = withoutScript(await renderViewToString(view("tabbed"), viewOptions()));
    expect(page.querySelector('[role="tablist"]')).toBeNull();
    const sections = [...page.querySelectorAll<HTMLElement>("m-layout-tabbed > [data-slot]")];
    expect(sections.map((section) => section.dataset.tabLabel)).toEqual(["Users", "Config", "Docs"]);
    expect(sections.every((section) => !section.hidden && !!section.querySelector(".meridian-uiview-slot-title"))).toBe(true);
    expect(page.querySelector("m-snippet-panel pre")).not.toBeNull();
    expect(page.querySelector("m-grammar-panel strong")).not.toBeNull();
  });
});

describe("upgrade after a server render", () => {
  it("renders a server-rendered panel again from its attribute once a host is attached", async () => {
    const markup = await renderPanelToString(tableWithActionsFixture, options());
    document.body.innerHTML = `<m-host>${markup}</m-host>`;
    registerMeridianElements();
    const element = document.querySelector<MPanel>("m-table-panel")!;
    await element.rendered;
    // No host yet: the server's rows stay on screen, controls stay disabled.
    expect(element.state).toBe("pending");
    expect(element.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(element.querySelectorAll("button:not([disabled])")).toHaveLength(0);

    document.querySelector<MHost>("m-host")!.host = options();
    await element.rendered;
    expect(element.state).toBe("ready");
    // The live render puts selectable rows back in the tab order.
    expect(element.querySelectorAll("tbody tr[tabindex][aria-selected]")).toHaveLength(2);
    expect(element.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(element.querySelectorAll("button:not([disabled])").length).toBeGreaterThan(0);
  });

  it("upgrades a server-rendered view: live tabs replace the static sections", async () => {
    document.body.innerHTML = `<m-host>${await renderViewToString(view("tabbed"), viewOptions())}</m-host>`;
    registerMeridianElements();
    const element = document.querySelector<MView>("m-view")!;
    document.querySelector<MHost>("m-host")!.host = options();
    await element.rendered;
    expect(element.state).toBe("ready");
    const layout = element.querySelector("m-layout-tabbed")!;
    expect(layout.querySelector(":scope > template")).toBeNull();
    expect(layout.shadowRoot!.innerHTML).toBe(LAYOUT_TEMPLATES["m-layout-tabbed"]);
    expect(layout.querySelectorAll('[role="tab"]')).toHaveLength(3);
    expect(layout.querySelectorAll('[role="tabpanel"]:not([hidden])')).toHaveLength(1);
  });
});

// @vitest-environment jsdom

import { create, fromBinary, fromJson } from "@bufbuild/protobuf";
import { describe, expect, it, vi } from "vitest";
import { RpcCallSchema } from "@meridian-ux/proto-ts/proto/rpc_pb.js";
import {
  SlotSchema,
  TabbedLayoutSchema,
  ViewDescriptorSchema,
} from "@meridian-ux/proto-ts/proto/view_pb.js";
import { disposeView, renderView } from "../src/uiview/view_renderer.js";
import { mermaidGrammarFixture } from "./fixtures.js";

const context = { currentResourcePath: null, uiIdentity: null, selectedRow: null, formValues: {} };
const wasm = {
  renderTable: () => [],
  buildPopulateRequest: () => ({}),
  readPath: () => null,
  buildRequest: () => ({}),
  renderTablePanel: () => [],
  formatLroMetadata: () => "",
};

describe("renderView nested composition", () => {
  it("releases the shared view-node budget when a nested tab unmounts", async () => {
    const root = document.createElement("div");
    await renderView({ root, wasm, context, invoker: { invoke: async () => ({}) }, view: create(ViewDescriptorSchema, {
      layout: { mode: { case: "tabbed", value: {} } }, slots: [
        { id: "large", placement: { tabLabel: "Nested" }, subView: { slots: Array.from({ length: 498 }, (_, i) => ({ id: `deep-${i}`, title: `Region ${i}` })) } },
        { id: "other", placement: { tabLabel: "Other" } },
      ],
    }) });
    try {
      const tabs = root.querySelectorAll<HTMLButtonElement>(':scope > .meridian-uiview-view-body > [role="tablist"] > button');
      expect(root.querySelector('[data-slot="deep-497"]')).not.toBeNull();
      tabs[1].click(); tabs[0].click();
      await vi.waitFor(() => expect(root.querySelector('[data-slot="deep-497"]')).not.toBeNull());
      expect(root.querySelector('[role="alert"]')).toBeNull();
    } finally { disposeView(root); }
  });

  it.each(["cycle", "depth", "wide"])("rejects a %s composition before fetching", async kind => {
    let view = create(ViewDescriptorSchema, { slots: [{ id: "leaf", panel: { body: { case: "table", value: { populate: { service: "demo", method: "List" } } } } }] });
    if (kind === "cycle") view.slots[0].subView = view;
    if (kind === "depth") for (let i = 0; i < 65; i++) view = create(ViewDescriptorSchema, { slots: [{ id: "nested", subView: view }] });
    if (kind === "wide") view.slots = Array.from({ length: 1001 }, (_, i) => create(SlotSchema, { id: String(i) }));
    const root = document.createElement("div"), invoke = vi.fn(async () => ({}));
    await renderView({ root, wasm, context, invoker: { invoke }, view });
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("composition limit");
    expect(invoke).not.toHaveBeenCalled(); disposeView(root);
  });

  it("recursively disposes nested subscriptions when a gate closes", async () => {
    const root = document.createElement("div"), close = vi.fn(), subscribe = vi.fn(() => ({ close }));
    const view = create(ViewDescriptorSchema, { layout: { mode: { case: "tabbed", value: {} } }, slots: [{
      id: "gated", placement: { tabLabel: "Live section" }, dependsOnSelectionKey: "scope", subView: {
        slots: [{ id: "stream", panel: { body: { case: "stream", value: { subscribe: { service: "demo.Logs", method: "Watch" } } } } }],
      },
    }] });
    const opts = { root, view, wasm: { ...wasm, WasmPayloadBudget: class { admit() { return 0; } } }, invoker: { invoke: async () => ({}) }, streamInvoker: { subscribe } };
    await renderView({ ...opts, context: { ...context, selections: { scope: "open" } } });
    expect(subscribe).toHaveBeenCalledOnce();
    await renderView({ ...opts, context: { ...context, selections: {} } });
    expect(close).toHaveBeenCalledOnce();
    expect(root.querySelector('[role="tab"]')?.textContent).toBe("Live section");
    expect(root.textContent).toContain("Make a selection");
    disposeView(root); expect(close).toHaveBeenCalledOnce();
  });

  it("renders a static nested view in preference to its legacy panel", async () => {
    const root = document.createElement("div"), invoke = vi.fn(async () => ({}));
    await renderView({ root, wasm, context, invoker: { invoke }, view: create(ViewDescriptorSchema, {
      title: "Outer", slots: [{ id: "nested", panel: { title: "Legacy panel" }, subView: {
        title: "Nested heading", slots: [{ id: "inner", title: "Nested region" }],
      } }],
    }) });
    try {
      expect(root.textContent).toContain("Nested heading");
      expect(root.textContent).toContain("Nested region");
      expect(root.textContent).not.toContain("Legacy panel");
      expect(invoke).not.toHaveBeenCalled();
    } finally { disposeView(root); }
  });

  it.each([undefined, null, "", false, 0])("keeps a falsey selection gate closed (%s) without fetching", async value => {
    const root = document.createElement("div"), invoke = vi.fn(async () => ({}));
    await renderView({ root, wasm, context: { ...context, selections: value === undefined ? {} : { scope: value } }, invoker: { invoke }, view: create(ViewDescriptorSchema, {
      slots: [{ id: "scoped", title: "Scoped", dependsOnSelectionKey: "scope", dependsOnPlaceholder: "Choose a scope first", panel: {
        body: { case: "table", value: { populate: { service: "demo.Scoped", method: "List" } } },
      } }],
    }) });
    try {
      expect(invoke).not.toHaveBeenCalled();
      expect(root.textContent).toContain("Choose a scope first");
      expect(root.querySelector('[data-awaiting-selection="scope"]')).not.toBeNull();
    } finally { disposeView(root); }
  });
});

describe("renderView grid regions", () => {
  const grid = (provenance: boolean) => fromJson(ViewDescriptorSchema, {
    id: "screen", title: "Screen",
    ...(provenance ? { provenance: { sourceKind: "design-tool", fileKey: "file-key-1", nodeId: "node-9:1", version: "rev-3" } } : {}),
    layout: { grid: { columns: 3,
      regions: [
        { id: "summary", label: "Summary", role: "REGION_ROLE_SUMMARY", columns: 4 },
        { id: "nav", label: "Sections", role: "REGION_ROLE_NAVIGATION", columnSpan: 1 },
        { id: "main", role: "REGION_ROLE_MAIN", columnSpan: 2 },
        { id: "rail", label: "Details", role: "REGION_ROLE_SUPPORTING", columnSpan: 5 },
        { id: "vacant", label: "Vacant" }],
      rules: [{ sizeClass: "SIZE_CLASS_MEDIUM", columns: 2, spans: [{ region: "nav", columnSpan: 2 }] }] } },
    slots: [
      { id: "late", position: 9, title: "Late", placement: { region: "summary", columnSpan: 3 } },
      { id: "early", position: 1, title: "Early", placement: { region: "rail" } },
      { id: "links", position: 5, title: "Links", placement: { region: "nav" } },
      { id: "stray", position: 2, title: "Stray", placement: { region: "undeclared" },
        ...(provenance ? { panel: { panelId: "p", title: "Stray panel", provenance: { sourceKind: "design-tool", fileKey: "file-key-2" } } } : { panel: { panelId: "p", title: "Stray panel" } }) },
      { id: "top", position: 7, title: "Top", placement: { headerRow: true, region: "rail" } }],
  });
  const render = async (provenance = true) => {
    const root = document.createElement("div");
    await renderView({ root, wasm, context, invoker: { invoke: vi.fn(async () => ({})) }, view: grid(provenance) });
    return root;
  };

  it("draws named regions in declared order with platform landmarks", async () => {
    const root = await render();
    try {
      const regions = [...root.querySelectorAll<HTMLElement>("[data-region]")];
      expect(regions.map(region => [region.tagName, region.dataset.region, region.dataset.regionRole, region.getAttribute("aria-label")])).toEqual([
        ["SECTION", "summary", "summary", "Summary"], ["NAV", "nav", "navigation", "Sections"],
        ["DIV", "main", "main", null], ["ASIDE", "rail", "supporting", "Details"]]);
      // Region order, not position order; the header-row slot stays in the header.
      expect([...root.querySelectorAll("[data-slot]")].map(slot => slot.getAttribute("data-slot"))).toEqual(["top", "late", "links", "stray", "early"]);
      expect(root.querySelector("header [data-slot=top]")).not.toBeNull();
      expect(root.textContent).not.toContain("Vacant");
    } finally { disposeView(root); }
  });

  it("names every navigation and supporting landmark, from the region id when unlabeled", async () => {
    const root = document.createElement("div");
    await renderView({ root, wasm, context, invoker: { invoke: vi.fn(async () => ({})) }, view: fromJson(ViewDescriptorSchema, {
      id: "unlabeled", title: "Unlabeled",
      layout: { grid: { columns: 3, regions: [
        { id: "primary-nav", role: "REGION_ROLE_NAVIGATION" },
        { id: "section-nav", role: "REGION_ROLE_NAVIGATION" },
        { id: "main", role: "REGION_ROLE_MAIN" },
        { id: "aside-rail", role: "REGION_ROLE_SUPPORTING" }] } },
      slots: ["primary-nav", "section-nav", "main", "aside-rail"].map((region, position) =>
        ({ id: `s-${region}`, position, title: region, placement: { region } })),
    }) });
    try {
      // Two unnamed <nav>s would be identical landmarks to a screen reader.
      const regions = [...root.querySelectorAll<HTMLElement>("[data-region]")];
      expect(regions.map(region => [region.tagName, region.getAttribute("aria-label")])).toEqual([
        ["NAV", "primary-nav"], ["NAV", "section-nav"], ["DIV", null], ["ASIDE", "aside-rail"]]);
    } finally { disposeView(root); }
  });

  it("carries only track counts per size class, never lengths", async () => {
    const root = await render();
    try {
      const vars = (element: HTMLElement, name: string) => ["compact", "medium", "expanded"].map(key => element.style.getPropertyValue(`${name}-${key}`));
      const tracks = root.querySelector<HTMLElement>(".meridian-uiview-grid")!;
      expect(root.querySelector(".meridian-uiview-grid-scope")).toBe(tracks.parentElement);
      expect(vars(tracks, "--mer-grid-columns")).toEqual(["1", "2", "3"]);
      const span = (id: string) => vars(root.querySelector<HTMLElement>(`[data-region=${id}]`)!, "--mer-region-span");
      expect(span("summary")).toEqual(["1", "2", "3"]); // 0 means the full row
      expect(span("nav")).toEqual(["1", "2", "1"]);     // the MEDIUM rule overrides
      expect(span("main")).toEqual(["1", "2", "2"]);
      expect(span("rail")).toEqual(["1", "2", "3"]);    // an oversized span clamps
      const tiles = root.querySelector<HTMLElement>("[data-region=summary] > .meridian-uiview-region-body")!;
      expect([tiles.style.getPropertyValue("--mer-region-columns-medium"), tiles.style.getPropertyValue("--mer-region-columns-expanded")]).toEqual(["2", "4"]);
      const late = root.querySelector<HTMLElement>("[data-slot=late]")!;
      expect([late.style.getPropertyValue("--mer-tile-span-medium"), late.style.getPropertyValue("--mer-tile-span-expanded")]).toEqual(["2", "3"]);
      expect(root.innerHTML).not.toMatch(/\d(px|rem|em|%)/);
    } finally { disposeView(root); }
  });

  it("treats design provenance as passive metadata", async () => {
    const withProvenance = await render(true), without = await render(false);
    try {
      expect(withProvenance.innerHTML).toBe(without.innerHTML);
      for (const hidden of ["design-tool", "file-key-1", "file-key-2", "node-9:1", "rev-3"]) expect(withProvenance.innerHTML).not.toContain(hidden);
    } finally { disposeView(withProvenance); disposeView(without); }
  });

  it("draws a grid with no regions as a position-ordered stack", async () => {
    const view = grid(false);
    if (view.layout?.mode.case === "grid") view.layout.mode.value.regions = [];
    const root = document.createElement("div");
    await renderView({ root, wasm, context, invoker: { invoke: async () => ({}) }, view });
    try {
      expect(root.querySelector("[data-region], .meridian-uiview-grid")).toBeNull();
      expect([...root.querySelectorAll("[data-slot]")].map(slot => slot.getAttribute("data-slot"))).toEqual(["top", "early", "stray", "links", "late"]);
    } finally { disposeView(root); }
  });
});

describe("renderView tab keyboard navigation", () => {
  it.each(["list", "stacked", "tabbed", "twoColumn"] as const)("partitions header rows under %s without inventing unlabeled tabs", async mode => {
    const root = document.createElement("div");
    await renderView({ root, wasm, context, invoker: { invoke: async () => ({}) }, view: create(ViewDescriptorSchema, {
      layout: { mode: { case: mode, value: {} } }, slots: [
        { id: "last", position: 2, title: "Last" },
        { id: "header", position: 5, title: "Header", placement: { headerRow: true, tabLabel: "Not a tab" } },
        { id: "first", position: 1, title: "First" },
        { id: "tied", position: 1, title: "Tied" },
      ],
    }) });
    expect([...root.querySelectorAll("header [data-slot]")].map(section => (section as HTMLElement).dataset.slot)).toEqual(["header"]);
    expect([...root.querySelectorAll(".meridian-uiview-view-body [data-slot]")].map(section => (section as HTMLElement).dataset.slot)).toEqual(["first", "tied", "last"]);
    expect(root.querySelector('[role="tablist"]')).toBeNull();
    disposeView(root);
  });

  it("keeps reused slot IDs unique across view roots and expands unlabeled regions", async () => {
    const roots = [document.createElement("div"), document.createElement("div")];
    document.body.append(...roots);
    try {
      for (const root of roots) await renderView({ root, wasm, context, invoker: { invoke: async () => ({}) }, view: create(ViewDescriptorSchema, {
        layout: { mode: { case: "tabbed", value: {} } }, slots: [
          { id: "same", title: "Region" },
          { id: "same", placement: { tabLabel: "One" } },
          { id: "same", placement: { tabLabel: "Two" } },
        ],
      }) });
      const controls = roots.flatMap(root => [...root.querySelectorAll<HTMLElement>('[role="tab"],[role="tabpanel"]')]);
      expect(new Set(controls.map(control => control.id)).size).toBe(8);
      for (const root of roots) expect(root.querySelectorAll('[data-slot="same"]')).toHaveLength(2); // Region + selected tab only.
    } finally { for (const root of roots) { disposeView(root); root.remove(); } }
  });

  it("closes a hidden stream and view disposal is idempotent", async () => {
    const root = document.createElement("div"), close = vi.fn(), subscribe = vi.fn(() => ({ close }));
    await renderView({ root, wasm: { ...wasm, WasmPayloadBudget: class { admit() { return 0; } } }, context,
      invoker: { invoke: async () => ({}) }, streamInvoker: { subscribe }, view: create(ViewDescriptorSchema, {
        layout: { mode: { case: "tabbed", value: {} } }, slots: [
          { id: "live", placement: { tabLabel: "Live" }, panel: { body: { case: "stream", value: { subscribe: { service: "demo.Logs", method: "Watch" } } } } },
          { id: "other", title: "Other", placement: { tabLabel: "Other" } },
        ],
      }) });
    expect(subscribe).toHaveBeenCalledOnce();
    root.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
    expect(close).toHaveBeenCalledOnce();
    root.querySelectorAll<HTMLButtonElement>('[role="tab"]')[0].click();
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalledTimes(2));
    disposeView(root); disposeView(root);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("stops an obsolete render after a pending header and disables detached actions", async () => {
    const root = document.createElement("div");
    let finish!: (value: object) => void;
    const invoke = vi.fn((_service: string, method: string, _request: object) => method === "Header" ? new Promise<object>(resolve => { finish = resolve; }) : Promise.resolve({}));
    const old = renderView({ root, wasm, context, invoker: { invoke }, admission: "unrestricted", view: create(ViewDescriptorSchema, {
      title: "Old view", affordances: { items: [{ label: "Old action", invoke: { case: "rpc", value: { service: "demo", method: "Mutate" } } }] }, slots: [
        { id: "header", placement: { headerRow: true }, panel: { body: { case: "table", value: { populate: { service: "demo", method: "Header" } } } } },
        { id: "never", panel: { body: { case: "table", value: { populate: { service: "demo", method: "Never" } } } } },
      ],
    }) });
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledOnce());
    const detached = root.querySelector<HTMLButtonElement>("button")!;
    await renderView({ root, wasm, context, invoker: { invoke }, view: create(ViewDescriptorSchema, { title: "Replacement" }) });
    finish({}); await old; detached.click();
    expect(invoke).toHaveBeenCalledOnce();
    expect(root.textContent).toContain("Replacement");
    expect(root.textContent).not.toContain("Old view");
    disposeView(root);
  });

  it("uses manual activation, roving focus, and associated panels", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const view = create(ViewDescriptorSchema, {
      id: "settings",
      title: "Settings",
      layout: { mode: { case: "tabbed", value: create(TabbedLayoutSchema, {}) } },
      slots: [
        create(SlotSchema, { id: "general", title: "General", placement: { tabLabel: "General", tabPosition: 0 } }),
        create(SlotSchema, { id: "advanced", title: "Advanced", placement: { tabLabel: "Advanced", tabPosition: 1 } }),
      ],
    });
    await renderView({
      root,
      view,
      wasm,
      context,
      invoker: { invoke: async () => ({}) },
    });

    const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1]);
    tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0]);
    tabs[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await vi.waitFor(() => expect(tabs[1].getAttribute("aria-selected")).toBe("true"));
    tabs[1].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    for (const tab of tabs) {
      const panel = document.getElementById(tab.getAttribute("aria-controls")!)!;
      expect(panel.getAttribute("aria-labelledby")).toBe(tab.id);
    }
    disposeView(root); root.remove();
  });

  it("partitions header/persistent regions, orders labeled tabs, and fetches only activated content", async () => {
    const root = document.createElement("div"), invoke = vi.fn(async (_service: string, _method: string, _request: object) => ({}));
    const table = (method: string) => ({ body: { case: "table" as const, value: { populate: { service: "demo.Read", method }, rowsField: "items" } } });
    await renderView({ root, wasm, context, invoker: { invoke }, view: create(ViewDescriptorSchema, {
      title: "Sections", layout: { mode: { case: "tabbed", value: {} } }, slots: [
        { id: "second", position: 0, placement: { tabLabel: "Second", tabPosition: 2 }, panel: table("Second") },
        { id: "header", position: 4, title: "Header region", placement: { headerRow: true, tabLabel: "Not a tab" } },
        { id: "summary", position: 2, title: "Persistent summary", panel: table("Summary") },
        { id: "first", position: 3, placement: { tabLabel: "First", tabPosition: 1 }, panel: table("First") },
      ],
    }) });
    try {
      expect(root.querySelector("header [data-slot=header]")).not.toBeNull();
      expect(root.querySelector(".meridian-uiview-view-body [data-slot=header]")).toBeNull();
      const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      expect(tabs.map(tab => tab.textContent)).toEqual(["First", "Second"]);
      expect(root.querySelector('[data-slot="summary"]')!.closest('[role="tabpanel"]')).toBeNull();
      expect(invoke.mock.calls.map(call => call[1])).toEqual(["Summary", "First"]);
      tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      expect(invoke).toHaveBeenCalledTimes(2);
      tabs[1].click();
      await vi.waitFor(() => expect(invoke.mock.calls.map(call => call[1])).toEqual(["Summary", "First", "Second"]));
      expect(root.querySelector('[data-slot="summary"]')).not.toBeNull();
      expect(root.querySelector('[data-slot="first"]')).toBeNull();
    } finally { disposeView(root); }
  });
});

describe("renderView admission", () => {
  it.each(["view", "slot"])("passes %s action bindings and current context through actual Rust, not the host builder", async (location) => {
    const root = document.createElement("div");
    const call = create(RpcCallSchema, { service: "demo.Items", method: "Save", bindings: [
      { requestField: "kind", source: { case: "literal", value: "item" } },
      { requestField: "enabled", source: { case: "formField", value: "enabled" } },
      { requestField: "count", source: { case: "formField", value: "count" } },
      { requestField: "record", source: { case: "nested", value: { fields: [
        { requestField: "id", source: { case: "rowField", value: "id" } },
      ] } } },
    ] });
    const action = { label: "Save", invoke: { case: "rpc" as const, value: call } };
    const current = { ...context, selectedRow: { id: "first" }, formValues: { enabled: false, count: 0 } };
    const buildRequest = vi.fn((bytes: Uint8Array, ctx: typeof current) => {
      expect(fromBinary(RpcCallSchema, bytes)).toEqual(call);
      expect(ctx).toBe(current);
      return new Map<string, unknown>([["kind", "item"], ["record", new Map([["id", ctx.selectedRow.id]])],
        ["enabled", ctx.formValues.enabled], ["count", ctx.formValues.count]]);
    });
    const invoke = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({});
    await renderView({ root, context: current, wasm: { ...wasm, buildRequest }, admission: "unrestricted",
      invoker: { invoke }, view: create(ViewDescriptorSchema, location === "view"
        ? { affordances: { items: [action] } } : { slots: [{ id: "details", affordances: { items: [action] } }] }),
    });
    root.querySelector("button")!.click();
    await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toBe("Action failed. Try again with the current context."));
    current.selectedRow = { id: "second" };
    root.querySelector("button")!.click();
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
    expect(invoke.mock.calls.map(args => args[2])).toEqual([
      { kind: "item", record: { id: "first" }, enabled: false, count: 0 },
      { kind: "item", record: { id: "second" }, enabled: false, count: 0 },
    ]);
    expect(buildRequest).not.toHaveBeenCalled();
  });

  it("denies bound actions before request building or transport", async () => {
    const root = document.createElement("div");
    const buildRequest = vi.fn();
    const invoke = vi.fn();
    const onDenied = vi.fn();
    await renderView({ root, wasm: { ...wasm, buildRequest }, context, invoker: { invoke }, admission: { onDenied },
      view: create(ViewDescriptorSchema, { affordances: { items: [{ label: "Save", invoke: { case: "rpc", value: { service: "demo.Items", method: "Save",
        bindings: [{ requestField: "kind", source: { case: "literal", value: "item" } }] } } }] } }),
    });
    root.querySelector("button")!.click();
    await vi.waitFor(() => expect(onDenied).toHaveBeenCalledTimes(1));
    expect(buildRequest).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });
  it("exposes failures and permits retry with the unchanged request", async () => {
    const root = document.createElement("div");
    const calls: unknown[] = [];
    await renderView({ root, wasm, context, admission: "unrestricted",
      view: create(ViewDescriptorSchema, { affordances: { items: [{ label: "Save", invoke: { case: "rpc", value: { service: "demo.Items", method: "Save" } } }] } }),
      invoker: { invoke: async (...args) => { calls.push(args); if (calls.length === 1) throw new Error("<b>offline</b>"); return {}; } },
    });
    const button = root.querySelector("button")!;
    button.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(root.querySelector('[role="alert"]')?.textContent).toBe("Action failed. Try again with the current context.");
    expect(button.dataset.error).toBeUndefined();
    expect(root.querySelector("b")).toBeNull();
    button.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(calls).toEqual([["demo.Items", "Save", {}], ["demo.Items", "Save", {}]]);
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(root.querySelector('[role="status"]')?.textContent).toBe("Action completed.");
  });
  it("gates view-level call actions as mutations", async () => {
    const root = document.createElement("div");
    const calls: string[] = [];
    const view = create(ViewDescriptorSchema, {
      id: "orders",
      title: "Orders",
      affordances: { items: [{ id: "delete", label: "Delete", invoke: { case: "rpc", value: { service: "acme.Orders", method: "DeleteOrder" } } }] },
      layout: { mode: { case: "list", value: {} } },
    });
    await renderView({
      root,
      view,
      wasm,
      context,
      invoker: {
        invoke: async (_service, method) => {
          calls.push(method);
          return {};
        },
      },
      admission: {},
    });

    const button = root.querySelector(".meridian-uiview-actions button") as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(root.querySelector(".mer-action-feedback")?.textContent).toBe("Unavailable: this action is not permitted.");
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(calls).toEqual([]);
    expect(button.dataset.error).toBeUndefined();
    expect(root.querySelector('[role="alert"]')?.textContent).toMatch(/Action denied/);
  });

  it("forwards a view action only when its method is explicitly allowed", async () => {
    const root = document.createElement("div");
    const calls: string[] = [];
    const view = create(ViewDescriptorSchema, {
      id: "orders",
      title: "Orders",
      affordances: { items: [{ id: "archive", label: "Archive", invoke: { case: "rpc", value: { service: "acme.Orders", method: "ArchiveOrder" } } }] },
      layout: { mode: { case: "list", value: {} } },
    });
    await renderView({
      root,
      view,
      wasm,
      context,
      invoker: {
        invoke: async (_service, method) => {
          calls.push(method);
          return {};
        },
      },
      admission: { mutations: ["acme.Orders/ArchiveOrder"] },
    });

    (root.querySelector(".meridian-uiview-actions button") as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual(["ArchiveOrder"]);
  });
});

describe("renderView host capability forwarding", () => {
  it("forwards renderGrammar into a grammar panel nested in a slot", async () => {
    const root = document.createElement("div");
    const seen: string[] = [];
    const view = create(ViewDescriptorSchema, {
      id: "dashboard",
      title: "Dashboard",
      layout: { mode: { case: "list", value: {} } },
      slots: [
        create(SlotSchema, {
          id: "flow",
          panel: mermaidGrammarFixture,
        }),
      ],
    });

    await renderView({
      root,
      view,
      wasm,
      context,
      invoker: { invoke: async () => ({}) },
      renderGrammar: ({ language, source }) => {
        seen.push(`${language}:${source}`);
        const hostOutput = document.createElement("div");
        hostOutput.className = "host-view-grammar";
        return hostOutput;
      },
    });

    expect(seen).toEqual(["mermaid:graph TD; A-->B"]);
    expect(root.querySelector(".host-view-grammar")).toBeTruthy();
    expect(root.querySelector(".mer-grammar-fallback")).toBeNull();
  });
});

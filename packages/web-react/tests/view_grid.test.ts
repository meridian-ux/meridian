// @vitest-environment jsdom
// Layout.grid through the shared React composition tier (the same structure for
// every kit): named regions, size-class track counts, and passive provenance.
import { fromJson } from "@bufbuild/protobuf";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ViewDescriptorSchema } from "@meridian-ux/proto-ts/proto/view_pb.js";
import type { RpcInvoker } from "@meridian-ux/schemas/uiview";

import { htmlKit } from "../src/html_kit.js";
import { shadcnKit } from "../src/shadcn_kit.js";
import type { ComponentKit } from "../src/component_kit.js";
import { MeridianProvider } from "../src/provider.js";
import { ViewRenderer } from "../src/view_renderer.js";

const invoker: RpcInvoker = { invoke: async () => ({}) };
const adhoc = {};

describe("ViewRenderer grid regions", () => {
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
    slots: ([["late", 9, { region: "summary", columnSpan: 3 }], ["early", 1, { region: "rail" }], ["links", 5, { region: "nav" }],
      ["stray", 2, { region: "undeclared" }], ["top", 7, { headerRow: true, region: "rail" }]] as const).map(([id, position, placement]) => ({
      id, position, title: id, placement, panel: { panelId: id, title: `Panel ${id}`, action: { action: { label: `Open ${id}`, uri: "/x" } },
        ...(provenance ? { provenance: { sourceKind: "design-tool", fileKey: "file-key-2" } } : {}) } })),
  });
  const markup = (kit: ComponentKit, provenance = true) =>
    renderToStaticMarkup(createElement(MeridianProvider, { kit, invoker, adhoc, children: createElement(ViewRenderer, { view: grid(provenance) }) }));

  it.each([htmlKit, shadcnKit])("$id draws named regions, size-class track counts and passive provenance", kit => {
    const html = markup(kit);
    const document = new DOMParser().parseFromString(html, "text/html");
    const regions = [...document.querySelectorAll<HTMLElement>("[data-region]")];
    expect(regions.map(region => [region.tagName, region.dataset.region, region.dataset.regionRole, region.getAttribute("aria-label")])).toEqual([
      ["SECTION", "summary", "summary", "Summary"], ["NAV", "nav", "navigation", "Sections"],
      ["DIV", "main", "main", null], ["ASIDE", "rail", "supporting", "Details"]]);
    expect([...document.querySelectorAll("[data-slot]")].map(slot => slot.getAttribute("data-slot"))).toEqual(["top", "late", "links", "stray", "early"]);
    expect(document.querySelector("header [data-slot=top]")).not.toBeNull();
    const vars = (element: HTMLElement, name: string) => ["compact", "medium", "expanded"].map(key => element.style.getPropertyValue(`${name}-${key}`));
    expect(vars(document.querySelector<HTMLElement>(".mer-grid")!, "--mer-grid-columns")).toEqual(["1", "2", "3"]);
    expect(vars(document.querySelector<HTMLElement>("[data-region=nav]")!, "--mer-region-span")).toEqual(["1", "2", "1"]);
    expect(vars(document.querySelector<HTMLElement>("[data-region=rail]")!, "--mer-region-span")).toEqual(["1", "2", "3"]);
    const late = document.querySelector<HTMLElement>("[data-slot=late]")!.parentElement!;
    expect([late.style.getPropertyValue("--mer-tile-span-medium"), late.style.getPropertyValue("--mer-tile-span-expanded")]).toEqual(["2", "3"]);
    expect(html).not.toContain("Vacant");
    for (const hidden of ["design-tool", "file-key-1", "file-key-2", "node-9:1", "rev-3"]) expect(html).not.toContain(hidden);
    expect(html).toBe(markup(kit, false));
  });

  it.each([htmlKit, shadcnKit])("$id names every navigation and supporting landmark, from the region id when unlabeled", kit => {
    const view = fromJson(ViewDescriptorSchema, {
      id: "unlabeled", title: "Unlabeled",
      layout: { grid: { columns: 3, regions: [
        { id: "primary-nav", role: "REGION_ROLE_NAVIGATION" },
        { id: "section-nav", role: "REGION_ROLE_NAVIGATION" },
        { id: "main", role: "REGION_ROLE_MAIN" },
        { id: "aside-rail", role: "REGION_ROLE_SUPPORTING" }] } },
      slots: ["primary-nav", "section-nav", "main", "aside-rail"].map((region, position) =>
        ({ id: `s-${region}`, position, title: region, placement: { region }, panel: { panelId: region, title: region } })),
    });
    const html = renderToStaticMarkup(createElement(MeridianProvider, { kit, invoker, adhoc, children: createElement(ViewRenderer, { view }) }));
    const document = new DOMParser().parseFromString(html, "text/html");
    // Two unnamed <nav>s would be identical landmarks to a screen reader.
    expect([...document.querySelectorAll<HTMLElement>("[data-region]")].map(region => [region.tagName, region.getAttribute("aria-label")])).toEqual([
      ["NAV", "primary-nav"], ["NAV", "section-nav"], ["DIV", null], ["ASIDE", "aside-rail"]]);
  });
});

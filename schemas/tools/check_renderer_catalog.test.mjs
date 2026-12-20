import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { check, checkCommittedCatalog } from "./check_renderer_catalog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => JSON.parse(readFileSync(join(ROOT, "conformance", name), "utf8"));

test("the committed renderer catalog is complete", () => {
  assert.deepEqual(checkCommittedCatalog(), []);
});

test("the private playground is an explicit external development consumer, not a public panel tier", () => {
  const catalog = read("renderer_catalog.json");
  const consumer = catalog.renderers.find(entry => entry.id === "playground");
  assert.equal(consumer.modality, "conversation");
  assert.equal(consumer.status, "development");
  assert.equal(consumer.source.kind, "external");
  assert.equal(consumer.source.repo, "meridian-internal");
  assert.match(consumer.source.note, /HTTP\/SSE/);
  assert.equal(Object.hasOwn(read("coverage.json").renderers, "playground"), false);
});

test("a shared-contract modality must list real renderer-owning modalities", () => {
  const coverage = read("coverage.json");
  assert.deepEqual(read("renderer_catalog.json").modalities.layout.renderers, ["panel", "conversation", "launchpad"]);
  for (const [renderers, pattern] of [
    [[], /layout" renderers must be a non-empty list/],
    ["panel", /layout" renderers must be a non-empty list/],
    [["panel", "missing"], /lists "missing"/],
    [["layout"], /lists "layout"/],
  ]) {
    const catalog = read("renderer_catalog.json");
    catalog.modalities.layout.renderers = renderers;
    assert.ok(check(catalog, coverage).some((error) => pattern.test(error)), String(renderers));
  }
  const owned = read("renderer_catalog.json");
  owned.renderers.push({ id: "layout-only", modality: "layout", status: "development", source: { kind: "external", repo: "elsewhere", note: "Fixture." } });
  assert.ok(check(owned, coverage).some((error) => /shared contract and cannot own renderer entries/.test(error)));
});

test("every coverage renderer needs a catalog row", () => {
  const catalog = read("renderer_catalog.json");
  const coverage = read("coverage.json");
  catalog.renderers = catalog.renderers.filter((entry) => entry.id !== "tui");
  assert.ok(check(catalog, coverage).some((error) => /coverage renderer "tui"/.test(error)));
});

test("a new panel catalog row needs a coverage declaration", () => {
  const catalog = read("renderer_catalog.json");
  const coverage = read("coverage.json");
  catalog.renderers.push({ id: "native-panel", modality: "panel", status: "development", source: { kind: "local", root: "packages/web", entrypoint: "src/uiview/renderer.ts" } });
  assert.ok(check(catalog, coverage).some((error) => /catalog panel renderer "native-panel"/.test(error)));
});

test("the local SwiftUI preview must have a coverage row", () => {
  const catalog = read("renderer_catalog.json");
  const coverage = read("coverage.json");
  const swiftui = catalog.renderers.find((entry) => entry.id === "swiftui");
  assert.equal(swiftui.status, "preview");
  assert.equal(swiftui.source.kind, "local");
  delete coverage.renderers.swiftui;
  assert.ok(check(catalog, coverage).some((error) => /catalog panel renderer "swiftui"/.test(error)));
});

test("the committed preview coverage row is complete", () => {
  const catalog = read("renderer_catalog.json");
  const coverage = read("coverage.json");
  assert.deepEqual(check(catalog, coverage), []);
});

test("local entrypoints cannot silently disappear", () => {
  const catalog = read("renderer_catalog.json");
  const coverage = read("coverage.json");
  catalog.renderers.find((entry) => entry.id === "chat-html").source.entrypoint = "src/missing-html.ts";
  catalog.renderers.find((entry) => entry.id === "chat-react").source.entrypoint = "src/missing-react.tsx";
  const errors = check(catalog, coverage);
  assert.ok(errors.some((error) => /chat-html: local entrypoint does not exist/.test(error)));
  assert.ok(errors.some((error) => /chat-react: local entrypoint does not exist/.test(error)));
});

test("external preview rows explain why they have no local path", () => {
  const catalog = read("renderer_catalog.json");
  const coverage = read("coverage.json");
  delete catalog.renderers.find((entry) => entry.id === "playground").source.note;
  assert.ok(check(catalog, coverage).some((error) => /playground: external source needs an explanatory note/.test(error)));
});

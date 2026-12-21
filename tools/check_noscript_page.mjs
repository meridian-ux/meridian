#!/usr/bin/env node
// Open a server-rendered Meridian page in Chromium with scripting disabled and
// check that it is usable: content visible, layout applied by declarative
// shadow DOM, theme inherited, links navigable, no enabled script-only control.
//
//   MERIDIAN_WRITE_SSR_PAGE=/tmp/page.html pnpm --filter @meridian-ux/web exec vitest run tests/server.test.ts
//   node tools/check_noscript_page.mjs /tmp/page.html [screenshot.png]
//
// Needs a Playwright installation with Chromium; it is not a dependency of the
// web package, so this is a manual check rather than a CI gate.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const [pagePath, screenshot] = process.argv.slice(2);
if (!pagePath) throw new Error("usage: check_noscript_page.mjs page.html [screenshot.png]");
const { chromium } = createRequire(import.meta.url)("playwright");

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1200, height: 800 } });
  const page = await context.newPage();
  const requests = [];
  await page.route("http://meridian.test/**", (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: "text/html", body: route.request().url().endsWith("/page") ? readFileSync(pagePath, "utf8") : "<h1>Build</h1>" });
  });
  await page.goto("http://meridian.test/page");

  const facts = await page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const layout = document.querySelector("m-layout-two-column");
    return {
      registered: !!customElements.get("m-panel"),
      shadowSlots: layout.shadowRoot ? layout.shadowRoot.querySelectorAll("slot").length : -1,
      strayTemplate: !!layout.querySelector(":scope > template"),
      layoutDisplay: getComputedStyle(layout).display,
      panelDisplay: getComputedStyle(document.querySelector("m-table-panel")).display,
      themeDisplay: getComputedStyle(document.querySelector("m-theme")).display,
      accent: getComputedStyle(document.querySelector("m-snippet-panel pre")).getPropertyValue("--mer-accent").trim(),
      mainRight: box(".meridian-uiview-col-main").right,
      sideLeft: box(".meridian-uiview-col-sidebar").left,
      sideSlot: document.querySelector(".meridian-uiview-col-sidebar").assignedSlot?.name,
      enabledButtons: document.querySelectorAll("button:not([disabled])").length,
      buttons: document.querySelectorAll("button").length,
    };
  });
  assert.equal(facts.registered, false, "no element is registered: script did not run");
  assert.equal(facts.shadowSlots, 2, "the parser attached the layout's declarative shadow root");
  assert.equal(facts.strayTemplate, false);
  assert.equal(facts.layoutDisplay, "flex");
  assert.equal(facts.panelDisplay, "block");
  assert.equal(facts.themeDisplay, "contents");
  assert.equal(facts.accent, "#0a58ca", "the theme reaches slotted content");
  assert.ok(facts.sideLeft >= facts.mainRight, "the sidebar sits beside the main column");
  assert.equal(facts.sideSlot, "sidebar");
  assert.ok(facts.buttons > 0);
  assert.equal(facts.enabledButtons, 0, "no script-only control is enabled");

  for (const text of ["Team overview", "Builds", "acme/web", "acme/api", "Succeeded", "Cursor config"])
    assert.ok(await page.getByText(text, { exact: true }).first().isVisible(), `"${text}" is visible`);
  if (screenshot) await page.screenshot({ path: screenshot, fullPage: true });

  await page.getByRole("link", { name: "acme/web" }).click();
  await page.waitForURL("**/builds/acme/web");
  assert.deepEqual(requests, ["/page", "/builds/acme/web"]);
  console.log(JSON.stringify(facts, null, 2));
  console.log("ok: the server-rendered page is usable with scripting disabled");
} finally {
  await browser.close();
}

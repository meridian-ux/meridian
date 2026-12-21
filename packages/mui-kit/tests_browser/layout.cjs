const fs = require("node:fs"), path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { fromBinary, toJson } = require("@bufbuild/protobuf");
const { StructSchema } = require("@bufbuild/protobuf/wkt");
const directory = path.resolve("schemas/conformance/layout");
const cases = toJson(StructSchema, fromBinary(StructSchema, fs.readFileSync(path.join(directory, "index.binpb")))).cases;
const kits = ["html", "shadcn", "mui-kit", "web-components"];

async function geometry(page, fixture, initial = true) {
  await page.evaluate(({ fixture, initial }) => {
    const root = document.getElementById("root");
    const bounds = root.getBoundingClientRect();
    if (document.documentElement.scrollWidth > innerWidth + 1) throw new Error("Composition overflows viewport horizontally");
    const slots = [...root.querySelectorAll("[data-slot]")];
    if (initial && JSON.stringify(slots.map(slot => slot.dataset.slot)) !== JSON.stringify(fixture.order)) throw new Error("Changed slot reading order");
    for (const slot of slots) {
      const box = slot.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0 || box.left < bounds.left - 1 || box.right > bounds.right + 1) throw new Error(`Clipped section ${slot.dataset.slot}`);
    }
    for (const tab of root.querySelectorAll('[role="tab"]')) {
      const box = tab.getBoundingClientRect();
      if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || tab.scrollWidth > tab.clientWidth + 1 || tab.scrollHeight > tab.clientHeight + 1) throw new Error("Clipped tab label");
      const panel = document.getElementById(tab.getAttribute("aria-controls"));
      if (!tab.id || panel?.getAttribute("role") !== "tabpanel" || panel.getAttribute("aria-labelledby") !== tab.id) throw new Error("Broken tab/panel association");
    }
    if (fixture.name === "twoColumn") {
      const main = root.querySelector(".mer-col-main, .meridian-uiview-col-main");
      const side = root.querySelector(".mer-col-sidebar, .meridian-uiview-col-sidebar");
      if (!main || !side || side.tagName !== "ASIDE" || side.getAttribute("aria-label") !== "Sidebar") throw new Error("Missing labeled sidebar group");
      const a = main.getBoundingClientRect(), b = side.getBoundingClientRect();
      if (innerWidth === 320) {
        if (b.top < a.bottom - 1 || Math.abs(a.left - b.left) > 1) throw new Error("Compact view does not stack main then sidebar");
      } else if (b.left < a.right - 1 || Math.abs(a.top - b.top) > 1) throw new Error("Wide view does not form usable columns");
    } else if (fixture.regions?.length) {
      // Region grid. Regions and their tiles may share a row, so visual order is
      // row-major: each item starts a new row below, or continues the row to the
      // right. The authored reading order (DOM order) must never run backwards.
      const rowMajor = (items, what) => {
        for (let i = 1; i < items.length; i++) {
          const a = items[i - 1].getBoundingClientRect(), b = items[i].getBoundingClientRect();
          const below = b.top >= a.bottom - 1, right = Math.abs(a.top - b.top) <= 1 && b.left >= a.right - 1;
          if (!below && !right) throw new Error(`${what} order differs from reading order`);
        }
      };
      const regions = [...root.querySelectorAll("[data-region]")];
      if (JSON.stringify(regions.map(region => region.getAttribute("aria-label"))) !== JSON.stringify(fixture.regions)) throw new Error("Changed region reading order or accessible names");
      if (regions.some(region => !["SECTION", "NAV", "ASIDE"].includes(region.tagName))) throw new Error("Named region is not a landmark group");
      for (const grid of root.querySelectorAll(".mer-grid, .meridian-uiview-grid")) {
        const own = [...grid.children].filter(child => child.matches("[data-region]"));
        const outer = grid.getBoundingClientRect();
        rowMajor(own, "Region");
        for (const region of own) {
          const box = region.getBoundingClientRect();
          if (box.width <= 0 || box.left < outer.left - 1 || box.right > outer.right + 1) throw new Error(`Clipped region ${region.dataset.region}`);
          rowMajor([...region.querySelectorAll(":scope > div > [data-slot], :scope > div > div > [data-slot]")], `Section in ${region.dataset.region}`);
          // Compact: one column, every region the full width of its grid.
          if (innerWidth === 320 && (Math.abs(box.left - outer.left) > 1 || Math.abs(box.right - outer.right) > 1)) throw new Error("Compact grid did not linearize to one column");
        }
      }
      if (innerWidth !== 320) {
        // Expanded: the authored tracks are real. Proportions come from spans,
        // not from any length on the wire.
        const box = id => root.querySelector(`[data-region="${id}"]`).getBoundingClientRect();
        const slot = id => root.querySelector(`[data-slot="${id}"]`).getBoundingClientRect();
        if (fixture.name === "grid") {
          const summary = box("summary"), main = box("main"), rail = box("rail");
          if (Math.abs(main.top - rail.top) > 1 || rail.left < main.right - 1 || main.top < summary.bottom - 1) throw new Error("Expanded grid did not place main beside the rail under the summary");
          if (Math.abs(summary.width - (rail.right - main.left)) > 1) throw new Error("Full-row region does not span every track");
          const gap = rail.left - main.right;
          if (Math.abs((main.width - gap) / 2 - rail.width) > 2) throw new Error("Region spans are not proportional tracks");
          if (Math.abs(slot("tie-b").top - slot("last").top) > 1 || slot("last").left < slot("tie-b").right - 1) throw new Error("Summary tiles did not share a row");
          if (slot("tie-a").top < slot("stray").bottom - 1 || Math.abs(slot("tie-a").width - main.width) > 1) throw new Error("A two-track tile did not take its full row");
        } else if (fixture.name === "grid-nested") {
          const main = box("main"), side = box("side"), inner = box("inner-region");
          if (Math.abs(main.top - side.top) > 1 || side.left < main.right - 1) throw new Error("Expanded nested grid lost its outer columns");
          // The nested grid answers to the room it has, not to the viewport.
          if (inner.left < side.left - 1 || inner.right > side.right + 1) throw new Error("Nested grid escaped its region");
        }
      }
    } else {
      for (let i = 1; i < slots.length; i++) if (slots[i].getBoundingClientRect().top < slots[i - 1].getBoundingClientRect().top - 1) throw new Error("Visual section order differs from reading order");
    }
    for (const hidden of fixture.absent ?? []) if (root.outerHTML.includes(hidden)) throw new Error(`Drew passive or undrawn content: ${hidden}`);
    const header = slots.find(slot => slot.dataset.slot === "header");
    const body = slots.find(slot => slot.dataset.slot !== "header");
    if (header && body && header.getBoundingClientRect().bottom > body.getBoundingClientRect().top + 1) throw new Error("Header section is not before body");
    // Reach the actual authored section label, including sections below the
    // initial viewport. No hidden selector or extracted-panel proxy counts.
    for (const slot of slots) {
      const label = slot.querySelector(":scope > h3") ?? slot;
      label.scrollIntoView({ block: "center", behavior: "instant" });
      const box = label.getBoundingClientRect();
      if (box.top < -1 || box.bottom > innerHeight + 1) throw new Error(`Unreachable label ${slot.dataset.slot}`);
    }
    window.scrollTo(0, 0);
  }, { fixture, initial });
}

async function tabs(page, fixture, width) {
  const tabs = page.getByRole("tab");
  assert.deepEqual(await tabs.allTextContents(), fixture.tabs);
  const ids = await tabs.evaluateAll(elements => elements.map(element => element.id));
  assert.equal(new Set(ids).size, ids.length);
  if (!fixture.tabs.length) return;
  const before = await page.evaluate(() => window.layoutConformance.calls());
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await tabs.nth(1).evaluate(element => element === document.activeElement), true);
  assert.equal(await tabs.first().getAttribute("aria-selected"), "true", "focus must not activate");
  assert.deepEqual(await page.evaluate(() => window.layoutConformance.calls()), before);
  await page.keyboard.press("Enter");
  await page.getByRole("tabpanel", { name: fixture.tabs[1], exact: true }).getByText("Content first", { exact: true }).waitFor();
  assert.equal(await tabs.nth(1).getAttribute("aria-selected"), "true");
  assert.equal(await page.getByText("Content last", { exact: true }).count(), 0);
  // A responsive reflow must preserve selection, association, and focus.
  await page.setViewportSize({ width: width === 320 ? 1100 : 320, height: 900 });
  assert.equal(await tabs.nth(1).getAttribute("aria-selected"), "true");
  assert.equal(await tabs.nth(1).evaluate(element => element === document.activeElement), true);
  await geometry(page, fixture, false);
  await page.setViewportSize({ width, height: 900 });
  await page.keyboard.press("Home");
  assert.equal(await tabs.first().evaluate(element => element === document.activeElement), true);
  assert.equal(await tabs.nth(1).getAttribute("aria-selected"), "true");
  await page.keyboard.press("Space");
  await page.getByRole("tabpanel", { name: fixture.tabs[0], exact: true }).getByText("Content last", { exact: true }).waitFor();
  await page.keyboard.press("End");
  assert.equal(await tabs.nth(1).evaluate(element => element === document.activeElement), true);
  await page.keyboard.press("ArrowRight");
  assert.equal(await tabs.first().evaluate(element => element === document.activeElement), true);
  await page.keyboard.press("ArrowLeft");
  assert.equal(await tabs.nth(1).evaluate(element => element === document.activeElement), true);
  assert.deepEqual(await page.evaluate(() => window.layoutConformance.calls()), before, "tab navigation must not invent RPCs");
}

async function main() {
  const browser = await chromium.launch({ executablePath: path.resolve(process.argv[2]), headless: true,
    args: ["--disable-dev-shm-usage", "--no-sandbox", "--disable-gpu", "--lang=en-US"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, reducedMotion: "reduce", locale: "en-US", timezoneId: "UTC" });
    await page.route(/^https?:\/\//, route => route.abort());
    const css = fs.readFileSync(path.resolve(process.argv[6]), "utf8");
    await page.setContent('<!doctype html><html lang="en"><meta charset="utf-8"><title>Meridian layout conformance</title><style>body{margin:0}' + css + '</style><main id="root" class="meridian-uiview-body" style="margin:16px"></main></html>');
    await page.evaluate(async ({ glue, bytes }) => {
      const url = URL.createObjectURL(new Blob([glue], { type: "text/javascript" }));
      try { const module = await import(url); await module.default({ module_or_path: Uint8Array.from(bytes) }); window.layoutWasm = module; }
      finally { URL.revokeObjectURL(url); }
    }, { glue: fs.readFileSync(path.resolve(process.argv[4]), "utf8"), bytes: [...fs.readFileSync(path.resolve(process.argv[5]))] });
    await page.addScriptTag({ content: fs.readFileSync(path.resolve(process.argv[3]), "utf8") });
    await page.evaluate(() => {
      const style = document.createElement("style"); style.id = "host-theme-guard";
      style.textContent = "body { margin: 23px; }"; document.head.append(style);
      document.getElementById("root").style.setProperty("--mer-space-1", "17px");
    });
    await page.evaluate(() => window.layoutConformance.mountThemedMuiPanel());
    await page.getByText("Themed metric", { exact: true }).waitFor();
    await page.evaluate(() => {
      const card = document.querySelector(".MuiCard-root"), scope = document.querySelector(".MuiScopedCssBaseline-root");
      if (!scope || getComputedStyle(scope).fontSize !== "19px") throw new Error(`Public MUI mount did not bind Typography: ${scope ? getComputedStyle(scope).fontSize : "missing scoped boundary"}`);
      if (getComputedStyle(card).borderRadius !== "12px" || getComputedStyle(card).borderTopWidth !== "0px") throw new Error("Public MUI mount did not bind radius/zero stroke");
      if (getComputedStyle(card).backgroundColor !== "rgb(32, 48, 64)") throw new Error("Public MUI mount lost canonical palette");
      if (getComputedStyle(document.querySelector(".mer-stat-delta")).marginLeft !== "1.5px") throw new Error("Public MUI mount did not bind scale/density to real component spacing");
      if (getComputedStyle(document.body).margin !== "23px") throw new Error("Mounted panel reset host body styles");
      window.layoutConformance.unmountThemedMuiPanel();
      const root = document.getElementById("root");
      if (root.children.length || root.style.getPropertyValue("--mer-space-1") !== "17px") throw new Error("Public MUI unmount lost host ownership");
      root.style.removeProperty("--mer-space-1"); document.getElementById("host-theme-guard").remove();
    });
    for (const width of [1000, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => window.layoutConformance.renderDenseMuiTable());
      await page.getByRole("columnheader", { name: "Endpoint", exact: true }).waitFor();
      await page.evaluate(() => {
        const headers = [...document.querySelectorAll("#root thead th")];
        if (headers.length !== 7) throw new Error("Dense table must keep navigation and all six data headers");
        let words = 0;
        for (const header of headers) {
          const nodes = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
          while (nodes.nextNode()) {
            const node = nodes.currentNode;
            for (const match of node.textContent.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(node, match.index); range.setEnd(node, match.index + match[0].length);
              const rects = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
              if (rects.length > 1) throw new Error(`Table header word fragmented across lines: ${match[0]}`);
              words++;
            }
          }
        }
        if (words < 8) throw new Error("Dense header geometry check did not inspect real words");
        const container = document.querySelector("#root .MuiTableContainer-root");
        if (!container || getComputedStyle(container).overflowX !== "auto") throw new Error("Table must own horizontal scrolling");
        if (document.documentElement.scrollWidth > innerWidth + 1) throw new Error("Dense table overflow escaped its scroll region");
        if (!container.textContent.includes("https://example.test/" + "x".repeat(2000))) throw new Error("Long raw cell data was truncated");
      });
      await page.getByRole("columnheader", { name: "Name", exact: true }).click();
      assert.deepEqual(await page.evaluate(() => window.layoutConformance.calls()), ["fixture.Dense.List"], "header layout/sort cannot issue a mutation or extra fetch");
    }
    console.log("Dense MUI headers keep word boundaries at 320/1000px; raw data and scoped scrolling preserved.");
    for (const kit of kits) {
      for (const fixture of cases) for (const width of [1100, 320]) {
        try {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(({ kit, view, context, responses }) => window.layoutConformance.render(kit, view, context, responses), {
            kit, view: [...fs.readFileSync(path.join(directory, `${fixture.name}.view.binpb`))],
            context: [...fs.readFileSync(path.join(directory, `${fixture.name}.context.binpb`))],
            responses: [...fs.readFileSync(path.join(directory, `${fixture.name}.responses.binpb`))],
          });
          await page.waitForFunction(content => content.every(text => document.getElementById("root").textContent.includes(text)), fixture.content);
          await geometry(page, fixture);
          await tabs(page, fixture, width);
          const calls = await page.evaluate(() => window.layoutConformance.calls());
          const expected = fixture.name === "repeated" ? ["fixture.Layout.Rows"] : fixture.gateOpen ? ["fixture.Layout.Scoped"] : [];
          assert.deepEqual(calls, expected, "closed gates and static composition must not fetch");
          if (fixture.name === "twoColumn") {
            await page.evaluate(kit => {
              window.layoutConformance.metrics(true);
              const columns = document.querySelector(".mer-two-column, .meridian-uiview-two-column");
              if (!columns) throw new Error("Missing columns for Metrics verification");
              if (getComputedStyle(columns).gap !== "27px") throw new Error("Scale/density did not reach composition gap");
              if (kit === "mui-kit" && getComputedStyle(document.querySelector(".mer-view")).backgroundColor !== "rgb(16, 16, 16)") throw new Error("Nested MUI theme binding replaced dark mode with light colors");
              window.layoutConformance.metrics(false);
            }, kit);
            await geometry(page, fixture);
            await page.setViewportSize({ width: width === 320 ? 1100 : 320, height: 900 });
            await geometry(page, fixture);
            assert.deepEqual(await page.evaluate(() => window.layoutConformance.calls()), expected);
          }
        } catch (error) { throw new Error(`${kit}/${fixture.name}/${width}: ${error.message}`, { cause: error }); }
      }
      console.log(`${kit}: ${cases.length * 2} shared-wire mounts verified at 320/1100px, including keyboard/reflow checks`);
    }
    console.log(`${kits.length * cases.length * 2} real-browser compositions verified; no live transport.`);
  } finally { await browser.close(); }
}
module.exports = { geometry };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });

#!/usr/bin/env node
// Explicit removal implementation evidence, never baseline activation. Keep the
// frozen additive checks intact and prove current consumers against real source.
// The current image is admitted by the additive-compatible major-1 maintenance
// check, not whole-image equality: retirements stay retired, FILE-compatible
// additions pass, and changing or deleting the surviving contract fails.
import { isMain } from "./cli_entrypoint.mjs";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { createFileRegistry, fromBinary, fromJson, toBinary } from "@bufbuild/protobuf";
import { FileDescriptorSetSchema } from "@bufbuild/protobuf/wkt";
import { probeCanonical } from "./affordance_migration_probe.mjs";
import { loadRemovalReference, RETIRED_ENUMS, RETIRED_FIELDS, RETIRED_MESSAGES, survivingImportReference } from "./affordance_removal.mjs";
import { checkLine } from "./compatibility_line.mjs";
import { applyFacades, descriptorFiles, modulePath } from "./proto_facades.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const BUF = join(ROOT, "node_modules/.bin/buf");
const PLUGIN = join(ROOT, "node_modules/.bin/protoc-gen-es");
function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  assert(!result.error && result.signal === null, `probe process failed: ${result.error?.message ?? result.signal}`);
  assert.equal(result.status, 0, `${command}\n${result.stdout}\n${result.stderr}`);
  return result;
}
function generate(image, output, mode) {
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, "package.json"), '{"type":"module"}\n');
  symlinkSync(join(ROOT, "schemas/node_modules"), join(output, "node_modules"), "dir");
  run(BUF, ["generate", image, "--template", JSON.stringify({ version: "v2", plugins: [{
    local: PLUGIN, out: output, opt: [`target=${mode}`, "import_extension=js"],
  }] })]);
}

// The reviewed policy the rehearsal applies to today's source image. It is the
// same evaluator the node job already selects for major-1 FILE compatibility;
// the frozen references and their digests are inputs, never outputs.
export const REHEARSAL_POLICY = "v1-maintenance-proposal";

export function verifyRehearsalImage(image, work) {
  // Verifies the unchanged removal-reference digest and transformation, the
  // major-1 module version, every retired name/tag/reservation, both old-line
  // FILE rejections (exit 100, not success or tool failure), then FILE against
  // the frozen removal reference. No ignores and no release-line selector change.
  const checked = checkLine(REHEARSAL_POLICY, image);
  const fileStatuses = {};
  for (const [name, result] of [["maintained-0x", checked.legacy], ["frozen-additive", checked.additive]]) {
    writeFileSync(join(work, `${name}-FILE-rejection.txt`), result.report);
    fileStatuses[name] = result.status;
  }
  fileStatuses[REHEARSAL_POLICY] = checked.selected.status;
  const removals = { fields: Object.values(RETIRED_FIELDS).reduce((total, fields) => total + Object.keys(fields).length, 0),
    messages: RETIRED_MESSAGES.length, enums: RETIRED_ENUMS.length };
  return { policy: REHEARSAL_POLICY, removals, fileStatuses };
}

// `moduleRoot` is the buf workspace to compile; tests point it at a modified
// copy of the real sources. CI always compiles this checkout.
export async function probeRemoval({ moduleRoot = ROOT } = {}) {
  // Compile unchanged legacy TypeScript against BOTH immutable historical
  // worlds first. These results never stand in for the actual removal build.
  const historical = await probeCanonical({ frozenAdditive: true });
  const work = mkdtempSync(join(tmpdir(), "meridian-affordance-removal-"));
  try {
    for (const name of ["old", "relocated"]) cpSync(join(historical.work, `${name}.binpb`), join(work, `${name}.binpb`));
    const image = join(work, "candidate.binpb");
    run(BUF, ["build", moduleRoot, "--as-file-descriptor-set", "--exclude-source-info", "-o", image]);
    const current = fromBinary(FileDescriptorSetSchema, readFileSync(image));
    const { policy, removals, fileStatuses } = verifyRehearsalImage(image, work);
    const surviving = join(work, "surviving-imports.binpb");
    writeFileSync(surviving, toBinary(FileDescriptorSetSchema, survivingImportReference()));
    const source = readFileSync(join(ROOT, "schemas/migration/CanonicalAffordanceConsumer.ts"), "utf8");
    const options = JSON.parse(readFileSync(join(ROOT, "schemas/proto/tsconfig.es.json"), "utf8")).compilerOptions;
    const generation = [];
    for (const mode of ["js+dts", "ts"]) {
      const output = join(work, `after-${mode}`), baseline = join(work, `surviving-${mode}`);
      generate(image, output, mode);
      generate(surviving, baseline, mode);
      const files = descriptorFiles([current]);
      const sources = [...files.keys()].filter(name => name.startsWith("proto/"));
      const facade = applyFacades({ baseline: descriptorFiles([survivingImportReference()]), current: files,
        sources, input: output, output, mode, generateBaseline: () => baseline });
      assert.equal(facade.size, 9);
      writeFileSync(join(output, "consumer.ts"), source);
      writeFileSync(join(output, "tsconfig.json"), JSON.stringify({
        compilerOptions: { ...options, noEmit: true }, include: ["**/*.ts"], exclude: ["node_modules"],
      }));
      run(process.execPath, [join(ROOT, "node_modules/typescript/bin/tsc"), "-p", join(output, "tsconfig.json")]);
      generation.push({ mode, facades: facade.size, typedConsumer: "passed" });
      if (mode === "js+dts") {
        const { AffordanceSchema } = await import(pathToFileURL(join(output, modulePath("proto/affordance.proto") + ".js")).href);
        const parent = createFileRegistry(loadRemovalReference()).getMessage("meridian.ui.v1.Affordance");
        const targets = [{ uri: "/raw" }, { command: "raw\n'$value'" }, { rpc: { service: "raw.Service", method: "Get" } },
          { navigate: { route: "/form" } }, { openPanel: { panelId: "inline" } }, { openView: "raw-view" }, { copy: "" }];
        for (const target of targets) {
          const action = fromJson(AffordanceSchema, { ...target, tone: 0, emphasis: 0, refreshOnSuccess: false });
          const retained = fromBinary(parent, toBinary(AffordanceSchema, action));
          const roundTrip = fromBinary(AffordanceSchema, toBinary(parent, retained));
          assert.deepEqual(roundTrip.invoke, action.invoke);
          assert.equal(roundTrip.refreshOnSuccess, false);
        }
      }
    }
    return { work, phase: "actual-source-removal", policy, removals, fileStatuses, generation,
      historical: { phase: historical.phase, legacySourceCompilations: historical.legacySourceCompilations,
        namedExports: historical.namedExports }, baselineActivated: false };
  } catch (error) {
    rmSync(work, { recursive: true, force: true });
    throw error;
  } finally { rmSync(historical.work, { recursive: true, force: true }); }
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  assert(args.length === 0 || args.length === 1 && args[0] === "--keep", "usage: affordance_removal_probe.mjs [--keep]");
  const result = await probeRemoval();
  try { console.log(JSON.stringify({ ...result, work: args.includes("--keep") ? result.work : undefined }, null, 2)); }
  finally { if (!args.includes("--keep")) rmSync(result.work, { recursive: true, force: true }); }
}

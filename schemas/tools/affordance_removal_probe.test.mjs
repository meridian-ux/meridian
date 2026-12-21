import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { create, createFileRegistry, fromBinary, toBinary } from "@bufbuild/protobuf";
import { DescriptorProtoSchema, EnumDescriptorProtoSchema, FieldDescriptorProtoSchema, FileDescriptorProtoSchema, FileDescriptorSetSchema, OneofDescriptorProtoSchema } from "@bufbuild/protobuf/wkt";
import { loadRemovalReference, RETIRED_FIELDS, verifyRemoval } from "./affordance_removal.mjs";
import { loadImage, REFERENCES } from "./compatibility_line.mjs";
import { probeRemoval, REHEARSAL_POLICY, verifyRehearsalImage } from "./affordance_removal_probe.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PROTECTED = ["../compat/pre-v1.binpb", "../compat/v1-affordance-candidate.binpb",
  "../compat/v1-additive-pre-removal.binpb", "../compat/v1-surviving-imports.binpb", "../compat/v1-removal-candidate.binpb",
  "../../buf.yaml", "./compatibility_line.mjs"];
const protectedHashes = () => PROTECTED.map(path => createHash("sha256")
  .update(readFileSync(new URL(path, import.meta.url))).digest("hex"));
const interaction = image => image.file.find(file => file.name === "proto/interaction.proto");
const message = (image, name) => image.file.flatMap(file => file.messageType).find(item => item.name === name);

// Gate the same function all four CI jobs reach through probeRemoval, using
// descriptor mutations of the frozen removal reference (never rewritten).
function rehearse(mutate) {
  const work = mkdtempSync(join(tmpdir(), "meridian-rehearsal-test-"));
  try {
    const image = loadImage(REFERENCES["v1-removal-candidate"]);
    mutate(image);
    const path = join(work, "candidate.binpb");
    writeFileSync(path, toBinary(FileDescriptorSetSchema, image));
    return { image, result: verifyRehearsalImage(path, work),
      reports: ["maintained-0x", "frozen-additive"].map(name => readFileSync(join(work, `${name}-FILE-rejection.txt`), "utf8")) };
  } finally { rmSync(work, { recursive: true, force: true }); }
}

test("real removal probe preserves historical contracts, rejects both FILE lines, and compiles current readers", async t => {
  const hashes = protectedHashes;
  const before = hashes();
  const result = await probeRemoval();
  t.after(() => rmSync(result.work, { recursive: true, force: true }));
  assert.equal(result.phase, "actual-source-removal");
  assert.equal(result.baselineActivated, false);
  assert.deepEqual(result.removals, { fields: 9, messages: 3, enums: 1 });
  assert.equal(result.policy, "v1-maintenance-proposal");
  assert.deepEqual(result.fileStatuses, { "maintained-0x": 100, "frozen-additive": 100, "v1-maintenance-proposal": 0 });
  assert.equal(result.historical.phase, "frozen-additive");
  assert.equal(result.historical.legacySourceCompilations, 4);
  assert.equal(result.historical.namedExports, 180);
  assert.deepEqual(result.generation, ["js+dts", "ts"].map(mode => ({ mode, facades: 9, typedConsumer: "passed" })));
  const registry = createFileRegistry(fromBinary(FileDescriptorSetSchema, readFileSync(join(result.work, "candidate.binpb"))));
  assert.equal(registry.getMessage("meridian.ui.v1.Action"), undefined);
  assert.equal(registry.getMessage("meridian.ui.v1.FormPanel").field.submit, undefined);
  assert.deepEqual(hashes(), before, "a probe must never rewrite the active/frozen compatibility inputs");
});

test("rehearsal admits FILE-compatible additions that the exact whole-image check rejected", () => {
  const before = protectedHashes();
  const { image, result, reports } = rehearse(image => {
    interaction(image).messageType.push(create(DescriptorProtoSchema, { name: "FutureAddition",
      field: [{ name: "note", number: 1, type: 9, label: 1, jsonName: "note" }] }));
    interaction(image).enumType.push(create(EnumDescriptorProtoSchema, { name: "FutureKind",
      value: [{ name: "FUTURE_KIND_UNSPECIFIED", number: 0 }] }));
    message(image, "Affordance").field.push(create(FieldDescriptorProtoSchema, {
      name: "future_hint", number: 1000, type: 9, label: 1, jsonName: "futureHint" }));
    image.file.push(create(FileDescriptorProtoSchema, { name: "proto/future_addition.proto", package: "meridian.ui.v1",
      syntax: "proto3", messageType: [{ name: "FutureFileAddition" }] }));
  });
  assert.equal(result.policy, REHEARSAL_POLICY);
  assert.deepEqual(result.removals, { fields: 9, messages: 3, enums: 1 });
  assert.deepEqual(result.fileStatuses, { "maintained-0x": 100, "frozen-additive": 100, [REHEARSAL_POLICY]: 0 });
  for (const report of reports) assert.match(report, /previously present|deleted/i);
  // The guarantee given up: this image is no longer required to be the exact
  // reviewed removal. The explicit exact checker still says so on request.
  assert.throws(() => verifyRemoval(loadRemovalReference(), image), /exact reviewed removal/);
  assert.deepEqual(protectedHashes(), before, "the rehearsal must never rewrite a frozen reference");
});

test("rehearsal still rejects reuse of every retired name, tag and reservation", () => {
  for (const name of ["Action", "RowAction", "OpenPanel", "AffordanceStyle"]) {
    assert.throws(() => rehearse(image => interaction(image).messageType.push(create(DescriptorProtoSchema, { name }))),
      /retired full name resurrected/, name);
    assert.throws(() => rehearse(image => interaction(image).enumType.push(create(EnumDescriptorProtoSchema, {
      name, value: [{ name: `${name.toUpperCase()}_UNSPECIFIED`, number: 0 }] }))), /retired full name resurrected/, name);
  }
  for (const [owner, fields] of Object.entries(RETIRED_FIELDS)) {
    for (const [name, number] of Object.entries(fields)) {
      const add = (image, field) => {
        const target = message(image, owner);
        target.reservedName = target.reservedName.filter(value => value !== field.name);
        target.reservedRange = target.reservedRange.filter(range => !(range.start <= field.number && field.number < range.end));
        target.field.push(create(FieldDescriptorProtoSchema, { type: 9, label: 1, jsonName: field.name, ...field }));
      };
      assert.throws(() => rehearse(image => add(image, { name, number })), /retired field resurrected/, `${owner}.${name}`);
      assert.throws(() => rehearse(image => add(image, { name, number: 1000 })), /retired field resurrected/, `${owner}.${name} name`);
      assert.throws(() => rehearse(image => add(image, { name: "renamed_reuse", number })), /retired field resurrected/, `${owner}.${name} tag`);
      assert.throws(() => rehearse(image => {
        const target = message(image, owner);
        target.reservedName = target.reservedName.filter(value => value !== name);
      }), /retirement reservation missing/, `${owner}.${name} reservation`);
    }
  }
  assert.throws(() => rehearse(image => message(image, "Command").oneofDecl.push(create(OneofDescriptorProtoSchema, { name: "action" }))),
    /retired Command.action oneof resurrected/);
});

test("rehearsal rejects a retired full name spelled as a top-level enum value", () => {
  // enum ScratchKind { SCRATCH_KIND_UNSPECIFIED = 0; Action = 1; } declares
  // meridian.ui.v1.Action: top-level enum values live in the package scope.
  assert.throws(() => rehearse(image => interaction(image).enumType.push(create(EnumDescriptorProtoSchema, {
    name: "ScratchKind", value: [{ name: "SCRATCH_KIND_UNSPECIFIED", number: 0 }, { name: "Action", number: 1 }] }))),
  /retired full name resurrected: meridian\.ui\.v1\.Action/);
});

test("rehearsal still rejects breaking changes to the surviving contract", () => {
  const label = image => message(image, "Affordance").field.find(field => field.name === "label");
  for (const [reason, mutate] of [
    ["field renumbered", image => { label(image).number = 999; }],
    ["field retyped", image => { label(image).type = 5; }],
    ["field deleted", image => { const target = message(image, "Affordance");
      target.field = target.field.filter(field => field.name !== "label"); }],
    ["enum value deleted", image => { interaction(image).enumType.find(item => item.value.length > 1).value.pop(); }],
    ["conformance file deleted", image => { image.file.splice(image.file.findIndex(file => file.name.startsWith("conformance/")), 1); }],
  ]) assert.throws(() => rehearse(mutate), /v1-maintenance-proposal FILE rejected|declaration removed during transition/, reason);
});

test("a real source-level additive change passes the whole probe; a breaking one fails it", async t => {
  // Compile actual .proto source so the result covers the same build, codegen,
  // facade and typed-consumer path the four CI jobs run, not only descriptors.
  const source = mkdtempSync(join(tmpdir(), "meridian-rehearsal-source-"));
  t.after(() => rmSync(source, { recursive: true, force: true }));
  const tracked = execFileSync("git", ["ls-files", "-z", "--", "buf.yaml", "schemas/*.proto", "third_party/googleapis"],
    { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  for (const path of tracked) {
    mkdirSync(dirname(join(source, path)), { recursive: true });
    cpSync(join(ROOT, path), join(source, path));
  }
  const proto = join(source, "schemas/proto/interaction.proto"), original = readFileSync(proto, "utf8");
  assert.match(original, /^message Affordance \{$/m);
  const additive = original.replace(/^message Affordance \{$/m, "message Affordance {\n  string rehearsal_fixture_hint = 1000;")
    + "\nmessage RehearsalFixtureAddition {\n  string note = 1;\n}\n";
  writeFileSync(proto, additive);
  const before = protectedHashes();
  const result = await probeRemoval({ moduleRoot: source });
  t.after(() => rmSync(result.work, { recursive: true, force: true }));
  assert.deepEqual(result.fileStatuses, { "maintained-0x": 100, "frozen-additive": 100, [REHEARSAL_POLICY]: 0 });
  assert.deepEqual(result.generation, ["js+dts", "ts"].map(mode => ({ mode, facades: 9, typedConsumer: "passed" })));
  const registry = createFileRegistry(fromBinary(FileDescriptorSetSchema, readFileSync(join(result.work, "candidate.binpb"))));
  assert(registry.getMessage("meridian.ui.v1.RehearsalFixtureAddition"));
  assert.equal(registry.getMessage("meridian.ui.v1.Affordance").field.rehearsalFixtureHint.number, 1000);

  writeFileSync(proto, original + "\nmessage Action {\n  string label = 1;\n}\n");
  await assert.rejects(probeRemoval({ moduleRoot: source }), /retired full name resurrected: meridian.ui.v1.Action/);
  // First occurrence is Affordance.label; renumbering it breaks the wire contract.
  assert(original.includes("  string label = 2 ["), "fixture expects Affordance.label = 2 in interaction.proto");
  writeFileSync(proto, original.replace("  string label = 2 [", "  string label = 999 ["));
  await assert.rejects(probeRemoval({ moduleRoot: source }), /v1-maintenance-proposal FILE rejected/);
  assert.deepEqual(protectedHashes(), before, "the rehearsal must never rewrite a frozen reference");
});

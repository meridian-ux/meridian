// Exact draft major-boundary validation. This is not a FILE-policy selector,
// migration executor, or permission to activate/publish the candidate.
import { isMain } from "./cli_entrypoint.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { clone, fromBinary, isFieldSet, toBinary } from "@bufbuild/protobuf";
import { FieldDescriptorProtoSchema, FileDescriptorSetSchema } from "@bufbuild/protobuf/wkt";

export const RETIRED_FIELDS = Object.freeze({
  Affordance: Object.freeze({ style: 7 }),
  Command: Object.freeze({ rpc: 8, open_panel: 9, open_view_id: 10, navigate: 11 }),
  FormPanel: Object.freeze({ submit: 3 }),
  TablePanel: Object.freeze({ actions: 6 }),
  ViewDescriptor: Object.freeze({ actions: 8 }),
  Slot: Object.freeze({ actions: 7 }),
});
export const RETIRED_MESSAGES = Object.freeze(["Action", "RowAction", "OpenPanel"]);
export const RETIRED_ENUMS = Object.freeze(["AffordanceStyle"]);
export const REFERENCE_SHA256 = "6dfcee54b85b39b59c4b1bb17d241a02eccfa37441d5c742db480b87c1e0a968";
export function loadRemovalReference() {
  const bytes = readFileSync(new URL("../compat/v1-additive-pre-removal.binpb", import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), REFERENCE_SHA256,
    "pre-removal reference changed; exact review required");
  return fromBinary(FileDescriptorSetSchema, bytes);
}

export function expectedRemoval(reference, { requireDeprecated = true } = {}) {
  const result = clone(FileDescriptorSetSchema, reference);
  const files = result.file.filter(file => file.package === "meridian.ui.v1");
  const messages = files.flatMap(file => file.messageType);
  const enums = files.flatMap(file => file.enumType);
  for (const [name, retired] of Object.entries(RETIRED_FIELDS)) {
    const message = messages.find(message => message.name === name);
    assert(message, `missing source declaration: ${name}`);
    for (const [fieldName, number] of Object.entries(retired)) {
      const field = message.field.find(field => field.name === fieldName);
      assert(field && field.number === number && (!requireDeprecated || field.options?.deprecated === true),
        `retired source differs: ${name}.${fieldName}`);
      message.reservedRange.push({ $typeName: "google.protobuf.DescriptorProto.ReservedRange", start: number, end: number + 1 });
      message.reservedName.push(fieldName);
    }
    message.field = message.field.filter(field => !Object.hasOwn(retired, field.name));
    if (name === "Command") {
      assert.deepEqual(message.oneofDecl.map(oneof => oneof.name), ["action"]);
      assert(message.field.every(field => !isFieldSet(field, FieldDescriptorProtoSchema.field.oneofIndex)), "unexpected surviving command oneof");
      message.oneofDecl = [];
    }
  }
  for (const name of RETIRED_MESSAGES) {
    assert(messages.some(message => message.name === name && (!requireDeprecated || message.options?.deprecated)));
  }
  for (const name of RETIRED_ENUMS) {
    assert(enums.some(enumeration => enumeration.name === name && (!requireDeprecated || enumeration.options?.deprecated)));
  }
  for (const file of files) {
    file.messageType = file.messageType.filter(message => !RETIRED_MESSAGES.includes(message.name));
    file.enumType = file.enumType.filter(enumeration => !RETIRED_ENUMS.includes(enumeration.name));
  }
  return result;
}

export function survivingImportReference() {
  const bytes = readFileSync(new URL("../compat/pre-v1.binpb", import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "5f0b554ad8d1b2ccdf708ff725b8b462d0c19c5ce69d51be73ea8c12bd89be16");
  // This is generator input for surviving old import paths, never a FILE
  // baseline. Derive it from the immutable old schema, not an export-name list.
  return expectedRemoval(fromBinary(FileDescriptorSetSchema, bytes), { requireDeprecated: false });
}

function canonicalBytes(image) {
  const copy = clone(FileDescriptorSetSchema, image);
  copy.file.sort((a, b) => a.name.localeCompare(b.name, "en"));
  assert.equal(new Set(copy.file.map(file => file.name)).size, copy.file.length, "duplicate descriptor file");
  assert(copy.file.every(file => file.sourceCodeInfo === undefined), "source-info-free full-module image required");
  return toBinary(FileDescriptorSetSchema, copy);
}

export function verifyRemoval(reference, candidate) {
  // Whole-image equality retains every other declaration, option/extension,
  // import, service, field, oneof, enum, and conformance dependency. No ignores.
  assert.deepEqual(canonicalBytes(candidate), canonicalBytes(expectedRemoval(reference)),
    "candidate differs from the exact reviewed removal and reservations");
  return { fields: 9, messages: 3, enums: 1 };
}

// Proposed post-cutover invariants. FILE protects the surviving contract, but
// adding a formerly deleted type is normally compatible with an empty slot.
// Keep the reviewed retirements explicit without prohibiting new v1 APIs.
export function verifyRetirement(candidate) {
  const files = candidate.file.filter(file => file.package === "meridian.ui.v1");
  const messages = files.flatMap(file => file.messageType);
  const retired = new Set([...RETIRED_MESSAGES, ...RETIRED_ENUMS]);
  for (const file of files) {
    // Every declaration whose full name is meridian.ui.v1.<name>: top-level
    // messages, enums, services and extensions, and the values of top-level
    // enums, which proto scoping places beside their enum in the package.
    const values = file.enumType.flatMap(enumeration => enumeration.value);
    for (const item of [...file.messageType, ...file.enumType, ...file.service, ...file.extension, ...values]) {
      assert(!retired.has(item.name), `retired full name resurrected: meridian.ui.v1.${item.name}`);
    }
  }
  for (const [name, fields] of Object.entries(RETIRED_FIELDS)) {
    const message = messages.find(item => item.name === name);
    assert(message, `missing retirement owner: ${name}`);
    for (const [fieldName, number] of Object.entries(fields)) {
      assert(!message.field.some(field => field.name === fieldName || field.number === number),
        `retired field resurrected: ${name}.${fieldName}`);
      assert(message.reservedName.includes(fieldName) && message.reservedRange.some(range => range.start <= number && number < range.end),
        `retirement reservation missing: ${name}.${fieldName}`);
    }
    if (name === "Command") assert(!message.oneofDecl.some(oneof => oneof.name === "action"), "retired Command.action oneof resurrected");
  }
}

if (isMain(import.meta.url)) {
  assert(process.argv.length === 4 && process.argv[2] === "--check",
    "usage: affordance_removal.mjs --check full-module.binpb");
  const candidate = fromBinary(FileDescriptorSetSchema, readFileSync(process.argv[3]));
  verifyRemoval(loadRemovalReference(), candidate);
  console.log("Exact draft removal verified: 9 fields reserved, 3 messages and 1 enum retired. No cutover approval.");
}

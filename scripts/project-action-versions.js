// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isMap, isScalar, isSeq, parseDocument } from "yaml";

const root = new URL("../", import.meta.url);
const catalogPath = ".github/action-versions.json";
const releaseTag = /^v\d+(?:\.\d+)*$/u;
const references = /^([a-z0-9-]+\/[a-z0-9._-]+)(\/[^@\s]+)?@[^@\s]+$/u;

/** @type {{schemaVersion: number, actions: Record<string, {tag: string, revision: string}>}} */
const catalog = JSON.parse(readFileSync(new URL(catalogPath, root), "utf8"));
assert.equal(catalog.schemaVersion, 1, catalogPath);
assert.ok(
  catalog.actions &&
    typeof catalog.actions === "object" &&
    !Array.isArray(catalog.actions),
  catalogPath,
);
for (const [repository, pin] of Object.entries(catalog.actions)) {
  const label = catalogPath + ": " + repository;
  assert.match(repository, /^[a-z0-9-]+\/[a-z0-9._-]+$/u, label);
  assert.deepEqual(Object.keys(pin).sort(), ["revision", "tag"], label);
  assert.match(pin.revision, /^[a-f0-9]{40}$/u, label);
  assert.match(pin.tag, releaseTag, label);
}

/** @param {unknown} container */
function stepReferences(container) {
  assert.ok(isMap(container));
  const steps = container.get("steps", true);
  if (steps === undefined) return [];
  assert.ok(isSeq(steps));
  return steps.items.flatMap((step) =>
    isMap(step) && step.has("uses") ? [step.get("uses", true)] : [],
  );
}

/** @param {string} file @param {string} source @param {Set<string>} [used] */
export function projectActionVersions(file, source, used = new Set()) {
  const document = parseDocument(source);
  assert.deepEqual(document.errors, [], file);
  const jobs = document.get("jobs", true);
  const nodes = isMap(jobs)
    ? jobs.items.flatMap(({ value: job }) => {
        assert.ok(isMap(job), file);
        return job.has("uses") ? [job.get("uses", true)] : stepReferences(job);
      })
    : document.getIn(["runs", "using"]) === "composite"
      ? stepReferences(document.get("runs", true))
      : [];
  /** @type {{start: number, end: number, replacement: string}[]} */
  const edits = [];
  for (const node of nodes) {
    assert.ok(
      isScalar(node) && typeof node.value === "string" && node.range,
      file + ": expected a literal uses value",
    );
    if (node.value.startsWith("./") || node.value.startsWith("$/")) continue;
    const match = references.exec(node.value);
    const repository = match?.[1];
    assert.ok(
      repository && Object.hasOwn(catalog.actions, repository),
      file + ": register " + node.value + " in " + catalogPath,
    );
    used.add(repository);
    const pin = catalog.actions[repository];
    assert.ok(pin, repository);
    const { tag, revision } = pin;
    const value = repository + (match?.[2] ?? "") + "@" + revision;
    const annotation = (node.comment ?? "")
      .trim()
      .replace(/^v\d+(?:\.\d+)*(?=[;\s]|$)\s*;?\s*/u, "");
    const comment = tag + (annotation ? "; " + annotation : "");
    if (node.value === value && node.comment?.trim() === comment) continue;

    const [start, valueEnd] = node.range;
    const raw = source.slice(start, valueEnd);
    assert.ok(
      raw === node.value ||
        raw === "'" + node.value + "'" ||
        raw === '"' + node.value + '"',
      file + ": expected a plain or quoted action reference",
    );
    const lineBreak = source.slice(valueEnd).search(/[\r\n]/u);
    const end = lineBreak < 0 ? source.length : valueEnd + lineBreak;
    assert.match(
      source.slice(valueEnd, end),
      /^[ \t]*(?:#.*)?$/u,
      file + ": expected a block uses entry",
    );
    edits.push({
      start,
      end,
      replacement: raw.replace(node.value, value) + " # " + comment,
    });
  }
  for (const { start, end, replacement } of edits.sort(
    (left, right) => right.start - left.start,
  )) {
    source = source.slice(0, start) + replacement + source.slice(end);
  }
  return source;
}

export function synchronizeActionVersions({ write = false } = {}) {
  const files = [
    ...readdirSync(new URL(".github/workflows/", root))
      .filter((name) => /\.ya?ml$/u.test(name))
      .map((name) => ".github/workflows/" + name),
    ...readdirSync(new URL(".github/actions/", root), {
      encoding: "utf8",
      recursive: true,
    })
      .filter((name) => /(?:^|[\\/])action\.ya?ml$/u.test(name))
      .map((name) => ".github/actions/" + name.replaceAll("\\", "/")),
    ...["action.yml", "action.yaml"].filter((name) =>
      existsSync(new URL(name, root)),
    ),
  ].sort();
  /** @type {Set<string>} */
  const used = new Set();
  const changes = files.flatMap((file) => {
    const url = new URL(file, root);
    const source = readFileSync(url, "utf8");
    const projected = projectActionVersions(file, source, used);
    return projected === source ? [] : [{ file, url, projected }];
  });
  const unused = Object.keys(catalog.actions).filter((name) => !used.has(name));
  assert.deepEqual(unused, [], catalogPath + ": unused action repositories");
  if (!write && changes.length) {
    throw new Error(
      "Run npm run generate:action-versions to update " +
        changes.map(({ file }) => file).join(", "),
    );
  }
  for (const { url, projected } of changes) writeFileSync(url, projected);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [mode, ...rest] = process.argv.slice(2);
  assert.ok(
    rest.length === 0 && (mode === "--check" || mode === "--write"),
    "Use --check or --write",
  );
  synchronizeActionVersions({ write: mode === "--write" });
}

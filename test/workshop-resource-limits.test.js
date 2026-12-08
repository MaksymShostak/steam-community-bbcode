// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  steamCommunityBbcodeToGfm,
  steamCommunityBbcodeToMdast,
} from "../src/index.js";

test("a Workshop caller can convert 8000 literal bracket bytes with its existing input limit", () => {
  const result = steamCommunityBbcodeToGfm("[".repeat(8000), {
    resourceLimits: { maxInputBytes: 8000 },
  });
  assert.equal(result.value, "\\[".repeat(8000) + "\n");
  assert.equal(
    result.diagnostics.some((diagnostic) => diagnostic.severity === "error"),
    false,
  );
});

test("the Workshop caller limit rejects oversized UTF-8 input with no partial conversion", () => {
  for (const source of ["[".repeat(8001), "😀".repeat(2001)]) {
    const result = steamCommunityBbcodeToGfm(source, {
      resourceLimits: { maxInputBytes: 8000 },
    });
    assert.equal(result.value, "");
    assert.ok(
      result.diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "STEAM_MAX_INPUT_BYTES_EXCEEDED" &&
          diagnostic.severity === "error",
      ),
    );
  }
});

test("the general converter remains able to accept descriptions above the Workshop caller limit", () => {
  const source = "x".repeat(8001);
  assert.equal(steamCommunityBbcodeToGfm(source).value, source + "\n");
});

/** @type {[string, import('../src/index.js').SteamBbcodeToGfmOptions, string][]} */
const rejectedDocuments = [
  ["é 文", { resourceLimits: { maxInputBytes: 5 } }, "INPUT_BYTES"],
  [
    "[url=hé]X[/url]",
    { resourceLimits: { maxAttributeBytes: 3 } },
    "ATTRIBUTE_BYTES",
  ],
  ["[*][*][*]", { resourceLimits: { maxNodeCount: 2 } }, "NODE_COUNT"],
  [
    "[b][i]x[/i][/b]",
    { resourceLimits: { maxNestingDepth: 1 } },
    "NESTING_DEPTH",
  ],
];

test("GFM resource failures preserve the semantic failure and profile coverage", () => {
  for (const [source, options, dimension] of rejectedDocuments) {
    const selected = {
      ...options,
      profile: /** @type {const} */ ("discussion"),
    };
    const semantic = steamCommunityBbcodeToMdast(source, selected);
    assert.deepEqual(semantic.value.children, []);
    assert.equal(semantic.coverage.profile, "discussion");
    assert.deepEqual(semantic.coverage.constructs, []);
    assert.ok(semantic.coverage.contextOnlyPolicies.length);
    assert.deepEqual(
      semantic.diagnostics.map(({ code, scope, severity, fidelity }) => ({
        code,
        scope,
        severity,
        fidelity,
      })),
      [
        {
          code: "STEAM_MAX_" + dimension + "_EXCEEDED",
          scope: "input",
          severity: "error",
          fidelity: "unsupported",
        },
      ],
    );
    assert.deepEqual(steamCommunityBbcodeToGfm(source, selected), {
      ...semantic,
      value: "",
    });
  }
});

test("GFM resource failures skip the original-source scan and downstream stages", () => {
  // Observe real calls in a fresh process so the profiler and string probe do
  // not affect other tests or the test runner's own coverage.
  const childProgram = `
    import { readFileSync } from 'node:fs';
    import { Session } from 'node:inspector/promises';
    import { steamCommunityBbcodeToGfm } from './src/index.js';
    const session = new Session();
    session.connect();
    await session.post('Profiler.enable');
    await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    const matchAll = String.prototype.matchAll;
    const stages = ['lowerSteamMdastToGfm', 'toMarkdown', 'rendererAutolinkDiagnostics'];
    const results = [];
    for (const [source, options] of JSON.parse(readFileSync(0, 'utf8'))) {
      let whitespaceScans = 0;
      String.prototype.matchAll = function (pattern) {
        if (String(this) === source && pattern.source === '\\\\s' && pattern.flags === 'gu')
          whitespaceScans++;
        return matchAll.call(this, pattern);
      };
      try {
        const result = steamCommunityBbcodeToGfm(source, options);
        const coverage = await session.post('Profiler.takePreciseCoverage');
        const visited = coverage.result.flatMap(({ functions }) =>
          functions.filter(({ ranges }) => ranges[0]?.count > 0)
            .map(({ functionName }) => functionName)
        );
        results.push({
          value: result.value,
          whitespaceScans,
          stages: stages.filter((stage) => visited.includes(stage)),
        });
      } finally {
        String.prototype.matchAll = matchAll;
      }
    }
    session.disconnect();
    process.stdout.write(JSON.stringify(results));
  `;
  const child = spawnSync(
    process.execPath,
    ["--input-type=module", "--eval", childProgram],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      encoding: "utf8",
      env: { ...process.env, NODE_V8_COVERAGE: "" },
      input: JSON.stringify([["[u]A B[/u]", {}], ...rejectedDocuments]),
      timeout: 10000,
      windowsHide: true,
    },
  );
  assert.equal(child.error, undefined);
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), [
    {
      value: "A B\n",
      whitespaceScans: 1,
      stages: [
        "lowerSteamMdastToGfm",
        "toMarkdown",
        "rendererAutolinkDiagnostics",
      ],
    },
    ...rejectedDocuments.map(() => ({
      value: "",
      whitespaceScans: 0,
      stages: [],
    })),
  ]);
});

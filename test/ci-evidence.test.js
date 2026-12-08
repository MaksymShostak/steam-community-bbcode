// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fork, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import {
  collectEvidence,
  reportEvidence,
} from "../scripts/report-ci-evidence.js";

test("fixture CLI probes leave inherited Actions report files unchanged", () => {
  const root = mkdtempSync(join(tmpdir(), "bbcode-runner-isolation-"));
  try {
    const summary = join(root, "runner-summary.md");
    const output = join(root, "runner-output.txt");
    writeFileSync(summary, "real runner summary\n");
    writeFileSync(output, "real runner output\n");
    const result = spawnSync(
      process.execPath,
      [
        "--test",
        "--test-reporter=tap",
        "--test-name-pattern",
        "^(default renderer qualification verifies all three independent scenarios|available diagnostics survive invalid siblings and missing records are explicit for failed producers)$",
        fileURLToPath(new URL("./ci-evidence.test.js", import.meta.url)),
        fileURLToPath(new URL("./github-rendering.test.js", import.meta.url)),
      ],
      {
        cwd: fileURLToPath(new URL("../", import.meta.url)),
        env: {
          ...process.env,
          NODE_TEST_CONTEXT: undefined,
          GITHUB_STEP_SUMMARY: summary,
          GITHUB_OUTPUT: output,
        },
        encoding: "utf8",
        timeout: 30_000,
        windowsHide: true,
      },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /^ok \d+ - default renderer qualification/mu);
    assert.match(result.stdout, /^ok \d+ - available diagnostics survive/mu);
    assert.equal(readFileSync(summary, "utf8"), "real runner summary\n");
    assert.equal(readFileSync(output, "utf8"), "real runner output\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("hostile diagnostic text stays data, full logs survive summary limits and commands resume after errors", () => {
  const hostile =
    "::error::forged\n::set-env name=TOKEN::stolen\n::fake-token::\n<script>evil</script>\n`$(echo injected)`\n";
  let log = "";
  let summary = "";
  const files = [
    {
      path: "<script>path</script>\n::warning::path",
      bytes: Buffer.from(hostile.repeat(1000)),
    },
    ...Array.from({ length: 1000 }, (/** @type {unknown} */ _, index) => ({
      path: `file-${index}-` + "x".repeat(300),
      bytes: Buffer.from(`record-${index}`),
    })),
  ];
  reportEvidence(files, {
    mode: "fixture",
    env: {
      GITHUB_SHA: "a".repeat(40),
      GITHUB_RUN_ID: "42",
      GITHUB_RUN_ATTEMPT: "2",
      EVIDENCE_OUTCOME: "failure",
    },
    write: (text) => {
      log += text;
    },
    summary: (text) => {
      summary += text;
    },
  });
  const token = (log.split("\n")[0] ?? "").slice("::stop-commands::".length);
  assert.match(token, /^bbcode-[a-f0-9]{64}$/u);
  assert.ok(log.includes(hostile.repeat(1000)));
  assert.ok(log.includes("record-999"));
  assert.ok(log.endsWith(`\n::${token}::\n`));
  assert.ok(Buffer.byteLength(summary) < 65 * 1024);
  assert.doesNotMatch(summary, /<script\b|::set-env/iu);
  assert.match(summary, /&lt;script&gt;path/u);
  assert.match(summary, /1001 complete files/u);
  const lines = /** @type {string[]} */ ([]);
  assert.throws(
    () =>
      reportEvidence(files.slice(0, 1), {
        mode: "fixture",
        write: (text) => {
          lines.push(text);
          if (text.startsWith("Evidence identity:"))
            throw new Error("sink failed");
        },
        summary: () =>
          assert.fail("summary cannot report success after failed streaming"),
      }),
    /sink failed/u,
  );
  assert.match(lines.at(-1) ?? "", /\n::bbcode-[a-f0-9]{64}::\n/u);
});

test("summary paths and identity fields escape HTML regardless of tag casing or syntax", () => {
  /** @type {ReadonlyArray<readonly [string, string]>} */
  const cases = [
    ["<SCRIPT>evil</SCRIPT>", "&lt;SCRIPT&gt;evil&lt;/SCRIPT&gt;"],
    [
      '<ScRiPt src="x">evil</sCrIpT ignored>',
      "&lt;ScRiPt src=&quot;x&quot;&gt;evil&lt;/sCrIpT ignored&gt;",
    ],
    ["<script\tonload='evil'", "&lt;script\tonload=&#39;evil&#39;"],
    [
      "</li><img src=x onerror=evil><li>",
      "&lt;/li&gt;&lt;img src=x onerror=evil&gt;&lt;li&gt;",
    ],
    ["&lt;SCRIPT&gt; & café 🦉", "&amp;lt;SCRIPT&amp;gt; &amp; café 🦉"],
  ];
  for (const [source, escaped] of cases) {
    let log = "";
    let summary = "";
    reportEvidence([{ path: source, bytes: Buffer.from(source) }], {
      mode: "fixture",
      env: { EVIDENCE_LANE: source },
      write: (text) => {
        log += text;
      },
      summary: (text) => {
        summary += text;
      },
    });
    assert.ok(log.includes(`\n${source}\n`), source);
    assert.ok(summary.includes(`<li>${escaped}:`), source);
    // JSON string escaping precedes HTML escaping in the identity block.
    const escapedIdentity = escaped
      .replaceAll("&quot;", "\\&quot;")
      .replaceAll("\t", "\\t");
    assert.ok(
      summary.includes(`&quot;lane&quot;: &quot;${escapedIdentity}&quot;`),
      source,
    );
    assert.doesNotMatch(summary, /<script\b|<img\b/iu);
  }
});

test("report collection uses exact native outputs and exposes absent or redirected evidence", () => {
  const root = mkdtempSync(join(tmpdir(), "bbcode-evidence-"));
  const outside = mkdtempSync(join(tmpdir(), "bbcode-outside-"));
  try {
    assert.throws(
      () => collectEvidence({ root, mode: "consumer" }),
      /unavailable/u,
    );
    mkdirSync(join(root, "artifacts/consumer-qualification"), {
      recursive: true,
    });
    writeFileSync(
      join(root, "artifacts/consumer-qualification/check.json"),
      "{partial failure",
    );
    writeFileSync(
      join(root, "artifacts/consumer-qualification/check.stderr"),
      "native failure",
    );
    const markdown = collectEvidence({ root, mode: "consumer" });
    assert.equal(markdown.length, 2);
    assert.ok(
      markdown.some((file) => file.bytes.toString() === "native failure"),
    );
    assert.ok(
      markdown.some((file) => file.bytes.toString() === "{partial failure"),
    );
    mkdirSync(join(root, "artifacts/github-rendering/run-current"), {
      recursive: true,
    });
    mkdirSync(join(root, "artifacts/github-rendering/run-old"));
    writeFileSync(
      join(root, "artifacts/github-rendering/run-current/response.html"),
      "current",
    );
    writeFileSync(
      join(root, "artifacts/github-rendering/run-old/response.html"),
      "old",
    );
    assert.throws(() => collectEvidence({ root, mode: "renderer" }), /exact/u);
    const renderer = collectEvidence({
      root,
      mode: "renderer",
      rendererDirectory: join(root, "artifacts/github-rendering/run-current"),
    });
    assert.deepEqual(
      renderer.map((file) => file.bytes.toString()),
      ["current"],
    );
    mkdirSync(join(root, "artifacts/runtime-coverage/tmp"), {
      recursive: true,
    });
    writeFileSync(
      join(root, "artifacts/runtime-coverage/coverage-final.json"),
      "native final coverage",
    );
    writeFileSync(
      join(root, "artifacts/runtime-coverage/tmp/coverage-process.json"),
      "temporary V8 process data",
    );
    assert.deepEqual(
      collectEvidence({ root, mode: "converter" }).map((file) =>
        file.bytes.toString(),
      ),
      ["native final coverage"],
    );
    symlinkSync(
      outside,
      join(root, "artifacts/consumer-qualification/redirect"),
      process.platform === "win32" ? "junction" : "dir",
    );
    assert.throws(
      () => collectEvidence({ root, mode: "consumer" }),
      /Redirected/u,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("available diagnostics survive invalid siblings and missing records are explicit for failed producers", () => {
  const root = mkdtempSync(join(tmpdir(), "bbcode-partial-evidence-"));
  const outside = mkdtempSync(join(tmpdir(), "bbcode-partial-outside-"));
  try {
    mkdirSync(join(root, "artifacts/consumer-qualification"), {
      recursive: true,
    });
    writeFileSync(
      join(root, "artifacts/consumer-qualification/a.json"),
      "available before error",
    );
    symlinkSync(
      outside,
      join(root, "artifacts/consumer-qualification/redirect"),
      process.platform === "win32" ? "junction" : "dir",
    );
    writeFileSync(
      join(root, "artifacts/consumer-qualification/z.log"),
      "available after error",
    );
    const result = spawnSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("../scripts/report-ci-evidence.js", import.meta.url),
        ),
        "--mode",
        "consumer",
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          EVIDENCE_OUTCOME: "failure",
          GITHUB_STEP_SUMMARY: join(root, "github-summary.md"),
          GITHUB_OUTPUT: join(root, "github-output.txt"),
        },
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stdout, /available before error/u);
    assert.match(result.stdout, /available after error/u);
    assert.match(result.stdout, /Redirected diagnostic input/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
  let log = "";
  let summary = "";
  reportEvidence(
    [
      {
        path: "consumer-qualification.log",
        bytes: Buffer.from("native failure"),
      },
    ],
    {
      mode: "consumer",
      env: { EVIDENCE_OUTCOME: "failure" },
      write: (text) => {
        log += text;
      },
      summary: (text) => {
        summary += text;
      },
    },
  );
  assert.match(log, /native failure/u);
  assert.match(
    log,
    /Missing evidence.*consumer-report\.json.*consumer-package-lock\.json/u,
  );
  assert.match(summary, /Missing required diagnostic records/u);
  assert.match(summary, /consumer-report\.json/u);
});

test("a successful producer with missing required records cannot qualify through a partial summary", () => {
  let log = "";
  let summary = "";
  assert.throws(
    () =>
      reportEvidence(
        [
          {
            path: "artifacts/consumer-report.json",
            bytes: Buffer.from('{"result":"PASS"}'),
          },
        ],
        {
          mode: "archive",
          env: { EVIDENCE_OUTCOME: "success" },
          write: (text) => {
            log += text;
          },
          summary: (text) => {
            summary += text;
          },
        },
      ),
    /Missing required diagnostic record/u,
  );
  assert.ok(log.includes('"result":"PASS"'));
  assert.match(log, /\n::bbcode-[a-f0-9]{64}::\n/u);
  assert.match(summary, /Missing required diagnostic records/u);
});

test("all diagnostic modes summarize unavailable outputs before any success rejection", () => {
  for (const mode of [
    "converter",
    "mutation",
    "renderer",
    "archive",
    "consumer",
    "release",
    "registry",
  ]) {
    let summary = "";
    reportEvidence(
      [{ path: "partial.log", bytes: Buffer.from("partial output") }],
      {
        mode,
        env: { EVIDENCE_OUTCOME: "failure" },
        write: () => {},
        summary: (text) => {
          summary += text;
        },
      },
    );
    assert.match(summary, /Missing required diagnostic records/u, mode);
    assert.throws(
      () =>
        reportEvidence(
          [{ path: "partial.log", bytes: Buffer.from("partial output") }],
          {
            mode,
            env: { EVIDENCE_OUTCOME: "success" },
            write: () => {},
            summary: (text) => {
              assert.match(text, /Missing required diagnostic records/u, mode);
            },
          },
        ),
      /Missing required diagnostic record/u,
      mode,
    );
  }
});

test("renderer evidence requires complete hash-bound groups for each selected scenario", (context) => {
  const root = mkdtempSync(join(tmpdir(), "bbcode-renderer-evidence-"));
  context.after(() => rmSync(root, { recursive: true }));
  const rendererDirectory = join(
    root,
    "artifacts",
    "github-rendering",
    "run-current",
  );
  for (const name of ["presentation", "literal-autolinks", "flow-whitespace"])
    mkdirSync(join(rendererDirectory, name), { recursive: true });

  const collection = { root, mode: "renderer", rendererDirectory };
  /** @param {string} rendererScenario @param {string} [outcome] */
  function report(rendererScenario, outcome = "success") {
    let log = "";
    reportEvidence(collectEvidence(collection), {
      ...collection,
      rendererScenario,
      env: { EVIDENCE_OUTCOME: outcome },
      write: (text) => {
        log += text;
      },
      summary: () => {},
    });
    return log;
  }
  /**
   * Independently describe each request and its retained response.
   * @param {string} scenario @param {"primary" | "reference"} role
   */
  function retain(scenario, role) {
    const directory = join(rendererDirectory, scenario);
    const prefix = role === "reference" ? "reference-" : "";
    const request = "Fixture " + scenario + " " + role + "\n";
    const response = "<p>" + request.trim() + "</p>\r\n";
    writeFileSync(join(directory, prefix + "request.md"), request);
    writeFileSync(join(directory, prefix + "response.html"), response);
    writeFileSync(
      join(directory, prefix + "provenance.json"),
      JSON.stringify({
        scenario,
        role,
        requestSha256: createHash("sha256").update(request).digest("hex"),
        responseSha256: createHash("sha256").update(response).digest("hex"),
      }),
    );
  }

  writeFileSync(
    join(rendererDirectory, "presentation", "request.md"),
    "first request\n",
  );
  writeFileSync(
    join(rendererDirectory, "literal-autolinks", "response.html"),
    "<p>different group</p>\n",
  );
  assert.throws(() => report("all"), /presentation\/response\.html/u);
  assert.match(report("all", "failure"), /first request/u);
  assert.match(report("all", "failure"), /literal-autolinks\/request\.md/u);

  retain("presentation", "primary");
  assert.doesNotMatch(report("presentation"), /Missing evidence/u);
  retain("literal-autolinks", "primary");
  retain("flow-whitespace", "primary");
  assert.throws(
    () => report("all"),
    /flow-whitespace\/reference-provenance\.json/u,
  );
  retain("flow-whitespace", "reference");
  assert.doesNotMatch(report("all"), /Missing evidence/u);
  assert.throws(() => report("unknown"), /Unknown rendering scenario/u);
  const unknownSelection = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../scripts/report-ci-evidence.js", import.meta.url),
      ),
      "--mode",
      "renderer",
      "--renderer-directory",
      rendererDirectory,
      "--scenario",
      "unknown",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        EVIDENCE_OUTCOME: undefined,
        GITHUB_STEP_SUMMARY: undefined,
      },
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    },
  );
  assert.equal(unknownSelection.error, undefined);
  assert.equal(unknownSelection.status, 1);
  assert.match(unknownSelection.stdout, /Unknown rendering scenario/u);

  if (process.platform !== "win32") {
    // A literal backslash is part of a POSIX filename. This file is outside
    // the presentation group and cannot replace its native provenance file.
    writeFileSync(
      join(rendererDirectory, "presentation\\provenance.json"),
      "{}",
    );
    assert.doesNotMatch(report("all"), /Missing evidence/u);
  }

  for (const file of ["request.md", "response.html", "provenance.json"]) {
    copyFileSync(
      join(rendererDirectory, "literal-autolinks", file),
      join(rendererDirectory, "presentation", file),
    );
  }
  assert.throws(
    () => report("all"),
    /presentation\/provenance\.json.*scenario/iu,
  );
  retain("presentation", "primary");
  writeFileSync(
    join(rendererDirectory, "presentation", "response.html"),
    "<p>Changed bytes</p>\n",
  );
  assert.throws(() => report("all"), /presentation\/response\.html.*SHA-256/u);
  rmSync(join(rendererDirectory, "presentation", "request.md"));
  const partial = report("all", "failure");
  assert.match(partial, /Missing evidence.*presentation\/request\.md/u);
  assert.match(
    partial,
    /Missing evidence.*presentation\/response\.html.*SHA-256/u,
  );
  assert.throws(
    () =>
      collectEvidence({
        ...collection,
        rendererDirectory: join(rendererDirectory, "presentation"),
      }),
    /outside its output contract/u,
  );
});

/** @param {import('node:test').TestContext} context */
function registryVerifierFixture(context) {
  const root = mkdtempSync(join(tmpdir(), "bbcode-registry-evidence-"));
  context.after(() => rmSync(root, { recursive: true }));
  const candidateDirectory = join(root, "candidate");
  const output = join(root, "registry-verification");
  mkdirSync(candidateDirectory);
  const filename = "steam-community-bbcode-1.0.0-rc.1.tgz";
  const tarballSha256 =
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  const repository = "MaksymShostak/steam-community-bbcode";
  const commit = "a".repeat(40);
  writeFileSync(join(candidateDirectory, filename), "abc");
  writeFileSync(
    join(candidateDirectory, "candidate.json"),
    JSON.stringify({
      schemaVersion: 2,
      package: {
        name: "steam-community-bbcode",
        version: "1.0.0-rc.1",
        private: false,
        license: "AGPL-3.0-only",
      },
      source: { commit, dirty: false },
      tarball: {
        filename,
        sha256: tarballSha256,
        integrity:
          "sha512-" + createHash("sha512").update("abc").digest("base64"),
      },
      release: {
        repository,
        repositoryId: "1234",
        ref: "refs/heads/main",
        workflowSha: commit,
        runId: "5678",
        runAttempt: "1",
      },
    }),
  );
  const verifier = fileURLToPath(
    new URL("../scripts/qualify-public-registry.js", import.meta.url),
  );
  const stub = new URL(
    "./fixtures/release/registry-verification-stub.mjs",
    import.meta.url,
  );
  const execArgv = ["--import", stub.href];
  const args = [
    "--candidate",
    candidateDirectory,
    "--output",
    output,
    "--tag",
    "next",
    "--publication-attempt",
    "2",
  ];

  /** @param {string} stage */
  function environment(stage) {
    return {
      ...process.env,
      npm_execpath: fileURLToPath(stub),
      GITHUB_OUTPUT: join(root, stage + "-step-output"),
      REGISTRY_FIXTURE_OUTPUT: output,
      REGISTRY_FIXTURE_STAGE: stage,
    };
  }
  /** @param {string} stage @param {string[]} [extraArgs] */
  function run(stage, extraArgs = []) {
    return spawnSync(
      process.execPath,
      [...execArgv, verifier, ...args, ...extraArgs],
      {
        cwd: root,
        env: environment(stage),
        encoding: "utf8",
        windowsHide: true,
        timeout: 10000,
      },
    );
  }
  /** @param {string} stage */
  function handoff(stage) {
    /** @type {Map<string, string>} */
    const values = new Map();
    const content = readFileSync(environment(stage).GITHUB_OUTPUT, "utf8");
    for (const line of content.trim().split(/\r?\n/u)) {
      const [name, value] = line.split("=");
      assert.ok(name && value);
      values.set(name, value);
    }
    assert.equal(values.get("tarball-sha256"), tarballSha256);
    const registryInvocationId = values.get("invocation-id");
    assert.ok(registryInvocationId);
    return {
      root,
      mode: "registry",
      registryDirectory: "registry-verification",
      registryInvocationId,
      registryTarballSha256: tarballSha256,
    };
  }
  return {
    root,
    output,
    verifier,
    args,
    execArgv,
    environment,
    run,
    handoff,
    tarballSha256,
  };
}

test("registry verification refuses an invalid publication attempt before claiming output", (context) => {
  const fixture = registryVerifierFixture(context);
  const refused = fixture.run("unavailable", ["--publication-attempt", "0"]);
  assert.equal(refused.error, undefined);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Invalid publication attempt/u);
  assert.doesNotMatch(refused.stderr, /Fixture transport reached/u);
  assert.equal(existsSync(fixture.output), false);
  assert.equal(
    existsSync(fixture.environment("unavailable").GITHUB_OUTPUT),
    false,
  );
});

test("registry verifier destinations cannot overlap the npm staging namespace", (context) => {
  const fixture = registryVerifierFixture(context);
  const stage = join(
    fixture.root,
    ".registry-consumer-12222222-2222-4222-8222-222222222222",
  );
  mkdirSync(stage);
  const nested = join(stage, "another-verification");
  for (const directory of [stage, nested]) {
    const refused = fixture.run("unavailable", ["--output", directory]);
    assert.equal(refused.error, undefined);
    assert.equal(refused.status, 1);
    assert.match(
      refused.stderr,
      /registry consumer staging directory is reserved/iu,
    );
    assert.doesNotMatch(refused.stderr, /Fixture transport reached/u);
  }
  assert.equal(existsSync(join(stage, "registry-invocation.json")), false);
  assert.equal(existsSync(nested), false);
  assert.equal(
    existsSync(fixture.environment("unavailable").GITHUB_OUTPUT),
    false,
  );
});

test("the native package consumer cannot recreate a missing registry staging directory", (context) => {
  const fixture = registryVerifierFixture(context);
  const missing = join(fixture.root, "moved-staging-directory");
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../scripts/test-package-consumers.js", import.meta.url),
      ),
      "--coordinate",
      "steam-community-bbcode@1.0.0-rc.1",
      "--output",
      missing,
      "--require-existing-output",
    ],
    {
      cwd: fixture.root,
      env: fixture.environment("unavailable"),
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    },
  );
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ENOENT.*moved-staging-directory/u);
  assert.equal(existsSync(missing), false);
});

test("registry reporting retains current npm receipts after interruption before transfer", (context) => {
  const fixture = registryVerifierFixture(context);
  const result = fixture.run("interrupted");
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /Fixture verifier interrupted before receipt transfer/u,
  );
  const files = collectEvidence(fixture.handoff("interrupted"));
  assert.ok(
    files.some(({ path }) => path.endsWith("consumer-package-lock.json")),
  );
  assert.ok(files.some(({ path }) => path.endsWith("signature-audit.json")));
  assert.ok(
    files.every(({ path }) => !path.endsWith("registry-verification.json")),
  );
});

test("registry verification publishes current success and refuses a retry in the same directory", (context) => {
  const fixture = registryVerifierFixture(context);
  // Existing empty directories are part of the local CLI contract.
  mkdirSync(fixture.output);
  const success = fixture.run("complete");
  assert.equal(success.error, undefined);
  assert.equal(success.status, 0, success.stderr);
  const handoff = fixture.handoff("complete");
  const reportPath = join(fixture.output, "registry-verification.json");
  const retained = readFileSync(reportPath, "utf8");
  /** @type {{result: string, invocationId: string, coordinate: string, tarballSha256: string, publicationAttempt: string}} */
  const report = JSON.parse(retained);
  assert.equal(report.result, "PASS");
  assert.equal(report.invocationId, handoff.registryInvocationId);
  assert.equal(report.coordinate, "steam-community-bbcode@1.0.0-rc.1");
  assert.equal(report.tarballSha256, fixture.tarballSha256);
  assert.equal(report.publicationAttempt, "2");
  assert.ok(
    collectEvidence(handoff).some(({ path }) =>
      path.endsWith("registry-verification.json"),
    ),
  );
  const nested = join(fixture.output, "separate-verification");
  mkdirSync(nested);
  writeFileSync(
    join(nested, "registry-verification.json"),
    '{"result":"another invocation"}',
  );
  assert.ok(
    collectEvidence(handoff).every(
      ({ path }) => !path.includes("separate-verification"),
    ),
    "Only this invocation's direct output files belong in its report",
  );

  const retry = fixture.run("unavailable");
  assert.equal(retry.error, undefined);
  assert.equal(retry.status, 1, retry.stderr);
  assert.match(retry.stderr, /registry verification.*empty/iu);
  assert.doesNotMatch(retry.stderr, /Fixture transport reached/u);
  assert.equal(
    existsSync(fixture.environment("unavailable").GITHUB_OUTPUT),
    false,
  );
  assert.equal(readFileSync(reportPath, "utf8"), retained);
  for (const obsolete of [
    { registryInvocationId: "" },
    { registryInvocationId: "12222222-2222-4222-8222-222222222222" },
    { registryTarballSha256: "0".repeat(64) },
  ]) {
    assert.throws(
      () => collectEvidence({ ...handoff, ...obsolete }),
      /registry.*invocation/iu,
    );
  }
  writeFileSync(
    reportPath,
    JSON.stringify({ ...report, invocationId: "previous-invocation" }),
  );
  assert.throws(() => collectEvidence(handoff), /registry.*invocation/iu);
});

/**
 * @param {import('node:test').TestContext} context
 * @param {ReturnType<typeof registryVerifierFixture>} fixture
 * @param {string} stage
 * @param {() => void} duringRequest
 */
async function withPausedVerifier(context, fixture, stage, duringRequest) {
  const child = fork(fixture.verifier, fixture.args, {
    cwd: fixture.root,
    execArgv: fixture.execArgv,
    env: fixture.environment(stage),
    stdio: ["ignore", "ignore", "pipe", "ipc"],
    windowsHide: true,
  });
  let stderr = "";
  child.stderr?.on("data", (/** @type {Buffer} */ bytes) => {
    stderr += String(bytes);
  });
  /** @type {Promise<number | null>} */
  const finished = new Promise((resolve) => {
    child.once("close", resolve);
  });
  try {
    const atRegistry = once(child, "message", { signal: context.signal }).then(
      (/** @type {unknown[]} */ messages) => messages[0],
    );
    const ready = await Promise.race([atRegistry, finished]);
    assert.equal(ready, "registry-request", stderr);
    duringRequest();
  } finally {
    if (child.connected) child.send("continue");
    await finished;
  }
  return { status: await finished, stderr };
}

test(
  "a losing registry verifier cannot report the active verifier's partial evidence",
  { timeout: 15000 },
  async (context) => {
    const fixture = registryVerifierFixture(context);
    const result = await withPausedVerifier(context, fixture, "held", () => {
      const losing = fixture.run("unavailable");
      assert.equal(losing.error, undefined);
      assert.equal(losing.status, 1, losing.stderr);
      assert.match(losing.stderr, /registry verification.*empty/iu);
      assert.equal(
        existsSync(fixture.environment("unavailable").GITHUB_OUTPUT),
        false,
      );
    });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Fixture signature service stopped/u);
    const handoff = fixture.handoff("held");
    assert.equal(
      existsSync(join(fixture.output, "registry-verification.json")),
      false,
    );
    let log = "";
    reportEvidence(collectEvidence(handoff), {
      mode: "registry",
      env: { EVIDENCE_OUTCOME: "failure" },
      write: (text) => {
        log += text;
      },
      summary: () => {},
    });
    assert.match(log, /registry-metadata\.json/u);
    assert.match(log, /Missing evidence.*registry-verification\.json/u);
    assert.throws(
      () => collectEvidence({ ...handoff, registryInvocationId: "" }),
      /registry.*invocation/iu,
    );
  },
);

test(
  "a registry verifier stops when its claimed path now belongs to a newer attempt",
  { timeout: 15000 },
  async (context) => {
    const fixture = registryVerifierFixture(context);
    const originalPath = join(fixture.root, "moved-verification");
    const reportPath = join(fixture.output, "registry-verification.json");
    let retained = "";
    const older = await withPausedVerifier(
      context,
      fixture,
      "relocated",
      () => {
        renameSync(fixture.output, originalPath);
        const newer = fixture.run("complete");
        assert.equal(newer.error, undefined);
        assert.equal(newer.status, 0, newer.stderr);
        retained = readFileSync(reportPath, "utf8");
      },
    );
    assert.equal(older.status, 1, older.stderr);
    assert.match(older.stderr, /registry.*invocation/iu);
    assert.equal(readFileSync(reportPath, "utf8"), retained);
    assert.equal(
      existsSync(join(originalPath, "registry-verification.json")),
      false,
    );
  },
);

test("only package transport and unfiltered SARIF are retained by Actions", () => {
  const expected = {
    "steam-community-bbcode": ["bbcode-consumer-archive"],
    "node-consumers": [],
    "steam-community-bbcode-renderer": [],
    "steam-community-bbcode-release": ["steam-community-bbcode-candidate"],
    codeql: ["codeql-unfiltered-javascript-${{ github.run_attempt }}"],
  };
  for (const [name, inventory] of Object.entries(expected)) {
    /** @type {{jobs: Record<string, {steps?: {uses?: string, with: Record<string, unknown>}[]}>}} */
    const workflow = parse(
      readFileSync(
        new URL(`../.github/workflows/${name}.yml`, import.meta.url),
        "utf8",
      ),
    );
    const uploads = Object.values(workflow.jobs).flatMap((job) =>
      (job.steps ?? []).filter((step) =>
        step.uses?.startsWith("actions/upload-artifact@"),
      ),
    );
    assert.deepEqual(
      uploads.map((step) => step.with["name"]),
      inventory,
      name,
    );
    for (const upload of uploads) {
      assert.equal(
        upload.with["retention-days"],
        name === "codeql"
          ? undefined
          : name === "steam-community-bbcode"
            ? 7
            : 30,
      );
    }
  }
});

test("documentation selection is required while explicit release checks stay broad", () => {
  /** @type {{jobs: {selection: unknown, qualification: {needs: string[]}, markdown: {if?: unknown}}, on: Record<'workflow_call' | 'workflow_dispatch', {inputs: Record<string, {default: boolean}>}>}} */
  const workflow = parse(
    readFileSync(
      new URL(
        "../.github/workflows/steam-community-bbcode.yml",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.ok(workflow.jobs.selection);
  assert.ok(workflow.jobs.qualification.needs.includes("selection"));
  assert.ok(workflow.jobs.qualification.needs.includes("consumer-archive"));
  assert.equal(
    workflow.on.workflow_call.inputs["force-package"]?.default,
    true,
  );
  assert.equal(
    workflow.on.workflow_dispatch.inputs["force-package"]?.default,
    true,
  );
  assert.equal(workflow.jobs.markdown.if, undefined);
});

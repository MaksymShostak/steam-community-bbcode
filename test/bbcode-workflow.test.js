// SPDX-License-Identifier: MIT
// Adapted from the ONI workflow regression; see bbcode-workflow.LICENSE.
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseDocument, isMap, isSeq, isScalar } from "yaml";
import {
  projectActionVersions,
  synchronizeActionVersions,
} from "../scripts/project-action-versions.js";
import {
  projectUbuntuRunners,
  synchronizeUbuntuRunners,
  ubuntuRunner,
} from "../scripts/syncUbuntuRunners.js";

const source = readFileSync(
  new URL("../.github/workflows/steam-community-bbcode.yml", import.meta.url),
  "utf8",
);
const workflow = parseDocument(source);
assert.deepEqual(workflow.errors, []);
const consumers = parseDocument(
  readFileSync(
    new URL("../.github/workflows/node-consumers.yml", import.meta.url),
    "utf8",
  ),
);
const release = parseDocument(
  readFileSync(
    new URL(
      "../.github/workflows/steam-community-bbcode-release.yml",
      import.meta.url,
    ),
    "utf8",
  ),
);
assert.deepEqual(consumers.errors, []);
assert.deepEqual(release.errors, []);

const nodeSetupAction = "$/.github/actions/setup-node";

test("the action catalog covers workflows and composite actions", () => {
  synchronizeActionVersions();
  const path = "../.github/workflows/codeql.yml";
  const codeql = readFileSync(new URL(path, import.meta.url), "utf8");
  const stale = codeql
    .replace(/(uses: github\/codeql-action\/[^@\s]+)@\S+ # v[\d.]+/gu, "$1@v4")
    .replace(
      /(uses: advanced-security\/filter-sarif)@\S+ # v[\d.]+/u,
      "$1@v1 # v1",
    );
  assert.notEqual(stale, codeql);
  assert.equal(projectActionVersions(path, stale), codeql);
  assert.throws(
    () =>
      projectActionVersions(
        path,
        codeql.replace("advanced-security/filter-sarif", "example/unknown"),
      ),
    /register example\/unknown/u,
  );
});

const referenceLanes = [
  { file: ".github/node-versions/22", major: "22" },
  { file: ".github/node-versions/24", major: "24" },
  { file: ".node-version", major: "26" },
];

test("the runner policy projects every managed Steam workflow", () => {
  synchronizeUbuntuRunners();
  const old = ubuntuRunner === "ubuntu-24.04" ? "ubuntu-26.04" : "ubuntu-24.04";
  const file = "steam-community-bbcode.yml";
  const previous = projectUbuntuRunners(file, source, old);
  assert.notEqual(previous, source);
  assert.equal(projectUbuntuRunners(file, previous), source);
  const commented = source + "\n# Earlier runner: ubuntu-24.04\n";
  assert.equal(projectUbuntuRunners(file, commented), commented);
  const extra = "\n  extra: {runs-on: [ubuntu-24.04], steps: []}\n";
  assert.throws(
    () => projectUbuntuRunners(file, source + extra),
    /unmanaged Ubuntu selector/u,
  );
  const moved = source.replace(
    `runs-on: ${ubuntuRunner}`,
    "runs-on: windows-2025",
  );
  assert.throws(
    () => projectUbuntuRunners(file, moved + extra),
    /selection has no supported Ubuntu selector/u,
  );
});

test("consumer minimums and exact references gate publication of the same candidate", () => {
  const matrix = consumers.getIn(
    ["jobs", "consumer", "strategy", "matrix", "node"],
    true,
  );
  assert.ok(isSeq(matrix));
  assert.deepEqual(matrix.toJSON(), [
    { version: "22.11.0", major: "22" },
    { version: "24.11.0", major: "24" },
    { version: "26.0.0", major: "26" },
    ...referenceLanes,
  ]);
  for (const { file, major } of referenceLanes) {
    const version = readFileSync(
      new URL(`../${file}`, import.meta.url),
      "utf8",
    ).trim();
    assert.match(version, /^\d+\.\d+\.\d+$/u);
    assert.equal(version.split(".")[0], major);
  }
  assert.deepEqual(sequenceValues(["jobs", "consumers", "needs"]), [
    "selection",
    "consumer-archive",
  ]);
  const preliminaryInputs = workflow.getIn(["jobs", "consumers", "with"], true);
  assert.ok(isMap(preliminaryInputs));
  assert.deepEqual(preliminaryInputs.toJSON(), {
    "artifact-id": "${{ needs.consumer-archive.outputs.artifact_id }}",
    "tarball-sha256": "${{ needs.consumer-archive.outputs.tarball_sha256 }}",
  });
  assert.equal(release.getIn(["jobs", "consumers", "needs"]), "candidate");
  assert.equal(
    release.getIn(["jobs", "consumers", "uses"]),
    "./.github/workflows/node-consumers.yml",
  );
  const releaseInputs = release.getIn(["jobs", "consumers", "with"], true);
  assert.ok(isMap(releaseInputs));
  assert.deepEqual(releaseInputs.toJSON(), {
    "artifact-id": "${{ needs.candidate.outputs.artifact_id }}",
    "tarball-sha256": "${{ needs.candidate.outputs.tarball_sha256 }}",
  });
  const gates = release.getIn(["jobs", "publish", "needs"], true);
  assert.ok(isSeq(gates));
  assert.deepEqual(gates.toJSON(), ["candidate", "consumers"]);
  const steps = consumers.getIn(["jobs", "consumer", "steps"], true);
  assert.ok(isSeq(steps));
  const download = steps.items.find(
    (step) =>
      isMap(step) &&
      String(step.get("uses")).startsWith("actions/download-artifact@"),
  );
  assert.ok(isMap(download));
  for (const input of ["artifact-id", "tarball-sha256"]) {
    assert.equal(
      consumers.getIn(["on", "workflow_call", "inputs", input, "required"]),
      true,
    );
  }
  const validateIndex = steps.items.findIndex(
    (step) =>
      isMap(step) &&
      step.get("name") === "Check the producing archive identity",
  );
  assert.ok(
    validateIndex >= 0 && validateIndex < steps.items.indexOf(download),
  );
  assert.equal(download.getIn(["with", "name"]), undefined);
  assert.equal(
    download.getIn(["with", "artifact-ids"]),
    "${{ inputs.artifact-id }}",
  );
  assert.equal(download.getIn(["with", "merge-multiple"]), true);
  assert.equal(download.getIn(["with", "digest-mismatch"]), "error");
  const check = steps.items.find(
    (step) =>
      isMap(step) &&
      step.get("name") === "Check the retained package on the consumer runtime",
  );
  assert.ok(isMap(check));
  assert.match(
    String(check.get("run")),
    /--archive .*--runtime .*--node-types /,
  );
  assert.equal(check.get("if"), undefined);
  assert.equal(check.get("continue-on-error"), undefined);
});
const bash =
  process.platform === "win32"
    ? resolve(
        execFileSync("git", ["--exec-path"], {
          encoding: "utf8",
          windowsHide: true,
        }).trim(),
        "../../../bin/bash.exe",
      )
    : "bash";

/** @param {(string | number)[]} path */
function sequenceValues(path) {
  const node = workflow.getIn(path, true);
  assert.ok(isSeq(node));
  return node.items.map((item) => {
    assert.ok(isScalar(item));
    return item.value;
  });
}

test("short checks gate mutation without tolerating failed prerequisites", () => {
  assert.deepEqual(sequenceValues(["jobs", "converter", "needs"]), [
    "selection",
    "dependency-review",
    "markdown",
  ]);
  assert.deepEqual(sequenceValues(["jobs", "mutation", "needs"]), [
    "selection",
    "converter",
  ]);
  assert.equal(
    workflow.getIn(["jobs", "mutation", "if"]),
    "${{ needs.selection.outputs.package-required == 'true' && inputs.run-mutation == true }}",
  );
  assert.equal(
    workflow.getIn([
      "on",
      "workflow_call",
      "inputs",
      "run-mutation",
      "default",
    ]),
    true,
  );
  assert.equal(
    workflow.getIn([
      "on",
      "workflow_dispatch",
      "inputs",
      "run-mutation",
      "default",
    ]),
    false,
  );
  for (const job of ["dependency-review", "converter"]) {
    assert.equal(
      workflow.getIn(["jobs", job, "if"]),
      job === "converter"
        ? "needs.selection.outputs.package-required == 'true'"
        : undefined,
    );
    assert.equal(workflow.getIn(["jobs", job, "continue-on-error"]), undefined);
  }
  assert.deepEqual(
    sequenceValues(["jobs", "mutation", "strategy", "matrix", "profile"]),
    ["library", "cli"],
  );
});

test("aggregate observes every prerequisite even after failure", () => {
  assert.deepEqual(sequenceValues(["jobs", "qualification", "needs"]), [
    "selection",
    "dependency-review",
    "converter",
    "consumer-archive",
    "mutation",
    "consumers",
    "markdown",
  ]);
  assert.equal(workflow.getIn(["jobs", "qualification", "if"]), "always()");
  assert.equal(
    workflow.getIn(["jobs", "qualification", "steps", 0, "if"]),
    undefined,
  );
  assert.equal(
    workflow.getIn(["jobs", "qualification", "steps", 0, "continue-on-error"]),
    undefined,
  );
  for (const [key, job] of [
    ["SELECTION_RESULT", "selection"],
    ["ARCHIVE_RESULT", "consumer-archive"],
    ["DEPENDENCY_REVIEW_RESULT", "dependency-review"],
    ["CHECK_RESULT", "converter"],
    ["CONSUMER_RESULT", "consumers"],
    ["MUTATION_RESULT", "mutation"],
    ["MARKDOWN_RESULT", "markdown"],
  ]) {
    assert.equal(
      workflow.getIn(["jobs", "qualification", "steps", 0, "env", key]),
      "${{ needs." + job + ".result }}",
    );
  }
});

/** @type {Record<string, string>} */
const success = {
  SELECTION_RESULT: "success",
  PACKAGE_REQUIRED: "true",
  ARCHIVE_RESULT: "success",
  MUTATION_REQUIRED: "true",
  DEPENDENCY_REVIEW_RESULT: "success",
  CHECK_RESULT: "success",
  CONSUMER_RESULT: "success",
  MUTATION_RESULT: "success",
  MARKDOWN_RESULT: "success",
};
const cases = [
  { name: "all succeed", env: success, status: 0 },
  {
    name: "proven docs permits precisely the package skips",
    env: {
      ...success,
      PACKAGE_REQUIRED: "false",
      CHECK_RESULT: "skipped",
      ARCHIVE_RESULT: "skipped",
      CONSUMER_RESULT: "skipped",
      MUTATION_RESULT: "skipped",
    },
    status: 0,
  },
  ...["", "typo"].map((required) => ({
    name: `invalid package selection ${required || "absent"}`,
    env: { ...success, PACKAGE_REQUIRED: required },
    status: 1,
  })),
  ...[
    "CHECK_RESULT",
    "ARCHIVE_RESULT",
    "CONSUMER_RESULT",
    "MUTATION_RESULT",
    "MARKDOWN_RESULT",
    "SELECTION_RESULT",
  ].flatMap((stage) =>
    ["failure", "cancelled", "", "success"].map((result) => ({
      name: `docs rejects unexpected ${stage} ${result || "absence"}`,
      env: {
        ...success,
        PACKAGE_REQUIRED: "false",
        CHECK_RESULT: "skipped",
        ARCHIVE_RESULT: "skipped",
        CONSUMER_RESULT: "skipped",
        MUTATION_RESULT: "skipped",
        [stage]: result,
      },
      status:
        ["MARKDOWN_RESULT", "SELECTION_RESULT"].includes(stage) &&
        result === "success"
          ? 0
          : 1,
    })),
  ),
  ...[
    "SELECTION_RESULT",
    "ARCHIVE_RESULT",
    "DEPENDENCY_REVIEW_RESULT",
    "CHECK_RESULT",
    "MUTATION_RESULT",
    "CONSUMER_RESULT",
    "MARKDOWN_RESULT",
  ].flatMap((stage) =>
    ["failure", "cancelled", "skipped", ""].map((result) => ({
      name: `${stage} ${result || "absent"}`,
      env: { ...success, [stage]: result },
      status: 1,
    })),
  ),
  {
    name: "iteration permits only an unrequested skip",
    env: { ...success, MUTATION_REQUIRED: "false", MUTATION_RESULT: "skipped" },
    status: 0,
  },
  ...["success", "failure", "cancelled", ""].map((result) => ({
    name: `iteration rejects unexpected mutation ${result || "absence"}`,
    env: { ...success, MUTATION_REQUIRED: "false", MUTATION_RESULT: result },
    status: 1,
  })),
  ...["", "typo"].map((required) => ({
    name: `invalid mutation requirement ${required || "absence"}`,
    env: { ...success, MUTATION_REQUIRED: required },
    status: 1,
  })),
];
for (const scenario of cases) {
  test(`actual Bash aggregate: ${scenario.name}`, () => {
    const command = workflow.getIn([
      "jobs",
      "qualification",
      "steps",
      0,
      "run",
    ]);
    assert.ok(typeof command === "string");
    const result = spawnSync(
      bash,
      ["--noprofile", "--norc", "-eo", "pipefail", "-c", command],
      {
        encoding: "utf8",
        windowsHide: true,
        env: { ...process.env, ...scenario.env },
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, scenario.status);
  });
}

test("qualification preserves the supported runtime matrix and unprivileged actions", () => {
  assert.deepEqual(
    sequenceValues(["jobs", "converter", "strategy", "matrix", "os"]),
    [ubuntuRunner, "windows-latest"],
  );
  const lanes = workflow.getIn(
    ["jobs", "converter", "strategy", "matrix", "node"],
    true,
  );
  assert.ok(isSeq(lanes));
  assert.deepEqual(lanes.toJSON(), [
    { version: "22.22.2", major: "22" },
    { version: "24.15.0", major: "24" },
    { version: "26.11.1", major: "26" },
    ...referenceLanes,
  ]);
  assert.equal(workflow.getIn(["permissions", "contents"]), "read");
  assert.doesNotMatch(
    source,
    /id-token:|secrets\.|pull_request_target|continue-on-error:/u,
  );
  const nodeSetup = parseDocument(
    readFileSync(
      new URL("../.github/actions/setup-node/action.yml", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(nodeSetup.errors, []);
  assert.equal(nodeSetup.getIn(["runs", "using"]), "composite");
  const nodeSteps = nodeSetup.getIn(["runs", "steps"], true);
  assert.ok(isSeq(nodeSteps));
  assert.equal(nodeSteps.items.length, 1);
  assert.match(
    String(nodeSetup.getIn(["runs", "steps", 0, "uses"])),
    /^actions\/setup-node@[a-f0-9]{40}$/u,
  );
  const nodeInputs = nodeSetup.getIn(["runs", "steps", 0, "with"], true);
  assert.ok(isMap(nodeInputs));
  assert.deepEqual(nodeInputs.toJSON(), {
    "node-version": "${{ inputs.node-version }}",
    "node-version-file": "${{ inputs.node-version-file }}",
    "registry-url": "${{ inputs.registry-url }}",
    "package-manager-cache": false,
  });
  const jobs = workflow.get("jobs", true);
  assert.ok(isMap(jobs));
  for (const pair of jobs.items) {
    assert.ok(isMap(pair.value));
    const reusable = pair.value.get("uses");
    if (reusable !== undefined) {
      assert.equal(reusable, "./.github/workflows/node-consumers.yml");
      continue;
    }
    const steps = pair.value.get("steps", true);
    assert.ok(isSeq(steps));
    for (const step of steps.items) {
      assert.ok(isMap(step));
      const action = step.get("uses");
      if (action === undefined) continue;
      assert.ok(typeof action === "string");
      if (
        action !== "./.github/actions/setup-npm" &&
        action !== nodeSetupAction
      )
        assert.match(action, /@[a-f0-9]{40}$/u);
      if (action.startsWith("actions/checkout@"))
        assert.equal(step.getIn(["with", "persist-credentials"]), false);
    }
  }
});

test("standalone qualification runs root checks and native bootstrap for every development lane without ONI routing", () => {
  assert.doesNotMatch(
    source,
    /tools\/steam-community-bbcode|selectPullRequestChecks|steps\.scope|check:converter/u,
  );
  assert.equal(
    workflow.getIn(["jobs", "qualification", "name"]),
    "BBCode / Qualification",
  );
  assert.equal(workflow.getIn(["on", "pull_request", "paths"]), undefined);
  assert.equal(
    workflow.getIn(["on", "pull_request", "paths-ignore"]),
    undefined,
  );
  assert.equal(workflow.getIn(["on", "push", "paths"]), undefined);
  assert.equal(workflow.getIn(["on", "push", "paths-ignore"]), undefined);
  const steps = workflow.getIn(["jobs", "converter", "steps"], true);
  assert.ok(isSeq(steps));
  const bootstrap = steps.items.find(
    (step) =>
      isMap(step) &&
      step.get("name") === "Exercise standalone development setup",
  );
  assert.ok(isMap(bootstrap));
  assert.equal(bootstrap.get("if"), undefined);
  assert.equal(bootstrap.get("run"), "npm run set-up:development");
  const npmSetupIndex = steps.items.findIndex(
    (step) => isMap(step) && step.get("uses") === "./.github/actions/setup-npm",
  );
  assert.ok(
    npmSetupIndex >= 0 && npmSetupIndex < steps.items.indexOf(bootstrap),
  );
  const check = steps.items.find(
    (step) =>
      isMap(step) &&
      step.get("name") === "Check the converter and real packed consumer",
  );
  assert.ok(isMap(check));
  assert.equal(check.get("if"), undefined);
  assert.equal(check.get("run"), "npm run check:product");
  const report = steps.items.find(
    (step) =>
      isMap(step) && step.get("name") === "Report converter qualification",
  );
  assert.ok(isMap(report));
  assert.equal(report.get("shell"), "bash");
  assert.equal(
    report.get("run"),
    "npm run generate:ci-evidence -- --mode converter",
  );
});

test("dependency review is PR-only while the job remains an unconditional prerequisite", () => {
  const events = workflow.get("on", true);
  assert.ok(isMap(events));
  assert.deepEqual(
    events.items.map((pair) => {
      assert.ok(isScalar(pair.key));
      return pair.key.value;
    }),
    ["pull_request", "push", "workflow_call", "workflow_dispatch"],
  );
  const review = workflow.getIn(["jobs", "dependency-review"], true);
  assert.ok(isMap(review));
  assert.equal(review.get("if"), undefined);
  assert.equal(review.get("needs"), undefined);
  const steps = review.get("steps", true);
  assert.ok(isSeq(steps));
  const check = steps.items.find(
    (step) =>
      isMap(step) && step.get("name") === "Review introduced dependencies",
  );
  assert.ok(isMap(check));
  assert.equal(check.get("if"), "github.event_name == 'pull_request'");
  assert.equal(check.getIn(["with", "fail-on-severity"]), "low");
  assert.equal(
    check.getIn(["with", "fail-on-scopes"]),
    "runtime, development, unknown",
  );
});

test("dedicated full Markdown controls gate qualification and the compatible release candidate", () => {
  assert.deepEqual(
    sequenceValues(["jobs", "markdown", "strategy", "matrix", "os"]),
    [ubuntuRunner, "windows-2025"],
  );
  const steps = workflow.getIn(["jobs", "markdown", "steps"], true);
  assert.ok(isSeq(steps));
  const runs = steps.items.map((step) => {
    assert.ok(isMap(step));
    return String(step.get("run") ?? "");
  });
  assert.ok(runs.includes("npm run test:markdown"));
  assert.doesNotMatch(runs.join("\n"), /\bpython(?:3)?\b|\.venv/u);
  assert.ok(
    !steps.items.some(
      (step) =>
        isMap(step) &&
        String(step.get("uses")).startsWith("actions/setup-python@"),
    ),
  );
  const node = steps.items.find(
    (step) => isMap(step) && step.get("uses") === nodeSetupAction,
  );
  assert.ok(isMap(node));
  assert.equal(node.getIn(["with", "node-version-file"]), ".node-version");
  const releaseSteps = release.getIn(["jobs", "candidate", "steps"], true);
  assert.ok(isSeq(releaseSteps));
  const releaseNode = releaseSteps.items.find(
    (step) => isMap(step) && step.get("uses") === nodeSetupAction,
  );
  assert.ok(isMap(releaseNode));
  assert.equal(
    releaseNode.getIn(["with", "node-version-file"]),
    ".node-version",
  );
  assert.doesNotMatch(
    source + String(release),
    /install:markdown|test:markdown:qualification|tooling\/markdown|tooling\/prose|qualify:prose|docs:format/u,
  );
});

for (const [document, job] of /** @type {const} */ ([
  [workflow, "markdown"],
  [release, "candidate"],
])) {
  test(`full Markdown logs follow installation and precede consumers in ${job}`, () => {
    const steps = document.getIn(["jobs", job, "steps"], true);
    assert.ok(isSeq(steps));
    const runs = steps.items.map((step) => {
      assert.ok(isMap(step));
      return String(step.get("run") ?? "");
    });
    const install = runs.findIndex((run) =>
      run.includes("npm ci --ignore-scripts"),
    );
    const check = runs.findIndex((run) => run.includes("check:markdown"));
    assert.ok(install >= 0 && check > install);
    const checking = steps.items[check];
    const checkingRun = runs[check];
    assert.ok(isMap(checking));
    assert.ok(checkingRun);
    assert.equal(checking.get("shell"), "bash");
    assert.equal(checking.get("if"), undefined);
    assert.equal(checking.get("continue-on-error"), undefined);
    assert.equal(
      checkingRun.trim().split("\n").at(-1),
      "npm run --silent check:markdown 2>&1",
    );
    assert.doesNotMatch(runs.join("\n"), /artifacts\/prose|--mode markdown/u);
    if (job === "markdown") {
      const integration = runs.indexOf("npm run test:markdown");
      assert.ok(integration > check);
    } else {
      const product = runs.indexOf("npm run check:product");
      const pack = runs.findIndex((run) =>
        run.includes("npm run pack:release"),
      );
      assert.ok(product > check && pack > product);
      const reporting = runs.findIndex((run) =>
        run.includes("generate:ci-evidence"),
      );
      assert.ok(reporting > pack);
    }
  });

  test(`actual Bash Markdown logging restores commands and preserves native status in ${job}`, (t) => {
    const steps = document.getIn(["jobs", job, "steps"], true);
    assert.ok(isSeq(steps));
    const step = steps.items.find(
      (entry) =>
        isMap(entry) && String(entry.get("run")).includes("check:markdown"),
    );
    assert.ok(isMap(step));
    const command = step.get("run");
    assert.ok(typeof command === "string");
    for (const status of [0, 1, 2]) {
      const directory = mkdtempSync(join(tmpdir(), "bbcode Markdown logging "));
      t.after(() => rmSync(directory, { recursive: true, force: true }));
      /** @type {import("node:child_process").SpawnSyncReturns<string>} */
      const result = spawnSync(
        bash,
        [
          "--noprofile",
          "--norc",
          "-eo",
          "pipefail",
          "-c",
          `npm() { test "$*" = 'run --silent check:markdown' || return 91; printf 'native stdout\\n'; printf '::warning::literal native diagnostic\\n' >&2; return ${status}; }\n${command}`,
        ],
        { cwd: directory, encoding: "utf8", windowsHide: true },
      );
      assert.equal(result.error, undefined);
      assert.equal(result.status, status, result.stdout + result.stderr);
      const stderr =
        process.platform === "win32"
          ? result.stderr.replace(
              /^(?:bash(?:\.exe)?|sh): warning: could not find \/tmp, please create!\r?\n/u,
              "",
            )
          : result.stderr;
      assert.equal(stderr, "");
      const lines = result.stdout.trim().split("\n");
      const token = /^::stop-commands::([a-f0-9]{64})$/u.exec(
        lines[0] ?? "",
      )?.[1];
      assert.ok(token);
      assert.deepEqual(lines.slice(1, 3), [
        "native stdout",
        "::warning::literal native diagnostic",
      ]);
      assert.equal(lines.at(-1), `::${token}::`);
    }
  });
}

test("CI lanes that bypass development setup acquire pinned jq before Bash tests", () => {
  /** @type {Array<[typeof workflow | typeof release, string, string]>} */
  const lanes = [
    [workflow, "mutation", "Qualify mutation sensitivity"],
    [release, "candidate", "Run the existing converter qualification"],
  ];
  for (const [document, job, consumer] of lanes) {
    const steps = document.getIn(["jobs", job, "steps"], true);
    assert.ok(isSeq(steps));
    const jq = steps.items.findIndex(
      (step) =>
        isMap(step) && step.get("run") === "node scripts/repository-jq.js",
    );
    const install = steps.items.findIndex(
      (step) => isMap(step) && String(step.get("run")).includes("npm ci"),
    );
    const tests = steps.items.findIndex(
      (step) => isMap(step) && step.get("name") === consumer,
    );
    assert.ok(install >= 0 && jq > install && tests > jq);
    const step = steps.items[jq];
    assert.ok(isMap(step));
    assert.equal(
      step.get("if"),
      job === "mutation" ? "${{ matrix.profile == 'library' }}" : undefined,
    );
  }
});

test("actual Python consumers provision from the sole repository target", () => {
  /** @type {Array<[typeof workflow | typeof release, string]>} */
  const lanes = [
    [workflow, "converter"],
    [release, "candidate"],
  ];
  for (const [document, job] of lanes) {
    const steps = document.getIn(["jobs", job, "steps"], true);
    assert.ok(isSeq(steps));
    const provision = steps.items.find(
      (step) =>
        isMap(step) &&
        String(step.get("uses")).startsWith("actions/setup-python@"),
    );
    assert.ok(isMap(provision));
    const inputs = provision.getIn(["with"], true);
    assert.ok(isMap(inputs));
    assert.deepEqual(inputs.toJSON(), {
      "python-version-file": ".python-version",
    });
    const environment = steps.items[steps.items.indexOf(provision) + 1];
    assert.ok(isMap(environment));
    assert.equal(environment.get("shell"), "bash");
    const activation = String(environment.get("run"));
    assert.match(activation, /python -m venv "\$RUNNER_TEMP\/python"/u);
    assert.match(activation, /VIRTUAL_ENV=\$RUNNER_TEMP\/python.*GITHUB_ENV/u);
    assert.match(activation, /\$RUNNER_TEMP\/python\/Scripts.*GITHUB_PATH/u);
    assert.match(activation, /\$RUNNER_TEMP\/python\/bin.*GITHUB_PATH/u);
    // The native action reads the sole root declaration after checkout.
    const checkout = steps.items.findIndex(
      (step) =>
        isMap(step) && String(step.get("uses")).startsWith("actions/checkout@"),
    );
    assert.ok(steps.items.indexOf(provision) > checkout);
  }
});

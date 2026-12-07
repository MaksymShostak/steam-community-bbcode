// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import test from "node:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { parseDocument, isMap, isSeq } from "yaml";
import { repositoryJqEnvironment } from "../scripts/repository-jq.js";

/** @param {string} name */
function readWorkflow(name) {
  const text = readFileSync(
    new URL(`../.github/workflows/${name}.yml`, import.meta.url),
    "utf8",
  );
  const document = parseDocument(text);
  assert.deepEqual(document.errors, []);
  return { text, document };
}

function workflowBash() {
  return process.platform === "win32"
    ? resolve(
        execFileSync("git", ["--exec-path"], {
          encoding: "utf8",
          windowsHide: true,
        }).trim(),
        "../../../bin/bash.exe",
      )
    : "bash";
}

/** Read the shell executed by Actions, so tests cover the checked-in gates.
 * @param {string} workflow @param {string} job @param {string} name
 */
function workflowStep(workflow, job, name) {
  const steps = readWorkflow(workflow).document.getIn(
    ["jobs", job, "steps"],
    true,
  );
  assert.ok(isSeq(steps));
  const step = steps.items.find(
    (item) => isMap(item) && item.get("name") === name,
  );
  assert.ok(isMap(step), name);
  const command = step.get("run");
  assert.equal(typeof command, "string");
  assert.ok(typeof command === "string");
  return command;
}

const archiveName = "steam-community-bbcode-1.0.0-rc.1.tgz";
const archiveSha256 =
  "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
// Bash's working-directory spelling can differ from the native path resolver.
const alternateWorkingDirectory =
  'pwd() { printf "%s/.\\n" "$(builtin pwd -P)"; }\n';

test("the preliminary upload selects the archive from its native pack and consumer receipts", (context) => {
  const workflow = readWorkflow("steam-community-bbcode").document;
  const steps = workflow.getIn(["jobs", "consumer-archive", "steps"], true);
  assert.ok(isSeq(steps));
  const upload = steps.items.find(
    (step) => isMap(step) && step.get("id") === "archive",
  );
  assert.ok(isMap(upload));
  assert.equal(
    upload.getIn(["with", "path"]),
    "${{ steps.identity.outputs.path }}",
  );
  assert.equal(
    workflow.getIn(["jobs", "consumer-archive", "outputs", "artifact_id"]),
    "${{ steps.archive.outputs.artifact-id }}",
  );
  const command = workflowStep(
    "steam-community-bbcode",
    "consumer-archive",
    "Bind the qualified consumer archive to this job",
  );
  const environment = repositoryJqEnvironment();
  const directory = mkdtempSync(join(tmpdir(), "bbcode-producer-archive-"));
  context.after(() => rmSync(directory, { recursive: true }));
  const artifacts = join(directory, "artifacts");
  const output = join(directory, "step-output.txt");
  mkdirSync(artifacts);
  writeFileSync(
    join(artifacts, "pack-actual.json"),
    JSON.stringify({ filename: archiveName }),
  );
  writeFileSync(
    join(artifacts, "consumer-report.json"),
    JSON.stringify({ archiveSha256 }),
  );
  /** @param {string} bytes */
  function run(bytes) {
    writeFileSync(join(artifacts, archiveName), bytes);
    const result = spawnSync(
      workflowBash(),
      [
        "--noprofile",
        "--norc",
        "-eo",
        "pipefail",
        "-c",
        alternateWorkingDirectory +
          'hash -p "$REPOSITORY_JQ_EXECUTABLE" jq\n' +
          command,
      ],
      {
        cwd: directory,
        encoding: "utf8",
        windowsHide: true,
        env: { ...environment, GITHUB_OUTPUT: output },
      },
    );
    assert.equal(result.error, undefined);
    return result;
  }
  const changed = run("changed");
  assert.equal(changed.status, 1, changed.stderr);
  assert.equal(existsSync(output), false);
  const correct = run("abc");
  assert.equal(correct.status, 0, correct.stdout + correct.stderr);
  assert.equal(
    readFileSync(output, "utf8").replaceAll("\r\n", "\n"),
    "path=artifacts/" +
      archiveName +
      "\ntarball_sha256=" +
      archiveSha256 +
      "\n",
  );
  writeFileSync(join(artifacts, "another-package.tgz"), "another fixture");
  const extra = run("abc");
  assert.equal(extra.status, 1, extra.stderr);
});

test("the reusable consumer only installs the producer's exact tarball", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "bbcode-consumer-gate-"));
  context.after(() => rmSync(directory, { recursive: true }));
  const transfer = join(directory, "artifacts", "consumer-candidate");
  mkdirSync(transfer, { recursive: true });
  writeFileSync(join(transfer, archiveName), "abc");
  const command = workflowStep(
    "node-consumers",
    "consumer",
    "Check the retained package on the consumer runtime",
  );

  /** @param {string} expectedDigest */
  function probe(expectedDigest) {
    // Replace the install effect only. The checked-in shell still decides
    // whether to call it and which archive is passed.
    const recorder = 'npm() { printf \'%s\\n\' "install-boundary" "$@"; }\n';
    const result = spawnSync(
      workflowBash(),
      [
        "--noprofile",
        "--norc",
        "-eo",
        "pipefail",
        "-c",
        alternateWorkingDirectory + recorder + command,
      ],
      {
        cwd: directory,
        encoding: "utf8",
        windowsHide: true,
        env: {
          ...process.env,
          EXPECTED_TARBALL_SHA256: expectedDigest,
          CONSUMER_NODE: "fixture-node",
          NODE_TYPES_MAJOR: "22",
        },
      },
    );
    assert.equal(result.error, undefined);
    return result;
  }
  const ordinary = probe(archiveSha256);
  assert.equal(ordinary.status, 0, ordinary.stdout + ordinary.stderr);
  assert.deepEqual(ordinary.stdout.split(/\r?\n/u).slice(-13, -1), [
    "install-boundary",
    "run",
    "test:package",
    "--",
    "--archive",
    "artifacts/consumer-candidate/" + archiveName,
    "--runtime",
    "fixture-node",
    "--node-types",
    "22",
    "--output",
    "artifacts/consumer-qualification",
  ]);
  const descriptor = '{"schemaVersion":2}';
  writeFileSync(join(transfer, "candidate.json"), descriptor);
  const retained = probe(archiveSha256);
  assert.equal(retained.status, 0, retained.stderr);
  assert.equal(retained.stdout, ordinary.stdout);
  const descriptorHash = createHash("sha256").update(descriptor).digest("hex");
  for (const expected of ["", "not-a-digest", descriptorHash]) {
    const refused = probe(expected);
    assert.equal(refused.status, 1, refused.stderr);
    assert.doesNotMatch(refused.stdout, /install-boundary/u);
  }
  writeFileSync(join(transfer, "another-package.tgz"), "another fixture");
  const ambiguous = probe(archiveSha256);
  assert.equal(ambiguous.status, 1, ambiguous.stderr);
  assert.doesNotMatch(ambiguous.stdout, /install-boundary/u);
});

test("the producer identity gate refuses blank or multiple artifact IDs", () => {
  const command = workflowStep(
    "node-consumers",
    "consumer",
    "Check the producing archive identity",
  );
  for (const [id, digest, status] of [
    ["4321", archiveSha256, 0],
    ["", archiveSha256, 1],
    ["4321,4322", archiveSha256, 1],
    ["0", archiveSha256, 1],
    ["4321", "", 1],
  ]) {
    const result = spawnSync(
      workflowBash(),
      ["--noprofile", "--norc", "-eo", "pipefail", "-c", command],
      {
        encoding: "utf8",
        windowsHide: true,
        env: {
          ...process.env,
          CANDIDATE_ARTIFACT_ID: String(id),
          EXPECTED_TARBALL_SHA256: String(digest),
        },
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, status, result.stderr);
  }
});

test("the checkout-free publisher passes the pinned descriptor's exact archive to npm", (context) => {
  const environment = repositoryJqEnvironment();
  const command = workflowStep(
    "steam-community-bbcode-release",
    "publish",
    "Verify and publish the retained bytes through npm OIDC",
  );
  const directory = mkdtempSync(join(tmpdir(), "bbcode-publish-bytes-"));
  context.after(() => rmSync(directory, { recursive: true }));
  const output = join(directory, "step-output.txt");
  const descriptor = JSON.stringify({
    tarball: { filename: archiveName, sha256: archiveSha256 },
  });
  const descriptorHash = createHash("sha256").update(descriptor).digest("hex");
  writeFileSync(join(directory, "candidate.json"), descriptor);

  /** @param {string} bytes @param {string} attempt @param {string} [expectedDigest] */
  function probe(bytes, attempt, expectedDigest = archiveSha256) {
    writeFileSync(join(directory, archiveName), bytes);
    const actualSha256 = createHash("sha256").update(bytes).digest("hex");
    // Both fixture manifests agree with their files. Only the pinned
    // descriptor authorizes the bytes passed to the publication boundary.
    writeFileSync(
      join(directory, "SHA256SUMS"),
      [
        descriptorHash + "  candidate.json",
        actualSha256 + "  " + archiveName,
        "",
      ].join("\n"),
    );
    const recorder =
      'hash -p "$REPOSITORY_JQ_EXECUTABLE" jq\nnpm() { printf \'%s\\n\' "publish-boundary" "$@"; }\n';
    const result = spawnSync(
      workflowBash(),
      ["--noprofile", "--norc", "-eo", "pipefail", "-c", recorder + command],
      {
        cwd: directory,
        encoding: "utf8",
        windowsHide: true,
        env: {
          ...environment,
          CANDIDATE_SHA256: descriptorHash,
          EXPECTED_TARBALL_SHA256: expectedDigest,
          RELEASE_VERSION: "1.0.0-rc.1",
          RELEASE_TAG: "next",
          GITHUB_RUN_ATTEMPT: attempt,
          GITHUB_OUTPUT: output,
        },
      },
    );
    assert.equal(result.error, undefined);
    return result;
  }
  const changed = probe("different benign bytes", "1");
  assert.equal(changed.status, 1, changed.stderr);
  assert.doesNotMatch(changed.stdout, /publish-boundary/u);
  assert.equal(existsSync(output), false);
  const differentConsumer = probe("abc", "1", descriptorHash);
  assert.equal(differentConsumer.status, 1, differentConsumer.stderr);
  assert.doesNotMatch(differentConsumer.stdout, /publish-boundary/u);
  assert.equal(existsSync(output), false);
  const accepted = probe("abc", "2");
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.deepEqual(
    accepted.stdout.split(/\r?\n/u).slice(-11, -1),
    [
      "publish-boundary",
      "publish",
      archiveName,
      "--ignore-scripts",
      "--provenance",
      "--access",
      "public",
      "--tag",
      "next",
    ].concat("--registry=https://registry.npmjs.org/"),
  );
  assert.equal(readFileSync(output, "utf8").trim(), "attempt=2");
  writeFileSync(join(directory, "another-package.tgz"), "another fixture");
  const extra = probe("abc", "3");
  assert.equal(extra.status, 1, extra.stderr);
  assert.doesNotMatch(extra.stdout, /publish-boundary/u);
  assert.equal(readFileSync(output, "utf8").trim(), "attempt=2");
});

test("actual publication gate accepts exact identity and rejects mismatched inputs", () => {
  const { document } = readWorkflow("steam-community-bbcode-release");
  const jobs = document.get("jobs", true);
  assert.ok(isMap(jobs));
  /** @type {unknown} */
  let command;
  for (const job of jobs.items) {
    assert.ok(isMap(job.value));
    const steps = job.value.get("steps", true);
    if (!isSeq(steps)) continue;
    for (const step of steps.items) {
      assert.ok(isMap(step));
      if (step.get("name") === "Check publication eligibility")
        command = step.get("run");
    }
  }
  assert.equal(typeof command, "string");
  assert.ok(typeof command === "string");
  const environment = repositoryJqEnvironment();
  const directory = mkdtempSync(join(tmpdir(), "bbcode-release-gate-"));
  const sha = "a".repeat(40);
  const repository = "MaksymShostak/steam-community-bbcode";
  const workflowRef = `${repository}/.github/workflows/steam-community-bbcode-release.yml@refs/heads/main`;
  const candidate = {
    schemaVersion: 2,
    package: {
      name: "steam-community-bbcode",
      version: "1.0.0-rc.1",
      license: "AGPL-3.0-only",
      private: false,
    },
    source: { dirty: false, commit: sha },
    checks: { installedConsumers: "PASS", productionAudit: "PASS" },
    release: {
      repository,
      repositoryId: "1234",
      ref: "refs/heads/main",
      workflowRef,
      workflowSha: sha,
      runId: "5678",
      runAttempt: "1",
      tag: "next",
      qualification: {
        runtimeAndMutation: "success",
        security: "success",
      },
    },
  };
  const validEnvironment = {
    GITHUB_REPOSITORY: repository,
    GITHUB_REPOSITORY_ID: "1234",
    GITHUB_REF: "refs/heads/main",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_WORKFLOW_REF: workflowRef,
    GITHUB_WORKFLOW_SHA: sha,
    GITHUB_SHA: sha,
    GITHUB_RUN_ID: "5678",
    GITHUB_RUN_ATTEMPT: "1",
    CANDIDATE_ATTEMPT: "1",
    RELEASE_VERSION: "1.0.0-rc.1",
    RELEASE_TAG: "next",
    CANDIDATE_ARTIFACT_ID: "4321",
  };
  const bash = workflowBash();
  try {
    /** @param {Record<string, unknown>} value @param {Record<string, string>} overrides @param {boolean} accepted */
    function exercise(value, overrides, accepted) {
      /** @type {string} */
      const json = JSON.stringify(value);
      writeFileSync(join(directory, "candidate.json"), json);
      assert.ok(typeof command === "string");
      /** @type {import('node:child_process').SpawnSyncReturns<string>} */
      const result = spawnSync(
        bash,
        [
          "--noprofile",
          "--norc",
          "-eo",
          "pipefail",
          "-c",
          'hash -p "$REPOSITORY_JQ_EXECUTABLE" jq\n' + command,
        ],
        {
          cwd: directory,
          encoding: "utf8",
          windowsHide: true,
          env: {
            ...environment,
            ...validEnvironment,
            CANDIDATE_SHA256: createHash("sha256").update(json).digest("hex"),
            ...overrides,
          },
        },
      );
      assert.equal(result.error, undefined);
      assert.equal(
        result.status === 0,
        accepted,
        `${JSON.stringify(overrides)}\n${result.stderr}`,
      );
    }
    exercise(candidate, {}, true);
    exercise(candidate, { GITHUB_RUN_ATTEMPT: "2" }, true);
    exercise(
      candidate,
      { GITHUB_RUN_ATTEMPT: "2", CANDIDATE_ATTEMPT: "2" },
      false,
    );
    exercise(candidate, { CANDIDATE_ATTEMPT: "18446744073709551617" }, false);
    for (const [key, value] of Object.entries({
      GITHUB_REPOSITORY: "wrong/repository",
      GITHUB_REPOSITORY_ID: "9876",
      GITHUB_REF: "refs/heads/other",
      GITHUB_EVENT_NAME: "push",
      GITHUB_WORKFLOW_REF: "other.yml@refs/heads/main",
      GITHUB_WORKFLOW_SHA: "b".repeat(40),
      GITHUB_SHA: "c".repeat(40),
      GITHUB_RUN_ID: "8765",
      CANDIDATE_ATTEMPT: "2",
      RELEASE_VERSION: "1.0.0-rc.2",
      RELEASE_TAG: "latest",
      CANDIDATE_ARTIFACT_ID: "",
      CANDIDATE_SHA256: "0".repeat(64),
    })) {
      exercise(candidate, { [key]: value }, false);
    }
    exercise(
      { ...candidate, package: { ...candidate.package, private: true } },
      {},
      false,
    );
    exercise(
      {
        ...candidate,
        package: { ...candidate.package, name: "other-package" },
      },
      {},
      false,
    );
    exercise(
      { ...candidate, source: { ...candidate.source, dirty: true } },
      {},
      false,
    );
    exercise(
      { ...candidate, source: { ...candidate.source, commit: "b".repeat(40) } },
      {},
      false,
    );
    for (const key of ["runtimeAndMutation", "security"]) {
      for (const result of ["failure", "skipped", "cancelled", ""]) {
        exercise(
          {
            ...candidate,
            release: {
              ...candidate.release,
              qualification: {
                ...candidate.release.qualification,
                [key]: result,
              },
            },
          },
          {},
          false,
        );
      }
    }
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test("publisher checks closed native write history and the unused coordinate before the OIDC write", () => {
  const { document } = readWorkflow("steam-community-bbcode-release");
  const steps = document.getIn(["jobs", "publish", "steps"], true);
  assert.ok(isSeq(steps));
  const guardIndex = steps.items.findIndex(
    (s) =>
      isMap(s) &&
      s.get("name") ===
        "Establish that no earlier attempt could have published this version",
  );
  const guard = steps.items[guardIndex];
  const write = steps.items[guardIndex + 1];
  assert.ok(isMap(guard) && isMap(write));
  assert.equal(
    write.get("name"),
    "Verify and publish the retained bytes through npm OIDC",
  );
  assert.equal(guard.get("continue-on-error"), undefined);
  assert.equal(guard.get("if"), undefined);
  const body = guard.get("run");
  assert.ok(typeof body === "string");
  const repository = "MaksymShostak/steam-community-bbcode",
    sha = "a".repeat(40);
  // Supply only read-only native responses. Any different command or URL fails.
  const mock = `hash -p "$REPOSITORY_JQ_EXECUTABLE" jq
gh() {
  case "$1 $2" in
    "api repos/$GITHUB_REPOSITORY/actions/runs/5678/attempts/1") printf '%s\\n' "$PRIOR_RUN" ;;
    "api repos/$GITHUB_REPOSITORY/actions/runs/5678/attempts/1/jobs?per_page=100") printf '%s\\n' "$PRIOR_JOBS" ;;
    *) return 9 ;;
  esac
}
curl() { [[ "\${!#}" == "https://registry.npmjs.org/steam-community-bbcode/1.0.0-rc.1" ]] && printf '%s' "$COORDINATE_STATUS"; }
`;
  const environment = repositoryJqEnvironment();
  const run = {
    id: 5678,
    run_attempt: 1,
    status: "completed",
    repository: { full_name: repository },
    head_repository: { full_name: repository },
    head_sha: sha,
    head_branch: "main",
    event: "workflow_dispatch",
    path: ".github/workflows/steam-community-bbcode-release.yml",
  };
  const step = {
    name: "Verify and publish the retained bytes through npm OIDC",
    status: "completed",
    conclusion: "skipped",
  };
  const job = {
    id: 123,
    name: "Publish the qualified archive",
    run_id: 5678,
    run_attempt: 1,
    head_sha: sha,
    status: "completed",
    conclusion: "failure",
    steps: [step],
  };
  /** @param {typeof job[]} jobs @param {number} count @param {string} status @param {typeof run} prior */
  function probe(jobs, count = jobs.length, status = "404", prior = run) {
    const result = spawnSync(
      workflowBash(),
      ["--noprofile", "--norc", "-c", mock + body],
      {
        encoding: "utf8",
        windowsHide: true,
        env: {
          ...environment,
          GITHUB_REPOSITORY: repository,
          GITHUB_SHA: sha,
          GITHUB_RUN_ID: "5678",
          GITHUB_RUN_ATTEMPT: "2",
          RELEASE_VERSION: "1.0.0-rc.1",
          PRIOR_RUN: JSON.stringify(prior),
          PRIOR_JOBS: JSON.stringify({ total_count: count, jobs }),
          COORDINATE_STATUS: status,
        },
      },
    );
    assert.equal(result.error, undefined);
    return result.status === 0;
  }
  assert.ok(probe([job]));
  assert.ok(
    probe([
      {
        ...job,
        name: "Qualify the release archive",
        conclusion: "failure",
        steps: [],
      },
    ]),
  );
  assert.ok(probe([{ ...job, conclusion: "skipped", steps: [] }]));
  for (const conclusion of ["success", "failure", "cancelled", "timed_out"])
    assert.equal(probe([{ ...job, steps: [{ ...step, conclusion }] }]), false);
  assert.equal(probe([{ ...job, steps: [] }]), false);
  assert.equal(probe([{ ...job, steps: [step, step] }]), false);
  assert.equal(probe([job, { ...job, id: 124 }]), false);
  assert.equal(probe([job], 2), false);
  assert.equal(
    probe([job], 1, "404", { ...run, head_sha: "b".repeat(40) }),
    false,
  );
  for (const status of ["200", "403", "500"])
    assert.equal(probe([job], 1, status), false);
});

test("release qualification reuses all same-revision runtime, mutation and security workflows", () => {
  const { document } = readWorkflow("steam-community-bbcode-release");
  assert.equal(
    document.getIn(["jobs", "qualification", "with", "run-mutation"]),
    true,
  );
  /** @type {[string, string][]} */
  const required = [
    ["qualification", "steam-community-bbcode"],
    ["security", "codeql"],
  ];
  for (const [job, file] of required) {
    assert.equal(
      document.getIn(["jobs", job, "uses"]),
      `./.github/workflows/${file}.yml`,
    );
    assert.equal(document.getIn(["jobs", job, "if"]), undefined);
    assert.ok(readWorkflow(file).document.hasIn(["on", "workflow_call"]));
  }
  const needs = document.getIn(["jobs", "candidate", "needs"], true);
  assert.ok(isSeq(needs));
  assert.deepEqual(needs.toJSON(), ["qualification", "security"]);
});

test("the release workflow defaults to the package's npm tag and rejects a different dispatch tag", () => {
  const { document } = readWorkflow("steam-community-bbcode-release");
  /** @type {{version: string, engines: {node: string}, publishConfig: {tag: string}}} */
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  /** @type {{version: string, packages: {"": {version: string, engines: {node: string}}}}} */
  const lock = JSON.parse(
    readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"),
  );
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[""].version, manifest.version);
  assert.equal(lock.packages[""].engines.node, manifest.engines.node);
  assert.equal(
    document.getIn(["on", "workflow_dispatch", "inputs", "tag", "default"]),
    manifest.publishConfig.tag,
  );

  const result = spawnSync(
    process.execPath,
    ["scripts/build-release-candidate.js"],
    {
      cwd: new URL("../", import.meta.url),
      encoding: "utf8",
      env: {
        ...process.env,
        npm_execpath: process.env["npm_execpath"] ?? "unused-npm-cli.js",
        GITHUB_ACTIONS: "true",
        RELEASE_TAG: "different",
      },
    },
  );
  assert.equal(result.status, 1, result.error?.message ?? result.stderr);
  assert.match(result.stderr, /Release tag must match package\.json/u);
});

test("release uses root consumers and explicit immutable checkout without privileged project execution", () => {
  const { text, document } = readWorkflow("steam-community-bbcode-release");
  assert.doesNotMatch(text, /tools\/steam-community-bbcode|check:converter/u);
  assert.equal(
    document.getIn(["on", "workflow_dispatch", "inputs", "publish", "default"]),
    false,
  );
  assert.equal(document.getIn(["concurrency", "cancel-in-progress"]), false);
  const jobs = document.get("jobs", true);
  assert.ok(isMap(jobs));
  for (const pair of jobs.items) {
    assert.ok(isMap(pair.value));
    const steps = pair.value.get("steps", true);
    if (!isSeq(steps)) continue;
    for (const step of steps.items) {
      assert.ok(isMap(step));
      const action = step.get("uses");
      if (
        typeof action === "string" &&
        action.startsWith("actions/checkout@")
      ) {
        assert.equal(step.getIn(["with", "ref"]), "${{ github.sha }}");
        assert.equal(step.getIn(["with", "persist-credentials"]), false);
      }
    }
  }
  const publish = document.getIn(["jobs", "publish"], true);
  assert.ok(isMap(publish));
  assert.equal(
    document.getIn(["jobs", "candidate", "outputs", "candidate_attempt"]),
    "${{ steps.identity.outputs.attempt }}",
  );
  assert.equal(
    publish.getIn(["outputs", "publication_attempt"]),
    "${{ steps.publication.outputs.attempt }}",
  );
  assert.ok(
    text.includes(
      "PUBLICATION_ATTEMPT: ${{ needs.publish.outputs.publication_attempt }}",
    ),
  );
  assert.equal(publish.getIn(["permissions", "id-token"]), "write");
  assert.doesNotMatch(
    publish.toString(),
    /actions\/checkout|npm ci|npm run|node scripts|working-directory: tools/u,
  );
  const publishSteps = publish.get("steps", true);
  assert.ok(isSeq(publishSteps));
  const npmSetup = publishSteps.items.find(
    (step) =>
      isMap(step) && step.get("name") === "Select the qualified npm CLI",
  );
  assert.ok(isMap(npmSetup));
  assert.equal(npmSetup.get("uses"), "$/.github/actions/setup-npm");
  assert.equal(
    npmSetup.getIn(["with", "package-manager"]),
    "npm@${{ needs.candidate.outputs.npm }}",
  );
  for (const job of ["publish", "verify_registry"]) {
    const steps = document.getIn(["jobs", job, "steps"], true);
    assert.ok(isSeq(steps));
    const download = steps.items.find(
      (step) =>
        isMap(step) &&
        String(step.get("uses")).startsWith("actions/download-artifact@"),
    );
    assert.ok(isMap(download));
    assert.equal(
      download.getIn(["with", "artifact-ids"]),
      "${{ needs.candidate.outputs.artifact_id }}",
    );
    assert.equal(download.getIn(["with", "digest-mismatch"]), "error");
    assert.equal(download.getIn(["with", "run-id"]), undefined);
    assert.equal(download.getIn(["with", "repository"]), undefined);
  }
});

test("registry reporting requires the current verifier step's two identity outputs", () => {
  const { document } = readWorkflow("steam-community-bbcode-release");
  const steps = document.getIn(["jobs", "verify_registry", "steps"], true);
  assert.ok(isSeq(steps));
  const verifier = steps.items.find(
    (step) => isMap(step) && step.get("id") === "verification",
  );
  const reporter = steps.items.find(
    (step) =>
      isMap(step) &&
      step.get("name") === "Report registry verification evidence",
  );
  assert.ok(isMap(reporter) && isMap(verifier));
  assert.ok(steps.items.indexOf(verifier) < steps.items.indexOf(reporter));
  assert.equal(
    reporter.getIn(["env", "REGISTRY_INVOCATION_ID"]),
    "${{ steps.verification.outputs.invocation-id }}",
  );
  assert.equal(
    reporter.getIn(["env", "REGISTRY_TARBALL_SHA256"]),
    "${{ steps.verification.outputs.tarball-sha256 }}",
  );
  assert.match(
    String(reporter.get("run")),
    /--registry-invocation-id "\$REGISTRY_INVOCATION_ID" --registry-tarball-sha256 "\$REGISTRY_TARBALL_SHA256"/u,
  );
});

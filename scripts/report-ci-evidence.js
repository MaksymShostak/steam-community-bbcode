// SPDX-License-Identifier: AGPL-3.0-only
import { randomBytes, createHash } from "node:crypto";
import {
  appendFileSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  githubRenderEvidenceFiles,
  selectGithubRenderingScenarios,
} from "./github-rendering-scenarios.js";
import {
  assertRegistryVerificationClaim,
  assertRegistryVerificationIdentity,
  registryConsumerEvidenceDirectory,
  registryConsumerReceiptFilenames,
  registryVerificationClaimFilename,
  registryVerificationReportFilename,
} from "./registry-verification-evidence.js";

/** @param {string} value */
const escapeHtml = (value) =>
  value.replace(
    /[&<>"']/gu,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ] ?? character,
  );

class EvidenceCollectionError extends Error {
  /** @param {string[]} errors @param {{path: string, bytes: Buffer}[]} files */
  constructor(errors, files) {
    super(errors.join("\n"));
    /** @type {{path: string, bytes: Buffer}[]} */
    this.files = files;
  }
}

/** @param {string} base @param {string | undefined} directory */
function rendererInvocationPath(base, directory) {
  if (!directory)
    throw new Error("Missing exact renderer invocation directory.");
  const path = relative(base, resolve(base, directory));
  const leaf = basename(path);
  if (
    dirname(path) !== join("artifacts", "github-rendering") ||
    !leaf.startsWith("run-") ||
    leaf.length === "run-".length
  )
    throw new Error("Renderer directory outside its output contract.");
  return path;
}

/** Read only the selected invocation's diagnostic roots; never follow links or dump binaries/scratch trees.
 * @param {{root?: string, mode: string, profile?: string | undefined, rendererDirectory?: string | undefined, rendererScenario?: string | undefined, registryDirectory?: string | undefined, registryInvocationId?: string | undefined, registryTarballSha256?: string | undefined}} options
 * @returns {{path: string, bytes: Buffer}[]}
 */
export function collectEvidence({
  root = process.cwd(),
  mode,
  profile,
  rendererDirectory,
  rendererScenario,
  registryDirectory,
  registryInvocationId,
  registryTarballSha256,
}) {
  const diagnostics = /\.(?:json|log|txt|stderr|md|html|lcov)$/u;
  const base = realpathSync(root);
  /** @type {string[]} */
  let roots;
  /** @type {string | undefined} */
  let registryConsumerStage;
  switch (mode) {
    case "converter":
      roots = [
        "artifacts/runtime-coverage",
        "artifacts/supply-chain",
        "artifacts/node-declarations",
        "artifacts/consumer-report.json",
        "artifacts/consumer-package-lock.json",
        "artifacts/consumer-declaration-files.log",
        "artifacts/pack-actual.json",
      ];
      break;
    case "archive":
      roots = [
        "artifacts/consumer-report.json",
        "artifacts/consumer-package-lock.json",
        "artifacts/consumer-declaration-files.log",
        "artifacts/pack-actual.json",
      ];
      break;
    case "consumer":
      roots = [
        "artifacts/consumer-qualification",
        "consumer-qualification.log",
      ];
      break;
    case "mutation":
      if (!["library", "cli"].includes(profile ?? ""))
        throw new Error("Unknown mutation profile.");
      roots = [`artifacts/mutation-${profile}`];
      break;
    case "renderer": {
      selectGithubRenderingScenarios(rendererScenario);
      const path = rendererInvocationPath(base, rendererDirectory);
      const invocation = join(base, path);
      if (relative(invocation, realpathSync(invocation)) !== "")
        throw new Error("Redirected renderer invocation directory.");
      roots = [path];
      break;
    }
    case "release":
      roots = [
        "artifacts/release-candidate",
        "artifacts/runtime-coverage",
        "artifacts/supply-chain",
      ];
      break;
    case "registry":
      if (registryDirectory !== "registry-verification")
        throw new Error("Unexpected registry output.");
      assertRegistryVerificationClaim(
        join(base, registryDirectory),
        registryInvocationId,
        registryTarballSha256,
      );
      roots = [registryDirectory];
      registryConsumerStage = registryConsumerEvidenceDirectory(
        registryDirectory,
        registryInvocationId,
      );
      break;
    default:
      throw new Error("Unknown evidence mode.");
  }
  /** @type {{path: string, bytes: Buffer}[]} */
  const files = [];
  /** @type {string[]} */
  const errors = [];
  /** @param {string} path @param {boolean} optional */
  function collect(path, optional) {
    try {
      visit(path, optional);
    } catch (error) {
      errors.push(String(error));
    }
  }
  /** @param {string} path @param {boolean} optional */
  function visit(path, optional) {
    const full = resolve(base, path);
    /** @type {import('node:fs').Stats} */
    let stat;
    try {
      stat = lstatSync(full);
    } catch (error) {
      if (
        optional &&
        /** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT"
      )
        return;
      throw error;
    }
    if (stat.isSymbolicLink())
      throw new Error(`Redirected diagnostic input: ${path}`);
    const actual = realpathSync(full);
    const within = relative(base, actual);
    const outside =
      isAbsolute(within) || within === ".." || within.startsWith(`..${sep}`);
    if (outside) throw new Error(`Diagnostic outside checkout: ${path}`);
    if (stat.isDirectory()) {
      // A nested output directory may belong to a separate verifier. Current
      // staged receipts are admitted separately by their exact claim.
      if (mode === "registry" && path !== registryDirectory) return;
      for (const name of readdirSync(full).sort()) {
        // Installed trees, caches, generated API sites and declaration scratch are reproducible; they are not reports.
        if (
          [
            "node_modules",
            "runtime",
            "types",
            "src",
            "api-reference",
            "api-documentation-fixture",
            "cache",
            "tmp",
          ].includes(name)
        )
          continue;
        collect(join(path, name), false);
      }
    } else {
      if (!stat.isFile())
        throw new Error(`Non-regular diagnostic input: ${path}`);
      if (!diagnostics.test(full)) return;
      if (mode !== "renderer" && full.endsWith(".html")) return;
      const bytes = readFileSync(full);
      if (
        mode === "registry" &&
        within ===
          join("registry-verification", registryVerificationReportFilename)
      ) {
        /** @type {unknown} */
        const report = JSON.parse(bytes.toString("utf8"));
        assertRegistryVerificationIdentity(
          report,
          registryInvocationId,
          registryTarballSha256,
        );
      }
      files.push({ path: within, bytes });
    }
  }
  for (const path of roots) collect(path, true);
  if (registryConsumerStage && registryDirectory) {
    const stage = join(base, registryConsumerStage);
    try {
      const status = lstatSync(stage, { throwIfNoEntry: false });
      if (status) {
        if (
          !status.isDirectory() ||
          relative(stage, realpathSync(stage)) !== ""
        )
          throw new Error("Redirected registry consumer evidence directory.");
        const retained = new Set(files.map(({ path }) => path));
        for (const name of registryConsumerReceiptFilenames) {
          if (!retained.has(join(registryDirectory, name)))
            collect(join(registryConsumerStage, name), true);
        }
      }
    } catch (error) {
      errors.push(String(error));
    }
  }
  if (errors.length) throw new EvidenceCollectionError(errors, files);
  if (!files.length)
    throw new Error(
      "No current diagnostic files were produced; evidence is unavailable.",
    );
  return files;
}

/**
 * Each selected native response belongs to one exact scenario and role.
 * Check the original file bytes without loading or running the converter.
 * @param {ReturnType<typeof collectEvidence>} files
 * @param {string} root
 * @param {string | undefined} rendererDirectory
 * @param {string | undefined} rendererScenario
 */
function rendererEvidenceIssues(
  files,
  root,
  rendererDirectory,
  rendererScenario,
) {
  /** @type {string} */
  let invocation;
  /** @type {ReturnType<typeof selectGithubRenderingScenarios>} */
  let scenarios;
  try {
    invocation = rendererInvocationPath(
      realpathSync(root),
      rendererDirectory,
    ).replaceAll(sep, "/");
    scenarios = selectGithubRenderingScenarios(rendererScenario);
  } catch (error) {
    return [String(error)];
  }
  const byPath = new Map(
    files.map(({ path, bytes }) => [path.replaceAll(sep, "/"), bytes]),
  );
  /** @type {string[]} */
  const issues = [];
  for (const scenario of scenarios) {
    /** @type {import('./github-rendering-scenarios.js').GithubRenderRole[]} */
    const roles = ["primary"];
    if (scenario.expectedMarkdown !== undefined) roles.push("reference");
    for (const role of roles) {
      const names = githubRenderEvidenceFiles(role);
      const path = `${invocation}/${scenario.name}/`;
      const request = byPath.get(path + names.request);
      const response = byPath.get(path + names.response);
      const provenance = byPath.get(path + names.provenance);
      if (!request) issues.push(path + names.request);
      if (!response) issues.push(path + names.response);
      if (!provenance) {
        issues.push(path + names.provenance);
        continue;
      }
      /** @type {unknown} */
      let record;
      try {
        record = JSON.parse(provenance.toString("utf8"));
      } catch {
        issues.push(path + names.provenance + " (invalid JSON)");
        continue;
      }
      if (
        !record ||
        typeof record !== "object" ||
        !("scenario" in record) ||
        record.scenario !== scenario.name ||
        !("role" in record) ||
        record.role !== role
      ) {
        issues.push(path + names.provenance + " (scenario or role mismatch)");
        continue;
      }
      if (
        request &&
        (!("requestSha256" in record) ||
          record.requestSha256 !==
            createHash("sha256").update(request).digest("hex"))
      )
        issues.push(path + names.request + " (SHA-256 mismatch)");
      if (
        response &&
        (!("responseSha256" in record) ||
          record.responseSha256 !==
            createHash("sha256").update(response).digest("hex"))
      )
        issues.push(path + names.response + " (SHA-256 mismatch)");
    }
  }
  return issues;
}

/** Stream full diagnostic text with runner commands suspended; the summary contains only escaped inventory and identities.
 * @param {ReturnType<typeof collectEvidence>} files
 * @param {{mode: string, root?: string, rendererDirectory?: string | undefined, rendererScenario?: string | undefined, env?: NodeJS.ProcessEnv, write?: (text: string) => void, summary?: (text: string) => void}} options
 */
export function reportEvidence(
  files,
  {
    mode,
    root = process.cwd(),
    rendererDirectory,
    rendererScenario,
    env = process.env,
    write = (text) => process.stdout.write(text),
    summary = (text) => {
      if (env["GITHUB_STEP_SUMMARY"])
        appendFileSync(env["GITHUB_STEP_SUMMARY"], text);
    },
  },
) {
  const texts = files.map((file) => file.bytes.toString("utf8"));
  // A guessed token in candidate diagnostics must never re-enable command parsing.
  let token = "";
  do {
    token = `bbcode-${randomBytes(32).toString("hex")}`;
  } while (texts.some((text) => text.includes(token)));
  const identity = {
    mode,
    source: env["GITHUB_SHA"] ?? "local",
    workflowSource: env["GITHUB_WORKFLOW_SHA"] ?? "local",
    run: env["GITHUB_RUN_ID"] ?? "local",
    attempt: env["GITHUB_RUN_ATTEMPT"] ?? "local",
    lane: env["EVIDENCE_LANE"] ?? env["GITHUB_JOB"] ?? "local",
    node: process.version,
    outcome: env["EVIDENCE_OUTCOME"] ?? "unknown",
  };
  /** @type {string[]} */
  const rows = [];
  write(`::stop-commands::${token}\n`);
  try {
    write(`Evidence identity: ${JSON.stringify(identity)}\n`);
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      if (!file)
        throw new Error("Diagnostic inventory changed during reporting.");
      const hash = createHash("sha256").update(file.bytes).digest("hex");
      write(
        `\nEvidence file: ${JSON.stringify({ path: file.path, bytes: file.bytes.length, sha256: hash })}\n${texts[index]}\n`,
      );
      rows.push(
        `<li>${escapeHtml(file.path)}: ${file.bytes.length} bytes; SHA-256 ${hash}</li>`,
      );
    }
  } finally {
    write(`\n::${token}::\n`);
  }
  // Missing records matter on failure too; always preserve available output first.
  /** @type {string[]} */
  const missing = [];
  {
    const paths = files.map((file) => file.path.replaceAll(sep, "/"));
    /** @type {string[]} */
    let required = [];
    switch (mode) {
      case "archive":
        required = [
          "artifacts/consumer-report.json",
          "artifacts/consumer-package-lock.json",
          "artifacts/pack-actual.json",
        ];
        break;
      case "consumer":
        required = [
          "artifacts/consumer-qualification/consumer-report.json",
          "artifacts/consumer-qualification/consumer-package-lock.json",
          "consumer-qualification.log",
        ];
        break;
      case "converter":
        required = [
          "artifacts/runtime-coverage/coverage-final.json",
          "artifacts/runtime-coverage/coverage-summary.json",
          "artifacts/supply-chain/package.cdx.json",
          "artifacts/supply-chain/type-coverage.cdx.json",
          "artifacts/supply-chain/api-docs.cdx.json",
          "artifacts/consumer-report.json",
        ];
        if (
          !paths.some((path) =>
            /^artifacts\/node-declarations\/\d+\/result\.json$/u.test(path),
          )
        )
          missing.push("declaration qualification record");
        break;
      case "mutation":
        if (
          !paths.some((path) =>
            /^artifacts\/mutation-(?:library|cli)\/mutation\.json$/u.test(path),
          )
        )
          missing.push("native mutation record");
        break;
      case "release":
        required = [
          "artifacts/release-candidate/candidate.json",
          "artifacts/release-candidate/pack-actual.json",
          "artifacts/release-candidate/consumer-report.json",
          "artifacts/release-candidate/production-audit.json",
          "artifacts/release-candidate/production.cdx.json",
        ];
        break;
      case "registry":
        required = [
          `registry-verification/${registryVerificationClaimFilename}`,
          "registry-verification/registry-metadata.json",
          `registry-verification/${registryVerificationReportFilename}`,
          "registry-verification/signature-audit.json",
          "registry-verification/consumer-report.json",
          "registry-verification/consumer-package-lock.json",
        ];
        break;
      case "renderer":
        missing.push(
          ...rendererEvidenceIssues(
            files,
            root,
            rendererDirectory,
            rendererScenario,
          ),
        );
        break;
    }
    for (const path of required) if (!paths.includes(path)) missing.push(path);
    if (missing.length) write(`Missing evidence: ${JSON.stringify(missing)}\n`);
  }
  const header = `<h3>Qualification diagnostics</h3><pre>${escapeHtml(JSON.stringify(identity, null, 2))}</pre>${missing.length ? `<p>Missing required diagnostic records: ${escapeHtml(missing.join(", "))}</p>` : ""}\n`;
  let inventory = "<ul>";
  let included = 0;
  for (const row of rows) {
    if (Buffer.byteLength(header + inventory + row) > 64 * 1024) break;
    inventory += row;
    included++;
  }
  summary(
    `${header}${inventory}</ul><p>${files.length} complete files streamed to this step's log; ${included} listed here. Masking, provider truncation, cancellation and expiry can limit retrieval. Local hashes identify original bytes, not unchanged provider display.</p>\n`,
  );
  if (missing.length && env["EVIDENCE_OUTCOME"] === "success")
    throw new Error(
      `Missing required diagnostic record: ${missing.join(", ")}`,
    );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const { values } = parseArgs({
    options: {
      mode: { type: "string" },
      profile: { type: "string" },
      "renderer-directory": { type: "string" },
      scenario: { type: "string" },
      "registry-directory": { type: "string" },
      "registry-invocation-id": { type: "string" },
      "registry-tarball-sha256": { type: "string" },
    },
  });
  const reporting = {
    mode: values.mode ?? "",
    rendererDirectory: values["renderer-directory"],
    rendererScenario: values.scenario,
  };
  try {
    reportEvidence(
      collectEvidence({
        ...reporting,
        profile: values.profile,
        registryDirectory: values["registry-directory"],
        registryInvocationId: values["registry-invocation-id"],
        registryTarballSha256: values["registry-tarball-sha256"],
      }),
      reporting,
    );
  } catch (error) {
    reportEvidence(
      [
        ...(error instanceof EvidenceCollectionError ? error.files : []),
        { path: "reporting-failure.txt", bytes: Buffer.from(String(error)) },
      ],
      {
        ...reporting,
        mode: values.mode ?? "unavailable",
        env: { ...process.env, EVIDENCE_OUTCOME: "failure" },
      },
    );
    process.exitCode = 1;
  }
}

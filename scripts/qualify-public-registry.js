// SPDX-License-Identifier: AGPL-3.0-only
// Adapted from Hadden-Industries/owlapi scripts/qualify-public-registry.mjs
// at 2ac41c94e6630ca47ce110a484ec9af3b0b1f335.
// Changes (2026-09-09): converter consumers, configurable channel, bounded native
// fetches and an exact installed-integrity check; no sole-next/latest policy.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  constants,
  copyFileSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  assertPublicRegistryFacts,
  assertPublicRegistryMetadata,
  readCandidate,
  registry,
  resolvePublicationAttempt,
  sha256Buffer,
  verifyExpectedProvenance,
  verifyIntegrity,
} from "./release-artifacts.js";
import {
  assertRegistryVerificationClaim,
  claimRegistryVerificationDirectory,
  registryConsumerEvidenceDirectory,
  registryConsumerReceiptFilenames,
  registryVerificationReportFilename,
} from "./registry-verification-evidence.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const npmCli = process.env["npm_execpath"];
assert.ok(npmCli, "Run npm run verify:registry.");
const { values } = parseArgs({
  options: {
    candidate: { type: "string" },
    tag: { type: "string" },
    "publication-attempt": { type: "string" },
    output: { type: "string" },
  },
});
assert.ok(
  values.candidate && values.tag,
  "Registry qualification requires --candidate and --tag.",
);
const candidate = readCandidate(resolve(values.candidate));
assert.equal(
  candidate.package.private,
  false,
  "A private development candidate cannot have public registry qualification.",
);
const { name, version } = candidate.package;
assert.ok(
  candidate.release,
  "Expected a hosted candidate for provenance verification.",
);
const publicationAttempt = resolvePublicationAttempt(
  candidate.release.runAttempt,
  values["publication-attempt"],
);
const output = values.output
  ? resolve(values.output)
  : join(resolve(values.candidate), "registry-verification");
const invocation = claimRegistryVerificationDirectory(
  output,
  candidate.tarball.sha256,
);
const assertCurrentInvocation = () =>
  assertRegistryVerificationClaim(
    output,
    invocation.invocationId,
    invocation.tarballSha256,
  );
const runnerOutput = process.env["GITHUB_OUTPUT"];
if (runnerOutput)
  appendFileSync(
    runnerOutput,
    `invocation-id=${invocation.invocationId}\ntarball-sha256=${invocation.tarballSha256}\n`,
  );

/** @param {string} url */
async function request(url) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: { "Cache-Control": "no-cache" },
  });
  assert.ok(
    response.ok,
    `Fresh public registry read returned HTTP ${response.status}.`,
  );
  return response;
}

/** @type {unknown} */
const metadata = await (
  await request(`${registry}${name}/${encodeURIComponent(version)}`)
).json();
/** @type {unknown} */
const distTags = await (
  await request(`${registry}-/package/${name}/dist-tags`)
).json();
// Validate the destination and metadata before requesting any archive URL.
const distribution = assertPublicRegistryMetadata({
  expectedName: name,
  expectedVersion: version,
  tag: values.tag,
  metadata,
  distTags,
});
const archive = Buffer.from(
  await (await request(distribution.tarballUrl)).arrayBuffer(),
);
verifyIntegrity(archive, distribution.integrity);
const facts = assertPublicRegistryFacts({
  expectedName: name,
  expectedVersion: version,
  tag: values.tag,
  retainedSha256: candidate.tarball.sha256,
  registryTarballSha256: sha256Buffer(archive),
  metadata,
  distTags,
});
assert.equal(distribution.integrity, candidate.tarball.integrity);
assertCurrentInvocation();
writeFileSync(
  join(output, "registry-metadata.json"),
  JSON.stringify({ metadata, distTags }, null, 2) + "\n",
  { flag: "wx" },
);
// Isolate child writes in a directory unique to this invocation. A reporter
// can recover its partial receipts even if the verifier stops before transfer.
const consumerEvidence = registryConsumerEvidenceDirectory(
  output,
  invocation.invocationId,
);
assertCurrentInvocation();
mkdirSync(consumerEvidence);
const result = spawnSync(
  process.execPath,
  [
    npmCli,
    "run",
    "test:package",
    "--",
    "--coordinate",
    facts.coordinate,
    "--integrity",
    facts.integrity,
    "--output",
    consumerEvidence,
    "--require-existing-output",
    "--audit",
  ],
  {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  },
);
assertCurrentInvocation();
assert.equal(
  relative(consumerEvidence, realpathSync(consumerEvidence)),
  "",
  "Redirected registry consumer evidence directory.",
);
const available = readdirSync(consumerEvidence);
for (const name of registryConsumerReceiptFilenames) {
  if (!available.includes(name)) continue;
  const reportPath = join(consumerEvidence, name);
  assert.ok(
    lstatSync(reportPath).isFile(),
    `Invalid npm consumer evidence: ${name}`,
  );
  assertCurrentInvocation();
  copyFileSync(reportPath, join(output, name), constants.COPYFILE_EXCL);
}
assertCurrentInvocation();
const actual = realpathSync(consumerEvidence);
assert.equal(relative(consumerEvidence, actual), "");
assert.equal(relative(output, dirname(actual)), "");
rmSync(actual, { recursive: true });

assert.equal(
  result.status,
  0,
  result.error?.message ?? result.stdout + result.stderr,
);
console.log(result.stdout);
// Only consume bundles returned after native npm/pacote signature verification.
await verifyExpectedProvenance(
  candidate,
  JSON.parse(readFileSync(join(output, "signature-audit.json"), "utf8")),
  publicationAttempt,
);
const report = {
  result: "PASS",
  invocationId: invocation.invocationId,
  verifiedAt: new Date().toISOString(),
  registry,
  ...facts,
  installedConsumer: "PASS",
  signatureAudit: "PASS",
  expectedProvenance: "PASS",
  publicationAttempt,
};
assertCurrentInvocation();
const pendingReport = join(
  output,
  `.registry-verification-${invocation.invocationId}.tmp`,
);
writeFileSync(pendingReport, JSON.stringify(report, null, 2) + "\n", {
  flag: "wx",
});
assertCurrentInvocation();
// A completed report becomes visible as one file creation, which fails if
// a verdict already exists at its destination.
linkSync(pendingReport, join(output, registryVerificationReportFilename));
unlinkSync(pendingReport);
console.log(JSON.stringify(report, null, 2));

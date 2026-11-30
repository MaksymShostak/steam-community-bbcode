// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const registryInvocationIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const registryConsumerDirectoryPrefix = ".registry-consumer-";

export const registryConsumerReceiptFilenames = Object.freeze([
  "consumer-package-lock.json",
  "consumer-report.json",
  "production-audit.json",
  "production.cdx.json",
  "signature-audit.json",
]);

/** @param {string} directory @param {string | undefined} invocationId */
export function registryConsumerEvidenceDirectory(directory, invocationId) {
  assert.ok(
    invocationId && registryInvocationIdPattern.test(invocationId),
    "Invalid registry verification invocation ID.",
  );
  return join(directory, registryConsumerDirectoryPrefix + invocationId);
}

export const registryVerificationClaimFilename = "registry-invocation.json";
export const registryVerificationReportFilename = "registry-verification.json";

/** @param {string} directory An absolute, normalized destination. */
function assertUnredirectedDirectory(directory) {
  assert.ok(
    lstatSync(directory).isDirectory() &&
      relative(directory, realpathSync(directory)) === "",
    `Redirected or non-directory registry verification output: ${directory}`,
  );
}

/**
 * Claim one fresh verification destination before any external work. The
 * durable claim also excludes a second invocation after an interrupted run.
 * @param {string} directory Absolute, normalized output path.
 * @param {string} tarballSha256 Digest from the already verified candidate.
 */
export function claimRegistryVerificationDirectory(directory, tarballSha256) {
  // Another invocation's stage can still be empty while npm initializes it.
  const insideConsumerStage = directory
    .toLowerCase()
    .split(sep)
    .some(
      (component) =>
        component.startsWith(registryConsumerDirectoryPrefix) &&
        registryInvocationIdPattern.test(
          component.slice(registryConsumerDirectoryPrefix.length),
        ),
    );
  assert.ok(
    !insideConsumerStage,
    "Registry consumer staging directory is reserved.",
  );
  let ancestor = directory;
  for (;;) {
    try {
      assertUnredirectedDirectory(ancestor);
      break;
    } catch (error) {
      const parent = dirname(ancestor);
      if (
        /** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT" ||
        parent === ancestor
      )
        throw error;
      ancestor = parent;
    }
  }
  if (ancestor !== directory) mkdirSync(directory, { recursive: true });
  assertUnredirectedDirectory(directory);
  const occupied = `Registry verification requires a new or empty output directory: ${directory}`;
  assert.equal(readdirSync(directory).length, 0, occupied);
  const invocation = { invocationId: randomUUID(), tarballSha256 };
  try {
    writeFileSync(
      join(directory, registryVerificationClaimFilename),
      JSON.stringify(invocation, null, 2) + "\n",
      { flag: "wx" },
    );
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === "EEXIST")
      throw new Error(occupied, { cause: error });
    throw error;
  }
  assert.deepEqual(
    readdirSync(directory),
    [registryVerificationClaimFilename],
    occupied,
  );
  return invocation;
}

/**
 * A hosted reporter needs the identity emitted by the verifier step. A path
 * on its own gives no authority to read old results at that location.
 * @param {string} directory
 * @param {string | undefined} invocationId
 * @param {string | undefined} tarballSha256
 */
export function assertRegistryVerificationClaim(
  directory,
  invocationId,
  tarballSha256,
) {
  assert.ok(
    invocationId && tarballSha256,
    "Missing current registry verification invocation.",
  );
  assertUnredirectedDirectory(directory);
  const path = join(directory, registryVerificationClaimFilename);
  assert.ok(
    lstatSync(path).isFile(),
    "Registry verification invocation must be a regular file.",
  );
  /** @type {unknown} */
  const claim = JSON.parse(readFileSync(path, "utf8"));
  assertRegistryVerificationIdentity(claim, invocationId, tarballSha256);
}

/**
 * The claim and the final verdict identify the same invocation and archive.
 * @param {unknown} record
 * @param {string | undefined} invocationId
 * @param {string | undefined} tarballSha256
 */
export function assertRegistryVerificationIdentity(
  record,
  invocationId,
  tarballSha256,
) {
  assert.ok(
    invocationId &&
      tarballSha256 &&
      record &&
      typeof record === "object" &&
      "invocationId" in record &&
      record.invocationId === invocationId &&
      "tarballSha256" in record &&
      record.tarballSha256 === tarballSha256,
    "Registry verification invocation or tarball identity does not match the current verifier.",
  );
}

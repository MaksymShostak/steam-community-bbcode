// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const name = "steam-community-bbcode";
const version = "1.0.0-rc.1";
const archive = "abc";
const registry = "https://registry.npmjs.org/";
const repository = "https://github.com/MaksymShostak/steam-community-bbcode";
const stage = process.env["REGISTRY_FIXTURE_STAGE"];
const sha512 = createHash("sha512").update(archive);
const integrity = "sha512-" + sha512.copy().digest("base64");
const tarballUrl = registry + name + "/-/" + name + "-" + version + ".tgz";

// The verifier launches this file in place of npm. The fixture supplies the
// receipts of a deliberately synthetic installed-package and signature audit.
if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const output = process.argv[10];
  assert.ok(output);
  assert.equal(dirname(output), process.env["REGISTRY_FIXTURE_OUTPUT"]);
  assert.match(basename(output), /^\.registry-consumer-/u);
  assert.deepEqual(process.argv.slice(2), [
    "run", "test:package", "--", "--coordinate", name + "@" + version,
    "--integrity", integrity, "--output", output, "--require-existing-output", "--audit",
  ]);
  const statement = {
    _type: "https://in-toto.io/Statement/v1",
    predicateType: "https://slsa.dev/provenance/v1",
    subject: [{ name: "pkg:npm/" + name + "@" + version, digest: { sha512: sha512.digest("hex") } }],
    predicate: {
      buildDefinition: {
        buildType: "https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1",
        externalParameters: {
          workflow: { repository, path: ".github/workflows/steam-community-bbcode-release.yml", ref: "refs/heads/main" },
        },
        resolvedDependencies: [{ uri: "git+" + repository + "@refs/heads/main", digest: { gitCommit: "a".repeat(40) } }],
        internalParameters: { github: { repository_id: "1234", event_name: "workflow_dispatch" } },
      },
      runDetails: {
        builder: { id: "https://github.com/actions/runner/github-hosted" },
        metadata: { invocationId: repository + "/actions/runs/5678/attempts/2" },
      },
    },
  };
  const audit = { verified: [{
    name, version, registry,
    attestationBundles: [{
      predicateType: statement.predicateType,
      bundle: {
        dsseEnvelope: {
          payloadType: "application/vnd.in-toto+json",
          payload: Buffer.from(JSON.stringify(statement)).toString("base64"),
        },
      },
    }],
  }] };
  writeFileSync(join(output, "consumer-package-lock.json"), "{}\n");
  writeFileSync(join(output, "consumer-report.json"), '{"result":"PASS"}\n');
  writeFileSync(join(output, "signature-audit.json"), JSON.stringify(audit));
} else {
  // Leave the verifier's archive and provenance claim checks active. The
  // synthetic bundle has no signer. Native signature policy has its own tests.
  const verifyStub = `export function verify(_bundle, policy) {
    if (!policy.certificateIdentityURI) throw new Error("Signer policy unavailable");
    if (process.env["REGISTRY_FIXTURE_STAGE"] === "held")
      throw new Error("Fixture signature service stopped");
  }`;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "sigstore")
        return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(verifyStub) };
      if (
        stage === "interrupted" &&
        specifier === "node:child_process" &&
        context.parentURL?.endsWith("/qualify-public-registry.js")
      ) {
        // Observe the exit boundary immediately after native npm receipt writes.
        const interruption = `
          import { spawnSync as runNpm } from "node:child_process";
          export function spawnSync(...args) {
            const result = runNpm(...args);
            if (result.status !== 0) return result;
            throw new Error("Fixture verifier interrupted before receipt transfer");
          }
        `;
        return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(interruption) };
      }
      return nextResolve(specifier, context);
    },
  });
  globalThis.fetch = async (input) => {
    if (stage === "unavailable") throw new Error("Fixture transport reached");
    const url = String(input);
    if (url === registry + name + "/" + version) {
      if (stage === "held" || stage === "relocated") {
        const resume = new Promise((ready) => process.once("message", ready));
        process.send("registry-request");
        await resume;
        process.disconnect();
      }
      return Response.json({ name, version, dist: { integrity, tarball: tarballUrl } });
    }
    if (url === registry + "-/package/" + name + "/dist-tags")
      return Response.json({ next: version });
    assert.equal(url, tarballUrl, "Only the three fixture registry reads are permitted");
    return new Response(archive);
  };
}

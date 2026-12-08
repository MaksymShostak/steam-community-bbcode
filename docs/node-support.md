# Node support and qualification

## Support policy

Version 1.0.0 requires stable Node.js 22.11.0 or newer, as declared by [`engines.node`](../package.json).
Official support starts at 22.11.0 on Node.js 22, 24.11.0 on Node.js 24 and 26.0.0 on Node.js 26.
Other stable releases that meet the package minimum receive best-effort support.
Use the latest patched release on a supported LTS line for production.

## Source development

Choose a runtime that satisfies [`devEngines.runtime`](../package.json) for source development.
Its minimums reflect the requirements of the locked development tools, including Sigstore 5.
npm checks this range before `install`, `ci` and `run`.

Local setup can use the npm bundled with a supported development runtime.
Development requires stable Python at or above the minimum in `.python-version`.
That file selects the reproducible Python reference for setup and CI; setup also accepts newer stable interpreters and compatible existing environments.
Markdown Quality is a root development dependency that resolves through the repository lockfile.
Setup uses the source development runtime range for Markdown checks.
Development dependencies are excluded from the shipped converter dependency graph.
Run `npm run set-up:development` from the source checkout, then `npm run check:product` for converter-only checks or `npm run check` for the complete local aggregate.

## Qualification and reproducibility

The [`.node-version`](../.node-version) file selects the exact Node.js build for reference CI and releases.
CI installs and verifies the exact npm version declared by [`packageManager`](../package.json) before running project npm commands.

On Windows and Linux, the package checks workflow runs the public fresh-clone setup, product checks and matching Node declaration qualification at each development minimum and each pinned reference.
Dedicated Markdown jobs check the entire authored corpus on both qualified platforms, even when only a link target or code changes.
`BBCode / Qualification` requires both product and Markdown results; failure, cancellation, skip or absence cannot satisfy either gate.

The consumer workflow runs the installed package's authored JavaScript and CLI cases at each consumer minimum and each pinned reference.
It checks packed declarations against the matching isolated Node declaration environment using the publisher's compiler and development runtime.
Thus declaration compatibility does not assert that the compiler itself runs on every consumer runtime.

All consumer lanes download the producer's same-run artifact ID and verify the transport digest.
Each lane matches the tarball's SHA-256 against the digest supplied by the producing job before installing that file.
Release publication depends on these lanes passing against the exact retained release candidate.
The aggregate rejects failed, cancelled, skipped or absent consumer results.
Workflow configuration alone is not hosted qualification evidence; inspect the corresponding successful run before accepting a release.

Keep exact dependency locks and the reference build environment.
The two compatibility workflows share exact patch references for [Node 22](../.github/node-versions/22), [Node 24](../.github/node-versions/24) and [Node 26](../.node-version).
Update these pins deliberately when qualifying newer patches.

Consumer diagnostics remain at their native runner paths and are streamed into the qualification log: `consumer-report.json` with actual runtime, tooling runtime, npm, platform, architecture, declaration version and archive SHA-256, plus `consumer-package-lock.json`, declaration resolution evidence and the qualification log.
The reporting step binds them to the source commit, run/attempt, lane and retained archive; its summary lists file sizes and hashes.

Package qualification retains one shared consumer archive for seven days, including reusable Release prechecks.
Proven development-documentation-only PR/main checks skip package jobs and create no consumer archive; explicit qualification and Release always construct and exercise the package.

After expiry, start a newly qualified run when the preliminary archive is needed; do not rebuild under an old run identity.
Replay with those exact versions and bytes; a floating selector alone is not a reproducible environment identity.

For local consumer qualification with an installed alternate Node executable:

```sh
npm run test:package -- --archive /path/to/candidate.tgz --runtime /path/to/node --node-types 22 --output artifacts/consumer-node22
```

Passing tested versions substantiates those executions and supports a SemVer-based expectation for later compatible releases.
It does not guarantee future correctness or claim that every intervening release was executed.

## Authoritative references

- [Node package support guidance](https://github.com/nodejs/package-maintenance/blob/main/docs/PACKAGE-SUPPORT.md): first-LTS support is an explicitly broader project promise than the default latest-release interpretation.
- [Node 22.11.0 LTS announcement](https://nodejs.org/en/blog/release/v22.11.0) and [Node 24.11.0 LTS announcement](https://nodejs.org/en/blog/release/v24.11.0).
- [Node release schedule](https://nodejs.org/en/about/previous-releases).
- [npm engine and development engine contracts](https://docs.npmjs.com/cli/v12/configuring-npm/package-json/).
- [Semantic Versioning](https://semver.org/).

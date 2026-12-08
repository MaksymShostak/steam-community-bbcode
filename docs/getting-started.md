# Getting started

## Install

Version 1.0.0 requires Node.js 22.11.0 or newer.
Install the package in your project.

```sh
npm install steam-community-bbcode@1.0.0
```

See [Node support](node-support.md#support-policy) for the maintained ranges and best-effort support policy.

## Convert a Steam description

Run this example in an ES module.

```js
import {steamCommunityBbcodeToGfm} from 'steam-community-bbcode';

const result = steamCommunityBbcodeToGfm('[h2]Guide[/h2][b]Text[/b]');
console.log(result.value);
for (const diagnostic of result.diagnostics) {
  console.error(diagnostic.code, diagnostic.fidelity, diagnostic.message);
}
```

The default profile is `workshop-item`.
Input punctuation stays literal until the Steam parser recognizes a qualified construct.
The native serializer escapes Markdown punctuation.
Unknown syntax and unsupported constructs retain source with diagnostics.
Neither conversion direction fetches images, follows links or reads files.
The CLI reads the selected file or standard input.

Inspect the diagnostics and construct coverage before using converted output.
The [supported constructs](steam-support-matrix.md) describe forward mappings and losses.
The [reverse conversion guide](gfm-to-steam-limitations.md) describes the supported Markdown subset.
Use the [CLI fidelity policy](cli.md) to set a minimum fidelity for automation.

## Set up a source checkout

For source development, choose a stable Node.js release that satisfies `devEngines.runtime` in [the root manifest](../package.json), with a compatible npm.
Use a stable Python interpreter that meets the minimum in `.python-version`.
CI uses the reference version in [`.node-version`](../.node-version) and the manifest's exact npm `packageManager`.
You can use the npm bundled with a supported Node.js version for local setup.

From the repository root, install the development tools, run the checks, and try the CLI.

```text
npm run set-up:development
npm run check
npm run cli -- to-gfm path/to/description.bbcode
```

Setup installs the locked root, including Markdown Quality, both isolated compiler-API tooling graphs and all three Node declaration environments, and retains a Python `.venv`.
It also acquires the official jq binary selected by [the repository pin and checksums](../scripts/repository-jq.js).
The binary and its upstream notice remain under the ignored `.agent-tools/jq` directory; repeat setup verifies and reuses the installed bytes without another download.
Windows, Linux and macOS x64/ARM64 hosts are supported.
Workflow contract tests require Bash (Git for Windows on Windows) and bind `jq` directly to the verified executable through Bash's native command table.
The inherited `PATH` is preserved, so other tools keep their existing lookup locations.
An unexpected existing binary, linked tool directory, failed download or checksum mismatch stops setup with a diagnostic.
The jq-only setup entry point is `node scripts/repository-jq.js`; it does not reinstall npm or Python environments.
Dependency installation scripts are disabled, and no ONI or optional comparison tooling is installed.
No Python formatter is installed or removed; the optional comparator keeps its own unchanged requirements.

The Ubuntu release for GitHub Actions is set in `.github/runner-policy.json`.
After changing it, run `node scripts/syncUbuntuRunners.js --write` and commit the regenerated workflows with the policy.

### Run converter-only checks

The same setup supports every declared development runtime.
For converter-only checks, use:

```sh
npm run check:product
```

Markdown commands use the root-installed public package:

```sh
npm run format:markdown
npm run test:markdown
npm run check:markdown
```

`format:markdown` explicitly writes formatting repairs.
Preview without writing using `npm exec -- markdown-quality format --dry-run --root . -- README.md`.
Inspect selection using `npm run --silent inspect:markdown`.
The full Markdown check covers all authored documents selected by the repository policy.
The library executes ordinary JavaScript; checking and declaration generation are development steps.
See [JavaScript and types](javascript-and-types.md).

This package is [AGPL version 3 only](../LICENSE).
Copied helper and fixture material retains its separately recorded original notices.

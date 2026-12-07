# Getting started

Use a source checkout for development or to qualify a release candidate.
For installed use, see the [README installation instructions](../README.md#install-and-use).
Choose a stable Node release admitted by `devEngines.runtime` in [the root manifest](../package.json), with a compatible npm.
The reference development environment uses the Node version in [`.node-version`](../.node-version).
CI selects the manifest's exact npm `packageManager`; local setup does not enforce a separate npm floor.
The package admits stable Node.js 22.11.0 or newer, with a separate development runtime range.
See [Node support and qualification](node-support.md) for the maintained ranges and best-effort support policy.

## Set up a source checkout

From the repository root, use a supported Node version with its bundled npm and a stable Python interpreter that meets the minimum in `.python-version`.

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
Check mode writes nothing; selected checks and previews do not establish complete authored-scope acceptance.
The library executes ordinary JavaScript; checking and declaration generation are development steps.
See [JavaScript and types](javascript-and-types.md).

From an application with the packed package installed:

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
Neither conversion direction fetches images, follows links or reads files; the CLI reads only its selected file or stdin.

Before adopting output, inspect its diagnostics and occurrence coverage.
The [generated matrix](steam-support-matrix.md) describes executed policies, including lossy mappings.
[Reverse conversion](gfm-to-steam-limitations.md) is partial.
Use the [CLI fidelity policy](cli.md) when conversion participates in automation.

This package is [AGPL version 3 only](../LICENSE).
Copied helper and fixture material retains its separately recorded original notices.

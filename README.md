# steam-community-bbcode

Convert Steam Community BBCode to GitHub Flavored Markdown or a Markdown syntax tree in Node.js.
Conversion in the other direction covers a subset of Markdown.

## Install and use

Version 1.0.0 requires Node.js 22.11.0 or newer.

```sh
npm install steam-community-bbcode@1.0.0
```

### Convert a Steam description

Run this example in an ES module.

```js
import {steamCommunityBbcodeToGfm} from 'steam-community-bbcode';

const result = steamCommunityBbcodeToGfm('[b]Literal *text*[/b]');
console.log(result.value);
console.log(result.diagnostics);
```

The result contains the following Markdown and an empty diagnostics array.
The outer asterisks mark bold text.
The escaped asterisks around `text` display literally.

```markdown
**Literal \*text\***
```

The default source profile is `workshop-item`.
The package includes TypeScript declarations and declaration maps.
Library conversion performs no network or filesystem I/O.
Read the diagnostics alongside the output.
For example, underline becomes plain text and the diagnostic identifies the formatting loss.
Unknown and unsupported constructs retain their source text with diagnostics.

## Command line

```sh
npx --no steam-community-bbcode to-gfm --format=json --profile=workshop-item --fail-on=lossy description.bbcode
npx --no steam-community-bbcode to-steam README.md
npx --no steam-community-bbcode coverage --format=json
```

Omit the input path or use `-` for stdin.
Stdout contains converted text or the JSON result.
Stderr carries diagnostics.
Exit codes are 0 for acceptance, 1 for conversion/fidelity failure and 2 for argument, I/O or encoding failure.

Fidelity failures retain output for inspection: check the exit status before using it.
The `coverage` command reads the shipped conformance report; it does not measure runtime code coverage.

## Documentation

- [API reference](https://github.com/MaksymShostak/steam-community-bbcode/blob/fd861b7d8601703f6e6bbdb854e2681ae1b662cc/docs/api.md)
- [CLI options and fidelity policy](https://github.com/MaksymShostak/steam-community-bbcode/blob/fd861b7d8601703f6e6bbdb854e2681ae1b662cc/docs/cli.md)
- [Supported constructs and conversion limitations](https://github.com/MaksymShostak/steam-community-bbcode/blob/fd861b7d8601703f6e6bbdb854e2681ae1b662cc/docs/steam-support-matrix.md)
- [Diagnostics](https://github.com/MaksymShostak/steam-community-bbcode/blob/fd861b7d8601703f6e6bbdb854e2681ae1b662cc/docs/diagnostics.md)
- [Node.js support](https://github.com/MaksymShostak/steam-community-bbcode/blob/fd861b7d8601703f6e6bbdb854e2681ae1b662cc/docs/node-support.md#support-policy)
- [Security model and resource limits](https://github.com/MaksymShostak/steam-community-bbcode/blob/fd861b7d8601703f6e6bbdb854e2681ae1b662cc/docs/security-model.md)
- [Set up a source checkout](https://github.com/MaksymShostak/steam-community-bbcode/blob/fd861b7d8601703f6e6bbdb854e2681ae1b662cc/docs/getting-started.md#set-up-a-source-checkout)

The [source repository](https://github.com/MaksymShostak/steam-community-bbcode) includes the specifications, tests and release tooling.

## Licence and reporting

Licensed under [AGPL-3.0-only](LICENSE).
Retained [third-party notices](docs/third-party-notices.md) preserve separate terms.
See [SECURITY.md](SECURITY.md) for private vulnerability reporting and [GitHub issues](https://github.com/MaksymShostak/steam-community-bbcode/issues) for other reports.

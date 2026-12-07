# Changelog

## 1.0.0

First stable release of the JavaScript API and CLI, with TypeScript declarations.
See the [installation instructions](README.md#install-and-use) and [Node support policy](docs/node-support.md#support-policy).

- Convert Steam BBCode to GFM or a Markdown syntax tree.
  The conversion policies cover 37 observable constructs and two context-only renderer rules across six profiles.
- Preserve malformed and unknown source, standalone bracket labels, and opaque code content.
  Normalize layout whitespace at converted block and list boundaries.
- Convert a supported subset of GFM back to Steam BBCode, with diagnostics and accounting for unsupported nodes.
- Keep rejected resource URLs as literal text.
  Return empty conversion output with diagnostics when a configured resource limit is exceeded.
- Use the CLI for bounded UTF-8 conversion, fidelity exit codes, and conformance reports.

## 1.0.0-rc.1

The [first standalone prerelease](https://github.com/MaksymShostak/steam-community-bbcode/releases/tag/v1.0.0-rc.1) introduced the ESM API, CLI and TypeScript declarations.

# Contributing

This package is AGPL-3.0-only from its first implementation.
Retain dependency notices and the separately attributed MIT-licensed helper and historical fixture.
Do not add an "or later" grant.

Follow the [Code of Conduct](CODE_OF_CONDUCT.md) in converter community spaces.
It identifies the private reporting channel, initial moderator and conflict-of-interest process.
The adapted Contributor Covenant policy text retains its CC BY-SA 4.0 licence; converter code remains AGPL-3.0-only.

Add an independent semantic or type-contract fixture before changing executable behavior.
Use the native JSON Schema consumer for registry structure and the domain reference checks for identities; schema validity is not source evidence or conformance.

Use JavaScript ES modules with checked JSDoc and explicit relative `.js` imports.
See [JavaScript and types](docs/javascript-and-types.md) for the compiler roles and declaration lifecycle.
Public declaration changes are API changes.
Do not patch dependencies, add compatibility shims, suppress checks or relax failing assertions.

On a supported development runtime, run `npm run set-up:development` and then `npm run check`.
The [`.node-version`](.node-version) file selects the reference runtime.
Routine reference jobs, release construction and qualification use that exact Node selection and the npm `packageManager` in [the root manifest](package.json).
Local development can use a compatible bundled npm without a separate npm floor; the native `devEngines.runtime` declaration still enforces Node eligibility.
`npm run check:product` selects converter-only checks.
A local pass does not authorize a commit, push, npm release, GitHub protection change or Steam publication.

Use precise verb-first names for custom npm operations, with lowercase kebab-case words and colon-separated qualifiers, such as `compare:alternatives`.
Do not name a script `run` or use the `run:` prefix.
The exact name `cli` is an exception for the multipurpose command dispatcher, not a general noun-first namespace.

Keep npm lifecycle events and `pre`/`post` hooks under their exact npm-defined names; custom hooks must refer to an existing valid script.
`test/development-command-names.test.js` enforces this repository convention; npm does not define a general custom-script naming standard or an implicit CI role for `cli`.

The [action version catalog](.github/action-versions.json) owns the release tag and commit SHA for each external GitHub Actions repository.
When adopting a Dependabot action update, update its catalog entry and run `npm run generate:action-versions` to refresh the literal workflow and composite action references.
`npm run check:action-versions` checks for drift without writing, and the workflow tests enforce the same check.

Edit source JSDoc to change the API reference and run `npm run generate:api-docs`.
`npm run check:api-docs` qualifies imported generics and compares native generated Markdown with the committed reference.
Supporting source modules in that reference explain referenced types; the package exports map still defines its public surface.

Use semantic line breaks for authored package guides: one sentence per source line, with editor soft wrapping for long sentences.
Root setup installs Markdown Quality with the other development dependencies; `npm run format:markdown` explicitly writes formatting repairs.
`npm run check:markdown` performs the full authored check without writing and is included in `npm run check` and dedicated Windows/Linux CI jobs.
`npm run test:markdown` checks the root CLI commands, historical exclusions, Steam literal preservation and native failure propagation.
The gate covers authored repository Markdown; historical plans and migration evidence preserve their recorded bytes, and generated references and conformance projections remain owned by their generators.
Code blocks and tables retain their meaning; two-space hard breaks are rejected and safe formatting uses explicit backslash breaks.
The formatter uses deterministic sentence detection; review language and unusual abbreviations as normal prose.

# BBob qualification

## BBob 4.5.0

With `caseFreeTags` enabled, the parser now emits lowercase tag names in the AST.
The characterization checks that a mixed-case pair preserves nesting and that the parser's native offsets retain both original tag spellings.
[BBob 4.5.0 release notes](https://github.com/JiLiZART/BBob/releases/tag/%40bbob/parser%404.5.0)

On 30 November 2026, all 17 syntax and span cases passed on Windows with Node 26.13.1.
The strict TypeScript checker still reported TS2416 in `@bbob/plugin-helper` for `TagNode.toJSON()`, so the candidate remains rejected for adoption.

## BBob 4.4.1

Status: **rejected for adoption under the accepted strict checker contract**.

On Node 24.20.0, its 17 syntax/span characterization cases passed. This includes recoverable evidence for malformed input; BBob's recovery tree is not necessarily a valid Steam semantic tree. Missing opaque closers and mismatched pairs require rejection/preservation by the semantic boundary.

TypeScript 7.0.2 with `exactOptionalPropertyTypes: true` and `skipLibCheck: false` then reported TS2416: `@bbob/plugin-helper`'s `TagNode.toJSON()` explicitly returns `start`/`end` possibly undefined, incompatible with the optional properties of `TagNodeObject`.
The full parser cannot satisfy the required tooling gate as shipped.

## Reproduction

Reproduce in this directory with `npm ci --ignore-scripts` followed by `npm run qualify`.
Run `npm test` separately to reproduce the syntax and span cases.
The qualification is expected to exit nonzero at the checker; that is retained rejection evidence, not a converter test pass.
No declaration patch, ambient replacement, checker relaxation, old dependency selection, or shim is used.
This isolated comparison environment is outside the distributed package.
Reassess only when a new upstream release or a specifically authorized decision changes the failed contract.
The companion packages retain their MIT notices.

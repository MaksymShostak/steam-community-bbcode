# Steam Community BBCode mutation testing follow-up

**Status** — Draft for owner acceptance, 8 December 2026.
Turn the complete library and CLI mutation reports into regression tests and contract-preserving fixes.
Account for every reported mutation, and require a public-behavior justification for every new test or runtime change.
The requested work produces this plan.
Implementation, configuration changes, Git delivery and publication have their own authority.

**Method** — HISEW methodology, using the sibling `software-engineering-workflow` checkout at `80568dfad740ca368316031bb9dead0955c16009`.
The [implementation-plan skill][planning], [risk routes][routing], [engineering principles][principles], [contract tracing][architecture], [quality scenarios][scenarios], [implementation procedure][implementation], [verification obligations][verification] and [release readiness procedure][release-method] govern the handoff.
Engine binding belongs to implementation kickoff if engine-managed execution is selected.

## Purpose, scope and route

**OUT-001** — API and CLI consumers should retain promised output, diagnostics and failure behavior when conversion or input handling changes.
Maintainers should be able to trace every actionable weakness to a public contract, a focused check and the result for the final candidate.
Measure this at handoff using the reconciled native reports, dispositions and targeted before/after evidence, then observe the next authorized hosted qualification.
The package maintainer owns acceptance.
The implementation owner keeps the evidence and runs the affected checks.
An independent verifier assesses the cumulative candidate.
The existing gate alone leaves hundreds of surviving or uncovered variants, while testing every generated syntactic difference would add maintenance and CI cost without a corresponding consumer benefit.

**Scope** — Both full native profiles and their retained failure evidence, with additional tests for distinct reachable changes to accepted behavior.
Where a test exposes an existing contract violation, correct it at its owning boundary and retain the regression.
Keep the synchronous ESM checked-JavaScript API, supported Node versions, parser and serializer ownership, diagnostic and span semantics, CLI stream and exit contracts, AGPL-3.0-only package boundary, copied MIT notices, exact emitted evidence paths and each existing 90% mutation gate.
New syntax support, test tooling or dependencies, package identity and publishing changes, and workflow or environment settings are separate changes.
[API contract](../api.md) · [CLI contract](../cli.md) · [Repository instructions](../../AGENTS.md)

**Proposed route** — R2 for the complete follow-up.
Some findings can require changes at the public parser, conversion, resource or CLI boundaries.
Incorrectly classified evidence could also influence a release decision.
Before implementation, record the owner-accepted exact requirements and baseline for the actual starting revision, and record the sensitive scopes touched by the selected fixes.
Evaluate `trust-boundary`, `input-limits` and `availability` where the patch changes enforcement or failure behavior.
Use the existing security and resource/performance lenses when those controls change, and independent final verification.
Tests confined to already accepted behavior can proceed within their slice once the baseline is accepted.
If the future execution is engine-managed, resolve the worktree binding and use `verify-change-execution --list-only` to inspect native checks before admitting evidence.
Reuse scoped receipts with matching inputs and declare the actual literal paths, check IDs and slice dependencies when making the checkpoint arrangement.
[Plan gate and checkpoints][progression] · [Resource governance][resources]

## Observed baseline

- The inspected checkout was clean at `ca223bf76ac9335df2a70dc934c9c6e2db99b357`.
  It shares Git tree `789c8d93663ab18198ebdeb16fe6deea4eb7d978` with hosted candidate `aa6665b63818541a0379d4bf4807ce31bfa38553`, the subject of run `48011289348`, attempt 2.
  Compare the actual implementation base again before applying the plan.
- The two attempt-2 logs identify that source and workflow revision, Node `v26.13.0`, and their successful jobs.
  The lockfile resolves StrykerJS core and TAP runner to `10.1.1`.
  The library uses TAP with per-test coverage across 24 reported production files.
  The CLI uses the native command runner, with coverage analysis off, for `src/cli.js` and real child processes.
  [Library profile](../../stryker.config.json) · [CLI profile](../../stryker.cli.config.json) · [Lockfile](../../package-lock.json)

| Hosted evidence                             |  Score | Killed | Timeout | Survived | No coverage | Runtime error | Reported JSON SHA-256                                              |
| ------------------------------------------- | -----: | -----: | ------: | -------: | ----------: | ------------: | ------------------------------------------------------------------ |
| [Attempt 2 library][library-job]            | 90.79% |   3542 |      15 |      342 |          19 |           102 | `404cad32538e9995d7c30d800483ca5fb45aefe90be743487836ef8f7bbff5b8` |
| [Attempt 2 CLI][cli-job]                    | 98.37% |    181 |       0 |        3 |           0 |             0 | `e8a7c4b1b7766004184323ee5854f607c401aa74e3c6d3c814b34ddd3e0e4fae` |
| [Earlier library gate failure][earlier-job] | 89.66% |   3499 |      14 |      386 |          19 |           102 | `ee395894e30c87f5cc7a43afb5aefb66a42b9b157b0d54ed29a380cca138b57e` |

The report bodies were read from the hosted job logs.
The SHA-256 values above are the emitter's recorded values.
Each row reconciles with the native status counts in the corresponding body.
These are job results for their identified attempts.
The earlier result belongs to `5033ad95b48186420800a9603553780ff6d44ea0`.
The intervening patch added tests for adjacent formatting, media, table handling and primary-tag attributes.
Keep both observations and match variants before attributing individual outcomes to the patch.
In attempt 2, the MDAST converter and native syntax parser account for 205 library survivors.
The 102 runtime errors report TAP process exits in parser qualification (89) and the Steamify description regression (13).
A shared error prefix identifies a place to investigate.
The producer's underlying reason determines the disposition.
[Native statuses and scoring][statuses]

## Requirements and proof

| Requirement                                                                         | Acceptance criterion and quality scenario                                                                                                                                                                                                                                                                                                            | Owning decision                                                                                                                                            |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **REQ-001** Account for the complete mutation output.                               | **AC-001 / QA-001** Starting with both attempt-2 reports and the retained failure, reconcile every native row with the job counts and report identity. Under interruption or retry, identify a missing, mismatched or incomplete report as such and keep the last intact observation under its own identity.                                         | **DEC-001** Use native reports, one disposition per baseline variant and grouped evidence where a common reason is established.                            |
| **REQ-002** Strengthen library behavior where the reports expose an actionable gap. | **AC-002 / QA-002** A valid Workshop item link gains its documented widget identity. A partly numeric item ID remains literal in MDAST. Across the remaining library groups, handoff includes evidence for every distinct reachable behavior selected for repair, including preserved output and exact diagnostic codes and spans where contractual. | **DEC-002** Establish expectations from the package spec and public contracts. Repair behavior at its current owner and use public API tests.              |
| **REQ-003** Resolve the CLI survivors through the real executable.                  | **AC-003 / QA-003** `coverage` emits the shipped report from an unrelated working directory, with exit 0 and empty stderr. File and stdin byte handling still observes the documented valid, exact-limit and refused cases with the expected streams and statuses. Explain all three baseline survivors with distinguishing evidence.                | **DEC-003** Use real process and installed consumers. Establish whether the existing coverage command assertion already distinguishes the path variant.    |
| **REQ-004** Explain non-assertion outcomes and confirm the cumulative change.       | **AC-004 / QA-004** Separate assertion kills, timeout detections and invalid or incomplete results. The final candidate passes the affected product checks and both unchanged full mutation gates. The independent verifier can reproduce selected targeted results and trace every remaining gap to its evidence and disposition.                   | **DEC-004** Use scoped mutation runs for diagnosis, the two full native profiles for qualification and the existing hosted aggregate for its own decision. |

For `QA-001` and `QA-004`, the implementation owner records the identity, terminal job state, missing evidence and native counts.
The maintainer reviews them at the next authorized hosted run.
For `QA-002` and `QA-003`, the API and CLI checks establish the caller-visible responses.
Live Steam playback and production telemetry are outside the evidence required for these cases.

### DEC-001 — Native evidence and dispositions

Trace the report from the Stryker sandbox through `npm run generate:ci-evidence -- --mode mutation --profile <profile>` to the hosted job log.
The reporter records the source, workflow revision, attempt, runtime, outcome, path, byte count and hash.
The existing qualification aggregate consumes job outcomes.
Use the native JSON at `artifacts/mutation-library/mutation.json` and `artifacts/mutation-cli/mutation.json`.
The sibling `mutation.html` files are local review surfaces.
The hosted reporter streams the JSON and excludes HTML.
Before a later run reuses a profile's output path, keep the previous complete bytes and their identity under the authorized evidence store or existing hosted log.
Check a recovered report against its recorded digest before granting exact-byte credit.
Keep a concise disposition index in the execution record, outside the shipped package.
Read the native schema with standard JSON parsing and retain the original status, reason and test attribution when present.
A new report service, parser, dashboard or CI artifact contract would require separate evidence and scope.
[Reporter](../../scripts/report-ci-evidence.js) · [Qualification jobs](../../.github/workflows/steam-community-bbcode.yml) · [Testing evidence](../testing.md)

| Native outcome                                     | Treatment                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Killed`                                           | Reconcile every row and retain `killedBy` or corresponding test attribution when emitted. Reuse useful existing cases and account for unexpected losses of sensitivity in the final candidate.                                                                                                            |
| `Survived`                                         | Group by caller-visible behavior and select a representative case. Check whether a stronger assertion, new input or actual contract repair is needed. Record demonstrable equivalence or unreachable conditions with a reason and proof.                                                                  |
| `NoCoverage`                                       | Follow the real caller. Exercise reachable cases and compare the observable result. Where the source is an internal invariant, demonstrate the reachability limit before closing the disposition.                                                                                                         |
| `RuntimeError`, `CompileError`                     | Keep native reasons. Compare the same input on the original and the selected variant. Distinguish invalid mutated grammar or initialization, existing assertions interpreted by the runner, and runner failures. Verify a representative from each reason group and split groups where the cause differs. |
| `Timeout`                                          | Keep the cases and elapsed-time evidence separate from assertion kills. Sample affected groups, especially input/resource paths. A repeatable timeout on unmutated input or a supported workload reopens resource diagnosis.                                                                              |
| `Ignored`, `Pending`, missing or unfamiliar output | Preserve source reasons and scope. Check ignored variants against the current accepted policy, and leave incomplete or unsupported records unresolved until the relevant evidence is available.                                                                                                           |

Native IDs identify rows within a report.
Across runs, match file, source span and original text, mutator and replacement against the inspected revisions.
Remap changed locations explicitly, and leave ambiguous or removed variants visible with their resolution.
Use test attribution only where the profile supplies it.
Every baseline row needs one primary disposition or an unambiguous membership in a justified group.
For accepted deferrals, retain the affected contract, residual risk, owner and revisit trigger.
No case is closed solely because the score passed.

### DEC-002 to DEC-004 — Policy ownership and verification boundaries

| Rule and current authority                                                                                                                                                                                | Current consumers and strategy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Steam constructs, accepted syntax and native parsing. The construct specification, Chevrotain grammar and package API define their respective parts of the contract.                                      | The parser, MDAST/GFM adapters and CLI consume those results. Keep syntax recovery and resource validation at the existing parser and forward/reverse owners. A consumer-level check should cover a subsequent valid parse after a rejected input where shared parser state is involved. [Specification](../../spec/constructs.json) · [Public exports](../../src/index.js)                                                                                                                                               |
| Bare URL widget recognition and resource acceptance. The widget recognizer owns the recorded URL families, and the common resource URL guard owns destination policy.                                     | MDAST, GFM and CLI consume their outcomes. Reuse the native linkifier and URL parser and the current resource guard. Where a repair touches the handoff, carry an otherwise recognized but refused URL through the public caller and verify literal preservation and the documented warning. The test's expected result stays independent of those helpers. [Widget recognizer](../../src/mdast/steam-url-widgets.js) · [Resource policy](../../src/security/resource-url.js) · [Security contract](../security-model.md) |
| CLI input, streams and conformance output. Node owns the stream and filesystem behavior. The CLI owns validation and its public exit and output contract. The conformance generator owns `coverage.json`. | Source and installed executable tests exercise that boundary. Check the actual shipped report and the real file/stdin paths. Keep input decoding and accounting tied to the existing native stream owners. The shipped conformance file and Stryker reports carry different claims and have separate consumers. [CLI source](../../src/cli.js) · [Shipped conformance report](../../coverage.json) · [Node readable streams][streams]                                                                                     |
| Stryker owns mutant generation, states and scoring. The workflow aggregate owns hosted qualification.                                                                                                     | Reuse the two locked runner profiles and current reporter. Neither tests nor evidence extraction should reimplement native validation or scoring policy. Preserve the runner configuration, boundaries, out-of-place sandboxes and evidence paths. Keep threshold and scope changes out of a workaround for unresolved mutants. [Stryker configuration][stryker] · [Release gates](../releasing.md)                                                                                                                       |

This applies DRY-01 within each authority and preserves independent test oracles.
Share fixture setup only where it carries the same meaning.
The runtime cannot supply its own expected output for the check intended to catch a changed rule.
Use the maintained conformance cases, documented semantics and independently stated expected output or AST properties.
Preserve recorded source and historical renderer evidence.
Local tests use synthetic or existing fixtures and execute the parser, renderer lowering, filesystem and child process where those are the subjects.
Existing time budgets and runtime support remain the constraints.
Group variants and use targeted runs during development.
For a runtime repair, inspect per-input work and retained bytes at the real caller, including repeated parsing or copying across stages, and run the existing performance checks when bounds or work change.
No new performance target or persistent state is required.

## Vertical implementation slices

The paths below are likely existing edit seams and proof locations.
Confirm the current owner and literal paths before editing.
The integration owner owns cumulative verification and keeps shared seams serial.

### SLICE-001 — Reconcile reports and verify the first widget boundary

**Trace** — REQ-001 and REQ-002 → AC-001 and AC-002 → QA-001 and QA-002 → DEC-001 and DEC-002.
Starts independently of later repairs.

Preserve the two attempt-2 records and the earlier failure.
Reconcile all statuses and bucket the candidate work by observable contract.
Start with the untested boundary of the Workshop item identifier, where one reported mutation removes the start anchor of the numeric ID check.
In the existing `test/mdast-url-widgets.test.js`, retain `id=123` as positive and exercise `id=abc123` as adverse.
Assert literal text and absence of widget metadata or a UGC occurrence through `steamCommunityBbcodeToMdast`.
Preserve the existing adverse URL-policy witness where the recognized destination is declined.

**Proof** — Use `npm test` for the unmutated contract and `npm run test:mutation:library -- --mutate src/mdast/steam-url-widgets.js` or its supported line-range selector for sensitivity.
Check that the selected variant really ran and that the expected assertion distinguished it.
If the original violates the documented or accepted contract, use the same test to establish the required fix at the owning seam.
A repeat that contradicts the reported variant goes to runner diagnosis.
Deliver the first complete report-to-regression path and retain its inputs before other runs reuse the report path.

### SLICE-002 — Protect parser recovery, spans and resource decisions

**Trace** — REQ-002 and REQ-004 → AC-002 and AC-004 → QA-002 and QA-004 → DEC-002 and DEC-004.
Follows SLICE-001 report reconciliation.

Work the grammar and parser groups starting with `src/steam/parse-steam-bbcode-syntax.js`.
Use the real parser and the existing `test/parse-contract.test.js`, `test/primary-tag-attribute.test.js`, `test/resource-options.test.js` and `test/parser-qualification/steam-grammar.test.js` seams as applicable.
Select cases from survivors or uncovered branches such as adjacent valid and recovered tags, bounded/unfinished attributes, exact byte limits and retained source spans.
For a changed resource or recovery decision, include a valid boundary case, an over-limit or malformed case and a subsequent unaffected parse in the same process.

**Proof** — `npm run qualify:parser`, `npm test` and scoped library mutation runs exercise grammar behavior, the public parse boundary and mutation sensitivity.
Triage the grammar TAP exits by native reason and a representative focused rerun with the original input.
Where a generated variant cannot construct its grammar, preserve that disposition and the original passing check.
Keep any runtime repair separately reviewable from broad fixture expansion.

### SLICE-003 — Protect forward and reverse conversion outcomes

**Trace** — REQ-002 and REQ-004 → AC-002 and AC-004 → QA-002 and QA-004 → DEC-002 and DEC-004.
Follows SLICE-001.
A case depending on a parser repair follows the affected part of SLICE-002.

Work the remaining library groups by caller contract, including MDAST projection, URL and media metadata, tables, GFM phrasing/lowering, reverse partial conversion and source accounting.
Likely test seams include `test/mdast-tables.test.js`, `test/mdast-embedded-media.test.js`, `test/gfm-lowering-contract.test.js` and `test/reverse-conformance.test.js`.
The owning code includes `src/mdast/steam-bbcode-to-mdast.js`, `src/mdast/steam-table-structure.js`, `src/gfm/canonical-phrasing.js`, `src/gfm/lower-steam-mdast.js` and `src/steam/gfm-to-steam-bbcode.js`.
Read every report file, including smaller groups outside these initial priorities.
Choose distinguishing positive and adverse cases, such as a genuinely rectangular table and a rejected table shape that must preserve the complete literal source and emit `STEAM_TABLE_STRUCTURE_PRESERVED`.
If every test already exercises one shape, look for the specific change the surviving variant permits before adding another fixture.
For GFM, assert emitted Markdown or reparsed structure according to the public contract.
For unsupported reverse constructs, assert retained source and the actual accounting and diagnostics promised to callers.

**Proof** — Use `npm test`, `npm run check:conformance` and targeted Stryker runs for confirmed gaps.
Run `npm run check:spec` if the maintained construct projection is affected and `npm run qualify:performance` when runtime changes affect workload or resource enforcement.
Trace the Steamify regression's TAP exits with its actual original fixture and distinguish runner classification from user-visible failure.
Retain the original fixture bytes and reuse executed conformance expectations.

### SLICE-004 — Resolve CLI survivors and prove the installed command

**Trace** — REQ-003 and REQ-004 → AC-003 and AC-004 → QA-003 and QA-004 → DEC-003 and DEC-004.
Follows SLICE-001.
Finish shared CLI/API assertions after any dependent parser or converter repair.

The two `Buffer.isBuffer`/`Expected raw input bytes.` variants address one defensive branch.
Trace unencoded file and stdin through the real executable and the supported Node stream contracts.
Reuse the existing valid, exact-limit, over-limit and malformed UTF-8 process cases.
If no supported entry can produce a non-buffer chunk, record the invariant with evidence.
A reachable caller requires a scoped regression with stdout, stderr and exit status assertions.

The remaining variant changes the relative path used by `coverage`.
`test/cli.test.js` already parses the command's output and checks its contents, and `scripts/test-package-consumers.js` exercises the installed command.
Use the existing assertion first as the discriminating check through a focused CLI mutation run.
Confirm the invoked executable and the mutation's activation.
If the variant still passes with those inputs, compare it with a controlled run of the same selected variant in an isolated Stryker sandbox and diagnose runner or oracle behavior before adding coverage.
If a distinct public gap remains, check that `coverage` from an unrelated working directory returns the actual generated report with exit 0 and empty stderr, and that conversion-only arguments remain refused.
Use the generated artifact as the independent expected data.

**Proof** — Use `npm test`, `npm run test:mutation:cli` with a supported source-range selector for diagnosis, and `npm run test:package` for the packed consumer.
Record why each survivor is killed, unreachable through supported callers, or subject to a demonstrated runner issue with a next action.
Keep the stream interface and exit meanings intact.

### SLICE-005 — Qualify and reconcile the cumulative candidate

**Trace** — All requirements and quality scenarios → AC-001 to AC-004 → DEC-001 to DEC-004.
Follows SLICE-002, SLICE-003 and SLICE-004.

Freeze the exact candidate and check the cumulative diff.
Run the affected maintained product checks and both full profiles through `npm run test:mutation` or the two equivalent profile jobs on that revision.
Run `npm run check:product` for the full product qualification claim.
Reconcile each final report with the baseline, including changes in valid totals, runtime errors, timeouts, removed or newly surviving variants and lost kills.
Keep evidence for the promised targeted tests and all unresolved dispositions.
Compare scores only within the same profile and explain material input or environment differences.

**Proof** — Both native scores satisfy their existing 90% gates.
An independent verifier can pick a disposition from either profile and trace it to the native report, owning contract and repeatable check.
When a behavior fix changes the original site, show the contract test failing on the original and passing on the corrected candidate and retain the original variant record.
Record local verification, hosted qualification and independent review as distinct results.

## Replanning, delivery and recovery

| Observation                                                                                       | Action and decision owner                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A report is absent, truncated, stale or tied to a different source/configuration.                 | The implementation owner preserves the available output, recovers the exact report if possible, or records the missing evidence and obtains an authorized equivalent run against the frozen inputs. Independent slices with intact evidence can continue.                                         |
| A TAP reason, surviving existing assertion or timeout points to possible runner failure.          | Compare the affected sample and original output through the real consumer. Fix a reproduced defect at its owner. A proposed runner or workflow configuration change needs a concrete scope for the maintainer's approval and proof that the original gate and evidence contract remain effective. |
| A proposed case conflicts with the documented parser, CLI, resource or security contract.         | Use the current accepted contract to resolve routine gaps. If a public behavior or security boundary would change, the maintainer accepts the amended requirement and risk evidence before dependent work. Continue unrelated slices.                                                             |
| A full run falls below 90%, exceeds its existing host budget, or shows a credible new regression. | Keep that result, diagnose the affected native scope and rerun after the inputs or diagnosis change. The maintainer holds the affected handoff until the existing gate and the accepted cases are satisfied.                                                                                      |

Keep implementation slices independently reviewable and reversible where their shared dependencies allow.
Before merge or release, recover by withholding the affected candidate and applying a scoped correction or authorized revert followed by affected verification.
After merge, observe the exact hosted qualification with both mutation jobs requested.
An iteration run that intentionally skips them provides other checks only.
The maintainer owns any future release decision and verifies it through the repository's existing candidate and consumer process.
A defect found after publication requires an independently qualified forward fix and separate publication authorization.
This work introduces no data migration or backfill.
On interruption, resume from the last intact report, candidate identity and recorded group dispositions.
Preserve original failures and clean up spent scratch copies only after their retained evidence and ownership are confirmed.
Keep reports, test fixtures and workspace-specific paths out of the npm archive.
[Testing](../testing.md) · [Release and publication procedure](../releasing.md)

[planning]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/skills/hadden-industries-plan-software-change/SKILL.md
[routing]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/method/risk-routes.md
[principles]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/method/engineering-principles.md
[architecture]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/method/architecture-and-performance.md#trace-a-cross-cutting-contract
[scenarios]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/skills/hadden-industries-define-quality-scenarios/SKILL.md
[implementation]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/skills/hadden-industries-implement-software-change/SKILL.md
[verification]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/method/verification-obligations.md
[release-method]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/skills/hadden-industries-assess-release-readiness/SKILL.md
[progression]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/method/workflow-progression.md#before-implementation
[resources]: https://github.com/Hadden-Industries/software-engineering-workflow/blob/80568dfad740ca368316031bb9dead0955c16009/method/resource-governance.md
[library-job]: https://github.com/MaksymShostak/steam-community-bbcode/actions/runs/48011289348/job/147294006406
[cli-job]: https://github.com/MaksymShostak/steam-community-bbcode/actions/runs/48011289348/job/147294006476
[earlier-job]: https://github.com/MaksymShostak/steam-community-bbcode/actions/runs/47950879666/job/147092155599
[statuses]: https://stryker-mutator.io/docs/mutation-testing-elements/mutant-states-and-metrics/
[stryker]: https://stryker-mutator.io/docs/stryker-js/configuration/#mutate
[streams]: https://nodejs.org/api/stream.html#readablesetencodingencoding

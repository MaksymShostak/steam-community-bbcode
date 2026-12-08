# Mutation testing execution

The [accepted plan](2026-12-08-steam-community-bbcode-mutation-testing-follow-up.md) is at signed checkpoint `f9839afadf01200aac1f951671e9cfa7116cebe2`.
Implementation uses the plan’s R2 route with direct npm checks and native Codex reviews under the HISEW methodology.
The maintainer owns acceptance under OUT-001.

The implementation base before the plan checkpoint is `eceeab8885bd17562d724c5f8c8495fb21fe06e7`.
Its source, tests, and runner configurations match the historical attempt-2 candidate.
The dependency graph and conformance fingerprint changed in the intervening commit.
The recovered reports describe their original runs.
Focused mutation checks and final qualification use the current dependency inputs.

The Workshop ID check exercises the public MDAST conversion of a literal URL.
Its numeric recognition rule and the existing destination-policy check remain independent.
Parser resource and recovery work will use the input-limit and availability scenarios when the affected code makes those decisions.

## Historical report reconciliation

The retained native reports and their job identities, byte counts, digests and status counts are indexed in `artifacts/mutation-follow-up/native/index.json`.
The companion `historical-reconciliation.json` assigns each of the 8,224 rows to its native group.
The earlier and later library reports match all 4,020 variants by file, source span, original text, mutator and replacement, with identical production source.
Of the earlier survivors, 43 became assertion kills, one became a timeout and 342 remained survivors.

The [plan's observed baseline](2026-12-08-steam-community-bbcode-mutation-testing-follow-up.md#observed-baseline) identifies all three hosted jobs and the emitter digests.
Read each job with `gh api --allow-escape-sequences repos/MaksymShostak/steam-community-bbcode/actions/jobs/<job-id>/logs`.
Find the `Evidence file:` entry whose `path` field is `artifacts/mutation-library/mutation.json` or `artifacts/mutation-cli/mutation.json` for the selected profile.
Take the JSON body from the following log line.
Remove the GitHub timestamp prefix and line delimiter, then verify the byte length and SHA-256 from the emitter before parsing.
The [native reporter](../../scripts/report-ci-evidence.js) owns this envelope.

To reconstruct the reconciliation, compare each library report's original source at the recorded span.
Match by file, span, original text, mutator and replacement.
Treat repeated or unmatched keys as unresolved.
Tabulate each matched pair's native status transition and retain each report's own IDs, test attribution and reasons.
Use the CLI report on its separate profile.

## SLICE-001 — Workshop item ID boundary

REQ-001 and REQ-002 use the historical index and the public MDAST widget test.
The valid `id=123` fixtures still emit UGC widgets.
The `id=abc123` fixture must remain literal and produce no construct occurrence.
The existing refused-destination case still checks the separate URL policy through MDAST and GFM.

- The focused Node test passed all 18 cases.
  `npm test` passed 805 cases with one POSIX-only case skipped on Windows.
- The native line 52 check killed the start-anchor variant from historical ID 1845 in the widget recognition test.
  The preserved `slice-001-workshop-line.json` report records six kills and one equivalent fallback variant.
  For a missing `id`, either fallback string fails the same numeric predicate.
  The line check returned 85.71% and exit 1 under the existing threshold.
- A narrower column selector emitted zero variants.
  Its report is retained as a selector diagnostic.

To repeat the mutation evidence, use the Workshop test checkpoint `85cfd10760394340425e52f19745e9b47f1450f4` and its declared toolchain.
Run `npm run set-up:development` successfully first.
This provisions the locked dependencies and pinned jq required by the Stryker dry run.

If `artifacts/mutation-library/mutation.json` exists, archive it with its run identity and verify the archived digest.
Require the native output path to be absent immediately before launch, and run a single library mutation process against that path.
Credit the replay only when this invocation creates a new report at the native path.
A threshold failure can leave a complete report.
A failed dry run can exit with the same status before writing one.

Run the native profile with this selection:

```powershell
if (Test-Path -LiteralPath 'artifacts/mutation-library/mutation.json') {
  throw 'Archive the previous library report before replaying.'
}
npm run test:mutation:library -- --mutate 'src/mdast/steam-url-widgets.js:52-52' --reporters clear-text,json
if (-not (Test-Path -LiteralPath 'artifacts/mutation-library/mutation.json')) {
  throw 'This replay emitted no library report.'
}
```

In `artifacts/mutation-library/mutation.json`, locate the `Regex` variant at line 52 whose replacement is `/\d+$/u`.
The original run recorded `Killed`, with the widget recognition case named in `statusReason`.
Resolve the `killedBy` ID through `testFiles` for file-level attribution.
The retained local line report has SHA-256 `d37976f8fb4cb447a9f4a821c1cd6b3469004f2619efe6d4e57fb89085941b98`.
Fresh reports record their own timings and digests.

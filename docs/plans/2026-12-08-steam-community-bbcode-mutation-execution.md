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
Of the earlier survivors, 43 became native kills, one became a timeout and 342 remained survivors.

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

Run the following as a Windows PowerShell script.
It resolves the report against the repository root and returns Stryker's exit status once a new report exists.

```powershell
$root = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) {
  throw 'Run this replay in the repository checkout.'
}
$report = Join-Path $root 'artifacts/mutation-library/mutation.json'
if (Test-Path -LiteralPath $report) {
  throw 'Archive the previous library report before replaying.'
}
& npm.cmd --prefix $root run test:mutation:library '--' --mutate 'src/mdast/steam-url-widgets.js:52-52' --reporters 'clear-text,json'
$mutationExitCode = $LASTEXITCODE
if (-not (Test-Path -LiteralPath $report)) {
  throw 'This replay emitted no library report.'
}
exit $mutationExitCode
```

In `artifacts/mutation-library/mutation.json`, locate the `Regex` variant at line 52 whose replacement is `/\d+$/u`.
The original run recorded `Killed`, with the widget recognition case named in `statusReason`.
Resolve the `killedBy` ID through `testFiles` for file-level attribution.
The retained local line report has SHA-256 `d37976f8fb4cb447a9f4a821c1cd6b3469004f2619efe6d4e57fb89085941b98`.
Fresh reports record their own timings and digests.

## SLICE-002 — Parser recovery and limits

The public parser tests cover recovery after a horizontal rule, pairing unknown tags in a single input, empty opaque bodies, and an unfinished header without a native position.
The limits cases distinguish an unmatched closer at the node boundary, nested opaque and boundary tags at the depth limit, and complete headers at the UTF-8 byte limit.
Later valid parses run in the same process.
The native grammar test also verifies that over-limit input yields no tokens.

On Windows with Node 26.14.0 and npm 12.2.2, the focused public parser tests passed all 17 cases, `npm run qualify:parser` passed all 25 cases and `npm test` passed 812 cases with one POSIX-only skip.
The fresh native `slice-002-parser-focus.json` report has SHA-256 `8fe9a38f56a739e29001c16e1938baf6ea0edcc30797ff59b9d4f76641f12468`.
All 59 scoped rows match their historical variants, including 27 historical survivors now recorded as `Killed`.
The scoped result was 91.07%, with 51 kills, five survivors and three runtime errors.

Historical IDs 3423, 3434 and 3435 failed during native lexer initialization or Chevrotain grammar recording or validation after the unmutated dry run passed.
They are rows 0, 1 and 2 in the scoped report.
Their native error reasons remain separate from assertion kills.
Historical IDs 3865, 3866, 3870, 3873 and 3874 appear as scoped rows 41, 42, 46, 49 and 50 and remain grouped as coordinate invariants at the current parser boundary.
Native positions either come from the lexer within the input or use the empty-header sentinel.
Public parsing creates and projects those positions internally.
The [tracked disposition index](2026-12-08-steam-community-bbcode-mutation-dispositions.json) retains the broader parser groups with their historical IDs and reasoning.

Replay on `56646b6803070a785bd515e71c6d3ef03c233df4`, which contains the parser assertions.
Apply the SLICE-001 bootstrap and report-freshness checks on that revision and substitute the parser selector.
Select these historical IDs in `src/steam/parse-steam-bbcode-syntax.js` from the attempt-2 library report:

```text
3423 3434 3441 3509 3510 3514 3527 3540 3546 3548 3549 3569 3578 3673
3684 3686 3691 3737 3833 3858 3859 3860 3861 3862 3863 3867 3961 3966 3995
```

Convert each native range to `file:startLine:startColumn-endLine:endColumn`, subtracting one from each report column and retaining the line numbers.
Deduplicate the selectors, join them with commas and pass the result as one `--mutate` argument.

## SLICE-003 — Forward and reverse conversion

The tests distinguish a valid table from a cell masquerading as a row, a recovered cell with a mismatched closer, and unknown inline names that resemble headings.
Media fixtures cover an unquoted URL query, complete numeric preview IDs and the exact field count.
Widget cases cover the recognized host and path boundary and preserve the original UTF-16 offsets of text and links across CRLF.
The forward checks separate adjacent quote occurrences, report spoiler presentation changes and count literal addresses in the renderer warning.
The reverse case preserves an unsupported list as a single literal and accounts for its source descendants and spans.

The 144 focused tests and `npm run check:conformance` passed.
`npm test` passed 820 cases with one POSIX-only skip.
The fresh native `slice-003-conversion-focus.json` report has SHA-256 `ed1358a9d750f1ccc869b8a58878b74ff54caa4dec1d40cb343490fa0c21bcf2`.
All 89 rows match their historical variants.
The scoped run recorded 90.91%, with 79 kills, one timeout, eight survivors and one runtime error.
The [tracked index](2026-12-08-steam-community-bbcode-mutation-dispositions.json) records the 32 historical survivors newly reported as `Killed`.

Steamify's original fixture passed.
Historical ID 638 reproduced the serializer's unknown-node error before its assertions, while ID 864 was killed by the fixture's italic-count assertion.
Historical ID 3088 reached Stryker's reported hit limit.
It remains separate from assertion kills and elapsed-time failures.
The remaining scoped rows retain their current-caller groups for final reconciliation.

Replay the original conversion scope on `86c9ebc66a6a528a6fd6d2cb35d23f7e1309a2aa` with the same setup, freshness and range conversion as the parser slice.
Select these historical library IDs:

```text
314 393 397 399 400 401 402 403 481 557 638 864 1504 1505 1527
1643 1644 1648 1722 1723 1763 1764 1765 1834 1856 1861 1873 1885
1915 1917 1923 1924 1925 1934 1938 1947 1948 3088 3651
```

### Conversion review follow-up

At the public MDAST boundary, the nested strong fixture exposes empty text nodes that top-level paragraph handling filters out.
The renderer-count fixture places one explicit link beside the two literal addresses.
The diagnostic still counts two.
The focused follow-up matched all 16 historical rows and scored 93.75% with 15 kills and one survivor.
Historical widget IDs 1915, 1917, 1934, 1938 and 1941 changed to `Killed`.
ID 1940 remains grouped with the nonempty native text invariant.
The fresh `slice-003-review-focus.json` report has SHA-256 `4a9b36fdf28c47126a40e22cd0297559bdd280bf1620a98125a48653c5c17e0a`.
Replay on `80400ef9e977d89a54d8f51fc328ac33226245b8` with the same range conversion for historical IDs 557, 1915, 1917, 1934, 1938, 1940 and 1941.

## SLICE-004 — CLI bytes and the installed command

The source CLI now runs `coverage --format=json` in an empty temporary working directory and compares stdout with the complete packaged report source.
The test checks exit 0 and empty stderr.
The installed package also passed the existing independent JavaScript and type consumer smoke test.

The attempt-2 native CLI report identifies three survivors.
IDs 14 and 16 affect the non-buffer guard on unencoded file and stdin streams.
The executable creates those streams directly.
At the CLI checkpoint, the named-file case exercised a valid file.
The exact-limit, over-limit and malformed UTF-8 cases used stdin.
The review follow-up covers the same boundaries through a named file.
[Node readable streams](https://nodejs.org/docs/latest-v22.x/api/stream.html#readablesetencodingencoding)

The report-path variant is ID 74 and was killed in the native baseline.
The third survivor, ID 75, changes the report read encoding from UTF-8 to the empty string.
The native probe returned a Buffer for the empty encoding and confirmed byte equality with the same report read and written as UTF-8.
The shipped report is generated as valid UTF-8, so both calls write the same bytes.
[Node file system API](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesreadfilepath-options)

Both focused CLI runs matched all six selected historical variants.
The path control remained killed and the three historical survivors kept their native statuses.
The scoped result of 50% returned exit 1 under the unchanged threshold.
The prior-assertion report `slice-004-cli-baseline-focus.json` has SHA-256 `5cb9a25ffa2d2978b5e972709635442b36b52efd1c282f7586b91e1655b75921`.
The strengthened-assertion report `slice-004-cli-focus.json` has SHA-256 `769d728682753d8be30b7ac06ced09e8d26cef95b02e012cfffe121dcb132868`.

The focused CLI test passed all 28 cases.
After the nested-widget follow-up, `npm test` passed 821 cases with one POSIX-only skip.
The installed consumer smoke test passed.
Replay the original CLI assertions from `86c9ebc66a6a528a6fd6d2cb35d23f7e1309a2aa` and the strengthened CLI assertion from `80400ef9e977d89a54d8f51fc328ac33226245b8`.
Apply the same bootstrap, freshness and exit-status checks to `artifacts/mutation-cli/mutation.json` and use `test:mutation:cli`.
Use the historical CLI report's ranges for IDs 14, 16, 74 and 75, converting columns as in the parser slice.
The selected scoped rows are 2, 3, 4 and 5, respectively.

## SLICE-005 — Local checks and hosted qualification

The CLI review follow-up captures source and installed stdout as raw bytes and compares each with its own conformance file.
Both checks require empty stderr and successful exit.
The new named-file fixture covers the exact and exceeded UTF-8 byte limit and malformed input through the real command.
All 29 focused CLI cases passed.

The first product check on the byte-level correction ran on Windows with Node 26.14.0 and npm 12.2.2.
Its inputs were `80400ef9e977d89a54d8f51fc328ac33226245b8` with the following reviewed test and harness changes:

| Path                                | Tested Git blob                            |
| ----------------------------------- | ------------------------------------------ |
| `test/cli.test.js`                  | `a7c566d1e484c2b4b55fa234cd6bca089d6f4925` |
| `scripts/test-package-consumers.js` | `fea4cdab1c5c74fa764281ee8d096686194ea49b` |

`npm run check:product` passed with 847 coverage tests and one POSIX-only skip.
The performance checks and installed JavaScript and type consumer smoke test passed.
The product log is `artifacts/mutation-follow-up/qualification-80400ef-byte-review-product.log` with SHA-256 `9b3f9f426270ffdc342f1412e6f32828b02800555c6ef8301c287c53d1840995`.

The six-variant CLI replay again recorded three native kills and three survivors.
Historical CLI path variant 74 failed the raw stdout assertion.
The three historical survivors retained their byte-stream and encoding dispositions.
The fresh `slice-005-cli-byte-focus.json` report has SHA-256 `267ff01a70c06d44507479169ff1e175d8c71d5934eea7865a21e5e7cb40e56d`.
Replay with the SLICE-004 selectors and the source test blob above.

### Final review follow-up

A paired `hrish` tag retains its nested formatting.
An enabled table layout option produces the omission diagnostic even when the other option is disabled.
The focused follow-up killed historical library IDs 3324 and 449 in the new assertions.
The tracked index retains the remaining group-specific evidence, owning boundary, residual risk and revisit trigger for 145 open `needs-evidence` IDs.
Across the focused runs, 70 distinct historical library IDs changed to `Killed`.
The original reports, status transitions and group membership remain traceable through the [disposition index](2026-12-08-steam-community-bbcode-mutation-dispositions.json).

The focused library replay matched 188 historical variants and reproduced one representative from each of the 15 native runtime reason families.
The unmutated dry run passed.
The lexer and grammar initialization errors appeared at the first importing fixture in the replay.
The forward Steamify cases used their original fixture and reproduced its instrumentation hit-limit reasons for IDs 156, 172 and 622.
The index distinguishes the missing progress steps from those hit-count observations and from the reverse reporting of a native timeout.
The fresh report `final-review-reason-focus.json` has SHA-256 `609591da39a4390d22a9d469f94387bd3ce6ced63104bdb1a5773a5a98a47661`.
The scoped result of 87.30% returned exit 1 under the unchanged threshold, with 110 kills, sixteen survivors and 62 runtime errors.
Replay with the historical library IDs in `runtimeReasonReplay` plus 449 and 3324, using the existing freshness checks and range conversion.

The selected-runtime and registered npm executable checks both compare stdout with the installed report as raw bytes and require empty stderr.
The named-file test passed with a relative temporary root.
The last `npm run check:product` passed with 849 coverage tests, one POSIX-only skip, the three performance checks, and the installed JavaScript and type consumer smoke test.
It used Windows, Node 26.14.0 and npm 12.2.2.
The inputs were `4c4226d791c38fa12b3a0e031dad1d5889eaf6b6` with these tested blobs:

| Path                                | Tested Git blob                            |
| ----------------------------------- | ------------------------------------------ |
| `scripts/test-package-consumers.js` | `276dc65a88abc1107ac0d2ea5df94df512cf5889` |
| `test/cli.test.js`                  | `66a7253dd25da1157934b373b22cbcec16cc982a` |
| `test/mdast-table-layout.test.js`   | `5d6e993185e0bc4a37080b98061c64a2eeeb8464` |
| `test/parse-contract.test.js`       | `df5caaccde8b324e7d9b5150578c6953b142710a` |

Replay the 188 selected variants from the signed checkpoint `eab0399f607bfe47a4167702c13562677907356d`, which contains the tested blobs above.

The last product log is `artifacts/mutation-follow-up/qualification-4c4226d-registered-cli-product.log` with SHA-256 `8f94ce6f8c9cf68157a5b766ceeea97a2c76b784eb43cc5d20627312aa622d6e`.

### Consumer-local executable and evidence follow-up

The installed report check invokes the consumer's generated `.bin` executable by path in addition to the selected-runtime probe.
On Windows it runs the consumer-local `.cmd` entry.
Both probes compare raw stdout with the installed report and require empty stderr.
The product check passed on Windows with Node 26.14.0 and npm 12.2.2, including 849 coverage tests, one POSIX-only skip, the three performance checks, and the installed JavaScript and type consumer smoke test.
The product log is `artifacts/mutation-follow-up/qualification-eab0399-local-bin-product.log` with SHA-256 `74ad22ac196707690c5a81f8fc9d1dfdfde48ec9b4b83cd31bd60511080216fc`.
The tested inputs were `eab0399f607bfe47a4167702c13562677907356d` with these updated blobs:

| Path                                | Tested Git blob                            |
| ----------------------------------- | ------------------------------------------ |
| `scripts/test-package-consumers.js` | `43440b9f66034a56aee794a49b740373808d0823` |
| `test/mdast-table-layout.test.js`   | `57294e0e99b09f8417dc0e6b8c745ecc433c8405` |
| `test/parse-contract.test.js`       | `ef68c8f31748a72fbd750b5f03306ab99dd59509` |

Confirm the replay commit has that parent and those three blobs before using the shared freshness checks and range conversion.
The five-variant replay selected the historical scopes for IDs 3324, 455 and 1896 and killed every emitted variant.
It checks the paired nested bold tag, the table-layout warning's explanation, and the leading widget text position.
The fresh report `final-local-bin-review-focus.json` has SHA-256 `652bc1f9520287b17c6eda216b37b0d7a7e8c5ff437ac2e17f8dd56ca8636b33`.
The tracked index now records 72 distinct focused historical kills and 136 open `needs-evidence` IDs with their assigned follow-up.

### Configured Windows shell follow-up

Checkpoint `0afb2575b7ac99b0cd38bf0d69f008e4d46116dd` used `ComSpec` or the command shell under `SystemRoot`.
The installed consumer check passed with System32 omitted from its process PATH and the configured shell present.
The parser test also verifies the exact raw source of the nested paired bold tag.
All 18 focused parser cases passed.
The restricted-path log is `artifacts/mutation-follow-up/qualification-168db4d-restricted-path.log` with SHA-256 `c9ed7206ccf41567292123629d50632c9e90b9e4b902372cf13ff95a2fb5a63e`.
These checks used `168db4d8f79aa4f9632973c664a823e0a565f941` with the following blobs:

| Path                                | Tested Git blob                            |
| ----------------------------------- | ------------------------------------------ |
| `scripts/test-package-consumers.js` | `08caca0ae31eb03adfba9bc7ea830c24332467f9` |
| `test/parse-contract.test.js`       | `39b4c0b0b474d4472607eceaaed22d97e83e2094` |

### Command processor follow-up

The current harness locates the Windows command processor through `SystemRoot` or `windir`, with a command-name fallback.
The installed consumer check passed with PowerShell set as `ComSpec` and System32 omitted from the process PATH.
The probe set npm's own script shell separately to start the npm lifecycle.
The consumer harness selected the local batch launcher independently.
The log `artifacts/mutation-follow-up/qualification-alternate-comspec-0afb257.log` has SHA-256 `823cdbf62ea1e0cc6eb5c4a97bbf53d9b1164392b76baa498de374d1e872c61f`.
The probe used `0afb2575b7ac99b0cd38bf0d69f008e4d46116dd` with `scripts/test-package-consumers.js` at Git blob `cb2cd9b1d1597999b9527788fe50a564ed784ea4`.

The maintainer deferred both full mutation profiles to GitHub Actions.
The local library process started on `80400ef9e977d89a54d8f51fc328ac33226245b8` and was cancelled in progress before a full report was written.
Its workers exited and the CLI profile had yet to start.
The partial local log is `artifacts/mutation-follow-up/qualification-80400ef-mutation.log` with SHA-256 `b97049e996ca27fc7dde477c517b884f4aa93919b48469291c8b4df587b3cd05`.
The next authorized hosted qualification should select `run-mutation: true` so both full 90% gates run and emit their native reports.
The implementation owner compares those reports with the historical baseline after both are available, including changed totals, lost kills, timeouts, error reasons and remaining dispositions.

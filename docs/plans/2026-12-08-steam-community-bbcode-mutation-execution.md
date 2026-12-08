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

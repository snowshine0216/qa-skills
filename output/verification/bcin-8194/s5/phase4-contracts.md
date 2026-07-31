# Stage 5 Phase 4 contract verification

Generated from committed regression fixtures and read-only benchmark artifacts on 2026-07-31.
The immutable BCIN-8194 evidence run was read but not modified.

## Fragment grammar and selective retry

The local Phase 4a fragment contract accepts the exact hierarchy:

- 0 spaces: subcategory
- 4 spaces: `* <P#>` scenario
- 8 spaces: `Applies to:` / `Iterates:` metadata
- 12 spaces: atomic action
- 16 spaces: observable outcome

Separate regressions reject legacy `Action:` / `Expected:` labels, a scenario shifted to the
wrong depth, and a flush-left Common Setup step. Validation runs on every completed shard before
assembly. When one shard is invalid, `rejectedOutputFiles` contains only that shard; the poison
repair archives only those paths, and the next manifest contains only missing outputs. Clean cached
siblings remain byte-identical and are not overwritten.

## Structured shard usage

Every completed shard has a sibling `<fragment>.usage.json` with this schema:

```json
{
  "schema_version": 1,
  "source": "exact | estimated",
  "input_tokens": 100,
  "output_tokens": 200,
  "cache_read_tokens": 25,
  "cache_creation_tokens": 5
}
```

A valid exact sidecar is preserved. Missing or malformed sidecars are replaced with a valid
estimate derived from the prompt/output artifacts. Usage remains outside the fragment Markdown,
so the assembled plan contains no `## Usage` section. Declared I/O and the cost bridge expose one
row per shard and mark the assembled Phase 4a parent `tokens_source: n/a`, preventing double count.

## Design vocabulary and XF retrieval

The structured-contract noise fixture contains prose, a fenced TypeScript block, a filename,
`verbatim_text`, two CT rows, and one non-CT row. The extracted vocabulary is exactly:

```text
isSnapshotType
DeliveryMode.SNAPSHOT
```

Feature terms are ranked by source priority and observed frequency before the 400-token cap, then
serialized alphabetically for the existing deterministic artifact contract. The >400-token
fixture retains `snapshot` and `subscription`, which the previous lexical cap dropped. Every
successful non-empty XF result is normalized and persisted with `reservoir_status: "ok"`.

## Compression eligibility and benchmark

The pre-dispatch filter keeps only pairs with the same subcategory, exact `Applies to:` surface,
the same `Iterates:` dimension, and identical action/outcome shape after substituting each pair's
iterated values. Unit fixtures retain an eligible same-surface pair and reject both a cross-surface
pair and a divergent-expected-result pair.

| Read-only input | Scenarios | Similar pairs | Similar groups | Licence-eligible pairs | Dispatch groups after filter |
|---|---:|---:|---:|---:|---:|
| BCIN-8194 `20260731T052706Z-a69402a8` Phase 4a draft | 122 | 20 | 15 | 0 | 0 |
| Committed BCIN-8337 plan snapshot | 76 | 2 | 2 | 0 | 0 |

The old BCIN-8194 run dispatched 15 agents: 13 returned `keep-separate`, and two removed three
candidates under model judgment. The strict filter therefore saves all 15 dispatches for that
artifact. The BCIN-8337 legacy snapshot has no `Iterates:` declarations, so its two similar-title
groups correctly remain ineligible. The implementation does not widen the merge licence merely to
increase compression.

## Methodology corrections

- Scenario counts now use `grep -cE '^[[:space:]]*\* <P[0-9]'`; `^### ` is reported separately
  as fixture/Common Setup heading count.
- The BCIN-8337 reference is corrected to 77 scenarios / 48 `Iterates:` / 77 `Applies to:` versus
  56 / 0 / 54 in its sibling round; their separate `###` counts are 28 versus 9.
- `--allow-provisional-ux` is documented accurately: a provisional Phase 1 must not capture, read,
  or reuse frames. Such an Arm A is not live visual evidence and must be rerun after authentication
  or completed through the documented `--refine` flow.

## Automated verification

- Stage 5 A1: 33 files, 240 tests passed.
- Expanded affected slice after ratchet repairs: 44 files, 486 tests passed.
- QPO ratchet: `OK — no ratchet regressions, all violations assigned.`
- Full repository gate: 1,354 Vitest files passed and 1 skipped; 16,540 tests passed and 12 skipped;
  12 isolation suites passed; 133 Bats tests passed with 2 declared skips; 13 cleanup checks passed.
- `git diff --check`: clean at stage-close review.

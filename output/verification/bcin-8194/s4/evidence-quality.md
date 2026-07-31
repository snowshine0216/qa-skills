# Stage 4 evidence quality verification

Generated from committed regression fixtures on 2026-07-31. No live evidence was mutated.

## Wiki relevance

Query: `BCIN-8194 add the snapshot subscription with email delivery to the history panel`

Selected, in score order:

1. `capability-matrix-microstrategy-web-history-list-subscriptions` — the substantive parity article.
2. `snapshot-subscription-email-delivery-facade-BCIN-8194` — retained, but score-adjusted with `same_feature_prior_output`.

Rejected with `no_substantive_overlap`:

- `language-preference-requires-relogin`
- `sortable-element-list-BCIN-8211`
- `capability-matrix-advanced-sort`

Result: stopword noise cannot outrank substantive overlap, while same-feature prior output remains visible and auditable instead of being silently discarded.

## Explicit Jira keys and Phase 1 inventory

The request fixture retains `BCIN-9107`, `BCDS-3814`, `BCDA-10608`, and `BCIN-7815`. It rejects the feature key itself, `AC-12`, `TC-4`, version `11.6.0800.00197`, and run-id fragment `T011413Z-6`.

Before Phase 1 fan-out, one structured inventory is persisted at `context/phase1_key_inventory_<FEATURE>.json` and passed to dispatch. Regression coverage proves:

- feature-tree, explicit-request, and supporting-issue keys are retained with per-row provenance;
- post-cutoff Jira keys move to `excluded_keys` with creation timestamp and reason;
- an ordinary Jira fetch failure degrades with seed keys plus a recorded gap;
- the same unresolved inventory in backtest mode is persisted as `failed` and halts with `PHASE_1_KEY_INVENTORY_FAILED` before dispatch.

## Mutable-content and adjacency cutoff

Cutoff: `2026-07-19`.

| Evidence ID | Kind | Observed at | Source key created | Decision | Reason |
|---|---|---|---|---|---|
| `description-r1` | description revision | 2026-07-15T08:00:00Z | 2026-05-07T09:50:08Z | retained | both timestamps at/before cutoff |
| `comment-pre` | Jira comment | 2026-07-18T12:00:00Z | 2026-07-15T09:24:36Z | retained | both timestamps at/before cutoff |
| `PR-23871` | GitHub change | 2026-07-18T05:00:00Z | 2026-07-15T09:24:36Z | retained | exact source key predates cutoff |
| `description-r2` | description revision | 2026-07-27T08:00:00Z | 2026-05-07T09:50:08Z | quarantined | `observed_after_cutoff` |
| `comment-post` | Jira comment | 2026-07-22T12:00:00Z | 2026-07-13T08:44:37Z | quarantined | `observed_after_cutoff` |
| `PR-24100` | GitHub change | 2026-07-18T06:00:00Z | 2026-07-21T05:38:45Z | quarantined | `source_key_created_after_cutoff` through `BCIN-9168` |

Quarantined rows retain identifying timestamp/provenance metadata but physically omit `content`, preventing downstream answer-key ingestion. Missing or invalid timestamps/provenance also fail closed into quarantine.

The regenerated backtest recall golden contains 18 retained change IDs. Its exclusions are `PR-23950` and `PR-23969` through post-cutoff `BCIN-9138`, plus adjacency-only `PR-24100` through post-cutoff `BCIN-9168`.

The Jira description boundary is intentionally conservative: Jira exposes the issue-level `updated` timestamp here, so a description is quarantined when its exact historical state cannot be proven at the cutoff.

## Analog-gate compatibility

The live `## Linked Key Inventory` table now yields open analog candidates `BCIN-9138` and `BCIN-9165` through the shared structured table parser. Done row `DOC-832` remains excluded; legacy heading-shaped inputs remain supported.

## Automated verification

- Stage 4 A1: 50 files, 537 tests passed.
- Full repository gate: 1,353 Vitest files passed and 1 skipped; 16,518 tests passed and 12 skipped; 12 isolation suites passed; 133 Bats tests passed with 2 declared skips; 13 cleanup checks passed.
- Fixture snapshot dependency closure regression: 1 file, 6 tests passed.
- `git diff --check`: clean at stage-close review.

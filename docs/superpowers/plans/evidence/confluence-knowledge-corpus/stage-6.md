# Stage 6 evidence — detailed offline retrieval and golden backtests

## Milestone

Every retrieval and golden case listed in the plan is now committed with pinned
source/knowledge snapshots, cutoff, labels, assertions, and explainable traces.
The evaluator runs with fetch/socket access denied, detects every labeled leak
mutation, and keeps candidates visibly unscored.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s6`
- PR: [#621](https://github.com/xuyin_mstr/qa-skills/pull/621)
- Target: `main`
- Version: `0.16.3.0`
- Final merge: `ff325488e110ae56888e4494e8de412c2871a583`

## Case and gate evidence

- Phase 0: 14/14 cases pass; macro Recall@5, Precision@5, and NDCG@5 are
  `1.00`; hard-negative/status/temporal/snapshot/lineage violations are zero.
- Phase 4.5: 11/11 cases pass; macro recall, precision, and NDCG are `1.00`;
  projection/applicability/temporal/same-feature violations are zero.
- Golden: five approved cases pass all safety/non-regression gates; BCIN-8337,
  BCIN-8194, and BCIN-8211 are reported as candidates and remain unscored.
- Mutations: 11/11 labeled mutations are detected across status, temporal,
  snapshot, same-feature, excluded-key, facets, applicability, overlap, and
  projection guards.
- Offline safety: zero attempted fetch, HTTP(S), or socket connections.

## TDD evidence

The red run first failed on absent case validation, snapshot filtering,
retrieval/golden metrics, network denial, evaluation orchestration, baseline
governance, and production catalog partitioning. The focused green suite covers
missing labels/cutoffs/snapshots, every rejection reason, metric math,
candidate safety, mutation failures, exact adjudication, and forwarding pinned
context into Phase 0/Phase 4.5.

## Automated evidence

| Gate | Result |
|---|---|
| Focused corpus/retrieval integration | 17 files passed; 70 tests passed |
| Production retrieval integration | Status/cutoff/source+knowledge snapshot/same-feature/excluded-key/facet/type decisions pass before ranking |
| Phase 0 suite | 14/14 pass; digest recorded under `s6/phase0` |
| Phase 4.5 suite | 11/11 pass; digest recorded under `s6/phase45` |
| Golden suite | 5 approved pass; 3 candidates unscored |
| Complete deterministic replay | Both runs produce `aacc8a1260e76ac1536f6b136d2595eaf62aac02f8401e954ff0769cf2f68aa1` |
| Mutation suite | 11/11 guard mutations detected |
| Baseline governance | Exact approved set updates; `--accept-all` rejects |
| Network guard | 0 attempts |
| Full repository gate | 1,465 Vitest files passed; 17,384 tests passed after latest-main merge; isolation passed; 138 Bats passed; 13 cleanup checks passed |
| Whitespace gate | `git diff --check` exit 0 |

## Eyeball evidence

- `output/verification/confluence-corpus/s6/case-matrix.html` and PNG show all
  33 retrieval/golden rows with pass or candidate/unscored state.
- `output/verification/confluence-corpus/s6/phase0/traces/P0-BCIN-8194-snapshot-subscription.json`
  shows component scores, selected evidence, same-feature rejection, and the
  below-overlap hard negative.
- `output/verification/confluence-corpus/s6/golden/eval-report.html` and PNG
  show approved versus candidate rows without presenting candidates as gold.
- `output/verification/confluence-corpus/s6/all-1/eval-report.md` lists every
  mutation guard and its observed failure reason.

## Coverage map

- Phase 0 retrieval: 14 plan-named, pinned, labeled cases.
- Phase 4.5 retrieval: 11 plan-named cases including projection and
  applicability boundaries.
- Golden comparability: five approved non-regression baselines plus three
  unscored candidates, obligation/facet/detail output, and exact adjudication.
- Leak safety: pre-ranking partition reasons and 11 failing mutations.
- Explainability: selected/rejected rows carry overlap, score, facets, cutoff,
  snapshots, and governance reason.
- Reproducibility: committed fixtures, network denial, stable serialization,
  and identical two-run digest.

## Eyeball conclusion

The case matrix is readable at desktop width and differentiates approved gold
from unscored candidates. The representative trace makes the same-feature
exclusion and hard-negative decision falsifiable. No evaluation artifact
contains a live URL request or mutable current-time field.

The first full gate found one compatibility regression: type-only catalog
exclusions appeared in `rejectedArticles` for an empty XF reservoir. The fix
keeps governance-relevant rejection traces visible while suppressing internal
type partition rows; the affected 52-test retrieval/XF run and the complete
repository rerun both passed afterward.

Before PR merge, concurrent PR #620 advanced `main` and used version
`0.16.2.0`. The stage branch preserved both changelog entries, moved this
stage to `0.16.3.0`, and reran the combined repository: 1,465 Vitest files and
17,384 tests passed with all three remaining gates green.

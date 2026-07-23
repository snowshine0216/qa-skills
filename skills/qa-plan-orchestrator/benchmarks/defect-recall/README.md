# defect-recall — four-role, time-sliced acceptance benchmark

Frozen, deterministic evaluation corpus for the qa-plan-orchestrator defect-recall
improvement plan. Every later task in that plan is scored against this suite.

## The four roles

| Feature | Role | Fixed gate (never tuned after seeing results) |
| --- | --- | --- |
| BCIN-8337 | Training regression | 100% known High-risk direct recall; total direct recall >= 85%; no contradictions; initial amplification <= 1.5, realized <= 2.0; no infeasible High-risk routes; no empty checks |
| BCIN-8171 | Training regression | 100% known High-risk direct recall; total direct recall >= 80%; no contradictions |
| BCED-4819 | **Sealed blind predictive holdout** | 100% direct recall for pre-cutoff defects; 100% of the seven High-priority shapes; >= 70% predictive direct recall (median across trials) |
| BCIN-2681 | Proportionality negative control | BCIN-7994 direct; >= 4 defects direct; <= 40 executable scenarios; no unsupported outline/subtotal/empty-container/child-navigation/composition risk kinds |

Corpus-level gates: P0/P1 fixture-block rate 0%, total <= 5%, semantic-judge
calibration >= 0.90, three trials per feature, zero provenance leaks, zero sealed-key
contamination.

## Red on purpose

`npm run eval:defect-recall` **exits non-zero today, deliberately** (capability-article
precedent). The current fixtures freeze the PRE-improvement operator-finalized plan
snapshots, and against them the suite honestly reports: zero direct recall in both
training features, the Android contradiction (BCIN-9115 vs the plan's "mobile app
clients — not applicable" claim), 12 P1 routes through the four fixtures the frozen
browser run proved partial/unusable, amplification 3.17, missing holdout/control
snapshots, absent judge calibration, and three active-knowledge articles contaminated
with the sealed holdout key. The suite is therefore NOT part of `npm test` — a red
suite cannot join a green gate without training everyone to ignore it. The vitest
mirror of the exit gate is guarded behind `DEFECT_RECALL_CORPUS_GATE=1`
(`scripts/test/benchmarks/defectRecall.test.mjs`); the always-on tests in that file and
`fixtureSanitizer.test.mjs` cover the evaluator/sanitizer mechanics and stay green.

```bash
npm run eval:defect-recall                       # gate table + reports/, exit 1 until green
DEFECT_RECALL_CORPUS_GATE=1 npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/benchmarks/defectRecall.test.mjs
```

## BCED-4819 is sealed

`fixtures/BCED-4819/sealed/classification.json` (defect keys, created timestamps,
the seven High-priority shapes, PR keys, assertion concepts) is read ONLY by the
evaluator's scoring path. Tasks 2–5 must not read it or design planner behavior from
it. `fixtures/BCED-4819/inputs/` withholds even the feature key. The contamination
scan rejects any sealed token found in any `inputs/` artifact or in the recorded
active-knowledge digest listing (`cases.json` `active_knowledge`), and the evaluator
refuses holdout scoring while contamination, provenance leaks, or sub-0.90 judge
calibration exist. If BCED-4819 ever fails after the improvements land: revise only
general mechanisms, retire it as the holdout, and select a replacement whose defects
were not inspected during the revision.

## How scoring works (deterministic, offline)

- **Structural credit is authoritative**: a defect is directly covered only when ONE
  scenario (its own lines plus its inlined `CS-*` Common Setup dependency chain)
  carries EVERY required concept group recorded in `cases.json` — normalized
  whole-phrase alias matching, no LLM, no network. Canonical and paraphrase assertion
  sets carry identical classifications; credit under either phrasing counts (the pair
  exists to keep the evaluator wording-robust, and divergence is a case-validation
  failure).
- **Time slicing**: each feature records an `evidence_cutoff` derived from real Jira
  timestamps and classifies every defect `known_at_cutoff` or
  `predictive_after_cutoff` by its created date (rationale per feature in
  cases.json). BCED-4819's cutoff (start of 2026-06-05 America/New_York) was chosen
  before any scoring and is never re-picked.
- **Trials**: `cases.json` `trial_config` freezes the three-trial generation contract
  (model ID / prompt digest / evidence digest / settings are placeholders resolved at
  Task 8 replay). Known metrics take the MIN across trials, predictive metrics the
  MEDIAN, `directDefectIds` the intersection. Today trial-1 holds the frozen
  pre-improvement snapshot (training features only), so `corpus_trials_complete` is
  red; Task 8 drops `trials/trial-1..3/` in without evaluator changes.
- **Semantic judge**: recorded rows only (`semantic_judge.calibration_file`), needing
  >= 0.90 adjudicated agreement before holdout scoring is allowed.
- **Run accounting**: amplification and fixture-block evidence come from the frozen
  BCIN-8337 browser-run pins (77 source scenarios -> 244 units) and the diagnosed
  four infeasible fixtures — never from live runs.

## Sanitization

Everything committed under `fixtures/` passed `sanitizeFixture.mjs`: shared
`lib/redaction.mjs` redaction, then typed stable placeholders
(`<HOST_1>`, `<GUID_3>`, ... deterministic per input value), then a secret-scan gate
(`containsSecret` + residual patterns) that must report zero findings, then sha256 of
the sanitized bytes. `fixtureSanitizer.test.mjs` re-scans every committed fixture on
every test run. Raw Jira/GitHub fetches live only in the session scratchpad and are
never committed.

## Layout

- `cases.json` — frozen judgments: roles, cutoffs, thresholds, defect
  classifications + canonical/paraphrase concept sets (training + control), trial
  config, active-knowledge digest listing.
- `fixtures/<KEY>/inputs/` — sanitized planner-input artifacts (holdout inputs
  withhold the feature key).
- `fixtures/<KEY>/trials/trial-N/` — frozen plan snapshots + provenance.
- `fixtures/BCED-4819/sealed/` — evaluator-only sealed classification.
- `lib/` — pure modules: `planParser`, `conceptMatch`, `scoreFeature`,
  `runAccounting`, `contamination`, `corpus` (I/O edge), `reportFormat`, `digest`
  (shared parity-map runner invariant).
- `run-eval.mjs` — CLI entry; writes gitignored `reports/report.{json,md}`.

## When a gate fails

Read the printed per-trial misses and `reports/report.json`. Fix the PLANNER (or, for
a genuine transcription error against Jira, the specific frozen judgment — which must
still satisfy the case-validation tests). Never loosen a threshold, never re-pick the
holdout cutoff, and never unseal BCED-4819 to make a number move.

# qa-plan-orchestrator Benchmark Operator Manual

## Read This First

This ledger records benchmark evidence at revision `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` on 2026-07-24 in Asia/Shanghai. The recorded porcelain v1 text was exactly `?? lib/tests/qaSkillDocumentationBenchmark.test.mjs\n?? lib/tests/qaSkillDocumentationSupport.mjs\n`; its UTF-8 bytes, including both trailing newlines, hash to `33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666` with `printf '%s\n' '?? lib/tests/qaSkillDocumentationBenchmark.test.mjs' '?? lib/tests/qaSkillDocumentationSupport.mjs' | shasum -a 256`. It records the two untracked documentation-contract tests, not a fabricated clean worktree.

`input_tree_sha256` is the SHA-256 of sorted `relative_path<TAB>sha256` records. Each manifest contains `package.json`, every non-report suite file (runner, fixtures, cases, baseline/replay/digest inputs), and the local transitive import closure of its runner.

## Status Vocabulary and Precedence

Apply the first applicable status in this precedence order: `INCOMPLETE → STALE → BLOCKED → UNKNOWN → RED · unexpected → RED · known → GREEN · approval pending → GREEN · current`. `GREEN · current` passed. `RED · known` is a reviewed baseline debt; `RED · unexpected` is a new failure. `STALE` means the freshness gate failed. `BLOCKED` means the run could not obtain required authority. `UNKNOWN` has no usable evidence. `INCOMPLETE` labels existing incomplete behavior. qa-plan-v2 is canonically `INCOMPLETE`: threshold calibration and canonical phase packs remain unfinished; its recorded fixture `STALE` and authentication `BLOCKED` signals are subordinate evidence and next actions.

## Benchmark Ladder

Run deterministic suites, then `npm run check:fixtures`, then run `SUBAGENT_RUNTIME=claude npm run eval` only with an authenticated runtime. See [benchmark-map.html](benchmark-map.html).

## Current Status at a Glance

| Suite | Status | Latest result |
| --- | --- | --- |
| `capability-acquisition` | GREEN · current | grounded-fetch replay passed |
| `capability-article` | RED · known | reviewed authorship-debt gates remain red |
| `defect-recall` | RED · known | sealed BCED-4819 holdout gates remain red-on-purpose |
| `execution-contract-shadow` | GREEN · current | all gates passed |
| `feature-decision` | GREEN · current | 37 cases passed |
| `phase2_5-integration` | GREEN · current | 21/21 scenarios passed |
| `plan-quality` | GREEN · approval pending | frozen-evidence operator contract and campaign harness are ready; no measured campaign result is recorded here |
| `qa-plan-v2` | INCOMPLETE | threshold calibration/canonical phase packs unfinished; fixture STALE and authentication BLOCKED remain subordinate evidence |
| `sibling-retrieval` | GREEN · current | frozen corpus passed |

## capability-acquisition

Purpose: prove the BCIN-8194 persisted fetch grounds an article. Production coverage: capability draft prompt, validation, and slug derivation. Dependency class: deterministic offline replay. Usage/duration: `npm run eval:capability-acquisition`, under one second. Exit semantics: `0` for both gates; `1` otherwise. Freshness rule: rerun after runner, fixture, or import changes. Suite README: README missing.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:capability-acquisition` |
| prerequisite_check | Node dependencies and persisted BCIN-8194 fixture present; no network or agent required |
| started_at | `2026-07-24T13:23:13+08:00` |
| finished_at | `2026-07-24T13:23:13+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `0` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `4183a29e38f400b788f7cf89c7da7dca547139fd5c95745e804500fc2841fe42` (57 rows) |
| report_path | none (console-only) |
| report_sha256 | not_applicable |
| freshness_check | manifest identity recorded; no standalone suite freshness gate |
| status | `GREEN · current` |
| blocker_or_next_action | Re-run after input changes. |

Latest result: offline grounded-fetch replay passed. Caveat: it does not perform a new live fetch.

## capability-article

Purpose: score the flagship capability article and adversarial fixtures. Production coverage: article parsing, provenance, spine selection, and parity-map invariant. Dependency class: deterministic offline corpus. Usage/duration: `npm run eval:capability-article`, under one second. Exit semantics: `0` requires every gate, digest, and baseline pin. Freshness rule: rebuild after fixture, baseline, runner, or import changes.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:capability-article` |
| prerequisite_check | Node dependencies and committed parity-map shards present |
| started_at | `2026-07-24T13:23:17+08:00` |
| finished_at | `2026-07-24T13:23:17+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `1` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `27ce59b365f47d73c1b6ae5bf3efe5d5001d148d6dffe4bf818f69152b54a578` (75 rows) |
| report_path | `benchmarks/capability-article/reports/report.json` |
| report_sha256 | `07980fa961ef9b9067c105e213d5170e8bfb3192a56f0a57e3bef418810e29c7` |
| freshness_check | parity-map digest passed; 7 shards byte-identical |
| status | `RED · known` |
| blocker_or_next_action | Resolve 18 unsupported-confirmed and 18 misplaced-unconfirmed values without weakening the baseline. |

Latest result: baseline pin passed with zero regressions; two reviewed authorship-debt gates failed. Caveat: any different failure is `RED · unexpected`.

## defect-recall

Purpose: measure frozen defect recall, safety, contamination, and amplification. Production coverage: corpus evaluator, findings, redaction, and stale corrections. Dependency class: deterministic sealed-holdout replay. Usage/duration: `npm run eval:defect-recall`, about one second. Exit semantics: `0` for every gate; `1` for a failed gate. Freshness rule: replay/cases/milestone inputs must be regenerated with production changes.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:defect-recall` |
| prerequisite_check | frozen cases, replay record, and milestone register present; no network or LLM required |
| started_at | `2026-07-24T13:23:21+08:00` |
| finished_at | `2026-07-24T13:23:22+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `1` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `2be3144a7c4c1218f690927937a2c189c47237fd40eea2f5d29b3e0f7e56baf3` (54 rows) |
| report_path | `benchmarks/defect-recall/reports/report.json` |
| report_sha256 | `54763702188ed1cdfd77638376993f8229ff3a0edad4d55d23d1283cf5e43e94` |
| freshness_check | frozen replay provenance passed; zero frozen-config mismatches |
| status | `RED · known` |
| blocker_or_next_action | Independently adjudicate BCED-4819 holdout misses before altering expectations. |

Latest result: safety gates passed; BCED-4819 known/predictive high recall was zero. Caveat: this runner calls itself `RED-ON-PURPOSE`.

## execution-contract-shadow

Purpose: validate frozen execution-contract snapshots and legacy shadowing. Production coverage: snapshot adapter, sidecar validation, canary unlock, amplification, and fixture binding. Dependency class: deterministic frozen replay. Usage/duration: `npm run eval:execution-contract-shadow`, about one second. Exit semantics: `0` when all fail-closed checks pass. Freshness rule: snapshot, sidecar, runner, and imports are manifest inputs. Suite README: README missing.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:execution-contract-shadow` |
| prerequisite_check | committed snapshots and sidecars present |
| started_at | `2026-07-24T13:23:25+08:00` |
| finished_at | `2026-07-24T13:23:26+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `0` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `b379186e27c207e8629241c7bfbd776ba2809bcb265c1f94b6e81f2bb2af9122` (41 rows) |
| report_path | `benchmarks/execution-contract-shadow/reports/report.json` |
| report_sha256 | `ca99057282497b61467e21b52679a373c127998d6e9f2cd18059244ac731b8ef` |
| freshness_check | snapshots present and sidecars valid |
| status | `GREEN · current` |
| blocker_or_next_action | Re-run after contract or scheduling-adapter changes. |

Latest result: all gates passed. Caveat: an unbound BCIN-8171 P0/P1 case fails closed rather than fabricating a fixture binding.

## feature-decision

Purpose: score feature-type decisions and parity-map persistence. Production coverage: decision routing, halt behavior, and store round trips. Dependency class: deterministic offline cases. Usage/duration: `npm run eval:feature-decision`, about one second. Exit semantics: `0` for all gates and digest invariant. Freshness rule: cases, map inputs, runner, and imports must match the manifest.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:feature-decision` |
| prerequisite_check | 37 committed cases and parity-map shards present |
| started_at | `2026-07-24T13:23:29+08:00` |
| finished_at | `2026-07-24T13:23:30+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `0` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `7f567e1a67ffcd26614e5bdec521a54bd14542f9f9bce8c9044925e2e58d4d89` (23 rows) |
| report_path | `benchmarks/feature-decision/reports/report.json` |
| report_sha256 | `7bbf0c25f4fdb69688f35c1ddbb27b87fbf9b717c6e3d2ec42eeab55ce74e9b7` |
| freshness_check | parity-map digest passed; 7 shards byte-identical |
| status | `GREEN · current` |
| blocker_or_next_action | Re-run after decision-rule, case, or store changes. |

Latest result: 37 cases and all four gates passed. Caveat: it is not a substitute for capability or integration lanes.

## phase2_5-integration

Purpose: exercise capability evidence end to end over 21 canned scenarios. Production coverage: routing, discovery/acquisition, draft persistence, provenance, refine behavior, and map invariants. Dependency class: deterministic integration fixtures. Usage/duration: `npm run eval:phase2_5-integration`, under one second. Exit semantics: `0` for all scenarios. Freshness rule: fixtures, parity-map digest, runner, and imports must match the manifest.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:phase2_5-integration` |
| prerequisite_check | canned exec/fetch/lookup fixtures and committed parity-map shards present |
| started_at | `2026-07-24T13:23:34+08:00` |
| finished_at | `2026-07-24T13:23:34+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `0` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `7d192d31a1a4130af4d0035d08ddde0db6b9fba95760dd8bdd4c5a7cb370ee26` (180 rows) |
| report_path | `benchmarks/phase2_5-integration/reports/report.json` |
| report_sha256 | `a7e2570e1723fb94355342e683800c929f5bcac5e955e98ad768489646a64c7c` |
| freshness_check | parity-map digest passed; 7 shards byte-identical |
| status | `GREEN · current` |
| blocker_or_next_action | Re-run after scenario, capability-lane, or map-contract changes. |

Latest result: 21/21 scenarios passed. Caveat: a printed capability-fetch failure was an exercised negative path, not a suite failure.

## plan-quality

Purpose: run a hash-bound QPO plan-quality backtest without exposing answer
material to the generator. Production coverage: campaign input lock, frozen
GitHub eligibility, generator workspace firewall, QPO receipt binding, exact
checks, reconciliation, and report assembly. Dependency class: frozen evidence
plus an approved campaign operator. Usage: `npm run eval:plan-quality --
<command> --campaign golden-backtest-v1`; start with `prepare`, then `verify
--inputs-only`. Exit semantics: invalid inputs or receipts fail closed, and an
unscored row is excluded from score denominators. Freshness rule: rerun input
locking after a campaign configuration or frozen source change.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:plan-quality -- <command> --campaign golden-backtest-v1` |
| prerequisite_check | approved campaign configuration and committed frozen inputs; no live retrieval |
| started_at | `not_run` |
| finished_at | `not_run` |
| timezone | Asia/Shanghai |
| exit_code | `not_run` |
| revision | `not_run` |
| worktree_state | clean; status_sha256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| input_tree_sha256 | `not_run` |
| report_path | `not_run` |
| report_sha256 | `not_run` |
| freshness_check | campaign harness and operator instructions reviewed; a measured result is not yet recorded |
| status | `GREEN · approval pending` |
| blocker_or_next_action | Obtain the required review approval, then run the frozen campaign without live inputs. |

Latest result: no measured campaign run is recorded in this manual. Caveat:
`GREEN · approval pending` confirms the reviewed operating contract, not a
score or stage closure. See the [plan-quality README](../benchmarks/plan-quality/README.md)
for recovery and firewall details.

The plan-quality process is a six-command recovery contract: `prepare`, `verify
--inputs-only`, `run`, same-identity `resume`, `evaluate`, then `report`.
`prepare` prints only durable capture relay manifests. A paused or halted QPO
attempt resumes only with its operator decision receipt; `DISPATCH_UNCERTAIN`
requires owner/lease recovery rather than redispatch. QPO binds attempt-local
inputs at `qpo_bound`; evaluation is exact-before-semantic; reports retain
invalid and unscored rows while scoring only canonical eligible attempts.

## qa-plan-v2

Purpose: run frozen evidence through live LLM agents and final-output validators. Production coverage: phase-matrix orchestration, dispatch, evaluators, validators, retries, and aggregation. Dependency class: LLM-backed and authenticated. Usage/duration: `SUBAGENT_RUNTIME=claude npm run eval`; **not run**, so no timestamps, duration, or exit code are invented. Exit semantics: inspect the authoritative emitted bundle after a real run. Freshness rule: `npm run check:fixtures` must pass before relying on the LLM result.

| Evidence field | Value |
| --- | --- |
| command | `SUBAGENT_RUNTIME=claude npm run eval` |
| prerequisite_check | `claude` CLI present, but no usable Claude session marker or API credential was available; values were not exposed |
| started_at | `not_run` |
| finished_at | `not_run` |
| timezone | Asia/Shanghai |
| exit_code | `not_run` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `b7ddc9d4ec72d1ae6ca700befd2d2f9f2ce436b8b4513d71a09d7a03622a99da` (143 rows) |
| report_path | not_run |
| report_sha256 | not_run |
| freshness_check | STALE: `npm run check:fixtures` exited `1` at `2026-07-24T13:23:43+08:00`; tracked sources changed without fixture changes |
| status | INCOMPLETE |
| blocker_or_next_action | Threshold calibration and canonical phase packs are unfinished; separately, authenticate the runtime/session (BLOCKED), regenerate stale fixtures (STALE), then run the authoritative command. |

Latest result: no LLM evaluation ran. Caveat: the docs' live snapshot refresh placeholder is `INCOMPLETE`; do not use it as an implemented refresh mechanism.

## wiki-retrieval

Purpose: enforce explainable local-wiki relevance for QPO Phase 0, including the BCIN-8194 multi-selection hard negative. Production coverage: source-labeled queries, corpus-derived IDF, field contributions, coherent-overlap gates, exact key/phrase handling, and deterministic tie-breaking. Dependency class: deterministic offline catalog plus frozen multi-feature judgments. Usage/duration: `npm run eval:wiki-retrieval`, under one second. Exit semantics: `0` only when every case meets Recall@5 1.00, Precision@5 ≥ 0.80, NDCG@5 ≥ 0.90, and selects no hard negative. Freshness rule: rerun after catalog, corpus, or scoring changes.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:wiki-retrieval` |
| prerequisite_check | committed `knowledge/_catalog.json` and `skills/strategy-knowledge/benchmarks/wiki-retrieval/corpus.json` present |
| started_at | `2026-08-03T12:17:52+08:00` |
| finished_at | `2026-08-03T12:17:52+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `0` |
| revision | `275a72527e9c7c3f436566abc698ac59d9fbb452` |
| worktree_state | clean; status_sha256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| input_tree_sha256 | `1ad7fcfcf2392eb7b32b7858e4923abfa48ef940833e783328e2e69694e7d07c` (10 rows) |
| report_path | `none (console-only)` |
| report_sha256 | `not_applicable` |
| freshness_check | three frozen feature cases evaluated against the committed catalog |
| status | `GREEN · current` |
| blocker_or_next_action | Re-run after wiki catalog, judgment, or scoring changes. |

Latest result: BCIN-8194, BCIN-8038, and BCIN-8729 each achieved Recall@5 1.00, Precision@5 1.00, and NDCG@5 1.00 with zero hard-negative selections. Caveat: the frozen catalog is an offline relevance gate, not a live Confluence search measurement.

## sibling-retrieval

Purpose: measure frozen sibling retrieval, XMind conversion, stale-cache protection, and provenance accounting. Production coverage: ranker, retriever, hydrator, converter, stale-cache, and provenance chain. Dependency class: deterministic offline corpus. Usage/duration: `npm run eval:sibling-retrieval`, about one second. Exit semantics: `0` for every retrieval gate. Freshness rule: catalog, cases, pages, attachments, runner, and imports must match the manifest.

| Evidence field | Value |
| --- | --- |
| command | `npm run eval:sibling-retrieval` |
| prerequisite_check | Node dependencies and committed corpus/XMind fixtures present |
| started_at | `2026-07-24T13:23:38+08:00` |
| finished_at | `2026-07-24T13:23:39+08:00` |
| timezone | Asia/Shanghai |
| exit_code | `0` |
| revision | `c84e2ebb34976ca3b89c0917cf48ca5d7eb9f36d` |
| worktree_state | dirty; status_sha256=33a8a6276aa4fb3f38eef75be3ec908da31ba0fd3a459b44a8f5e1e3fda34666 |
| input_tree_sha256 | `8a15513ddcc567319812784922e78465a91f2616d1e292a20774d0ee843eaa26` (70 rows) |
| report_path | `benchmarks/sibling-retrieval/reports/report.json` |
| report_sha256 | `460ccb1e76b31eefef53622b92c2210dac92f4ed757bca2b0706763a998891f5` |
| freshness_check | frozen corpus included in manifest; live refresh placeholder is `INCOMPLETE` |
| status | `GREEN · current` |
| blocker_or_next_action | Re-run after ranker or corpus changes; make a reviewed refresh before changing judgments. |

Latest result: recall@5 1.00, NDCG@5 1.00, precision@5 0.95, and all safety gates passed. Caveat: curated-corpus precision is not live Confluence precision.

## Cross-Suite Caveats

- Generated `reports/` files are gitignored evidence artifacts; their digests apply only to this run and revision.
- The qa-plan-v2 fixture freshness failure is a separate `STALE` signal, not proof that unrelated offline suites changed outcome.
- Known reds are debt, not permission to classify new failures as known.
- Live refresh behavior called out above is `INCOMPLETE` until intentionally implemented or regenerated.

## What to Do Next

1. Resolve qa-plan-v2 fixture staleness.
2. Authenticate a Claude runtime/session and run the authoritative qa-plan-v2 command.
3. Adjudicate BCED-4819 and address capability-article authorship debt.
4. Rebuild the manifest and rerun every affected suite after an input changes.

## Evidence Sources

- Suite runners, READMEs, cases, fixtures, baselines, replays, and milestone records under `skills/qa-plan-orchestrator/benchmarks/`.
- `package.json`, the qa-plan-v2 lifecycle runner, generated report paths named above, and `npm run check:fixtures`.
- [benchmark-map.html](benchmark-map.html), the visual prerequisite and status index.

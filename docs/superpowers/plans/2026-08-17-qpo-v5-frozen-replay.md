# Plan: Replay campaign stack (tickets 15–18)

**Status:** Approved on 2026-08-17. Stage 1 is authorized. Later stages stay behind their stage boundaries.

## Context (required)

Decision tickets 01–19 are resolved. `campaign.json` and `bars.json` are already minted. This plan implements the locked Replay campaign stack so Case-gated early stop can run later. It does not mint `go-no-go.md` and does not graduate the replacement-boundary ticket.

Today:

- `npm run eval:plan-quality` dispatches only `prepare | verify | run | resume | evaluate | report` (`cliArgs.mjs:1`, `campaignCli.mjs:199-244`). There is no `bind` or `operator-close` verb.
- `campaignProjection.mjs:1,26-98` keys `case/lane/trial/attempt` and rejects unknown types. `generator_bound`, `generator_completed`, and Trial-scoped `operator_closed` cannot land.
- `openEvaluation` (`campaignCli.mjs:145-150`) and live `openEvaluation` (`productionRuntime.mjs:187-194`) require `qpo_completed` and hash `qpo-binding.json`. `readExactAttempt` (`exactAttemptReader.mjs:95-110,146-147`) fail-closes on Phase-7 / 14-row / child-receipt proofs. Check names are hardcoded (`exactChecks.mjs:4`).
- `reportRepository.mjs:131-133` throws on zero issued receipts. `buildCampaignReport` (`reportBuilder.mjs:38-54`) emits only campaign-pooled `metrics`.
- Recorded Dynamic-template-v5 `prepare` accepts `--source-run-dir` and `--expected-source-sha` but not `--feature` (`run.mjs:38-47`, `preparation.mjs:51-59`). `FEATURE` is the module constant `BCIN-8194` (`runContext.mjs:14`). Identity pins still require that literal in `validateCoverageBrief` (`analysisContract.mjs:43`), the plan title (`planContract.mjs:13`), and prompt sentences (`prompts.mjs:14,21,34,48,61`).
- No Input adapter CLI exists. `materializeFrozenEvidence` (`scripts/lib/frozenEvidence/materialize.mjs:105`) is the right copier, but tracked `trial-1.manifest.json` stores a repo-relative `manifest_path` and must be rewritten absolute before validate (same pattern as `inputMaterialization.mjs:80`).
- Schema v2 locks require `frozen_root === campaigns/<lock.campaign_id>/frozen-inputs` (`portableFrozenCorpus.mjs:34-52`). A Replay campaign lock cannot pointer-read golden-backtest-v1 until that assertion is additive.
- `campaignCli.mjs` (247), `productionRuntime.mjs` (223), and `armExecution.mjs` (203) are already over the 200-line guideline. New behavior goes in new modules; those files only grow by a dispatch line.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Adapter CLI path | Thin CLI `skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/adapt-replay-source-run.mjs`; domain `lib/campaign/replayAdapter.mjs` (split if it nears 200 lines). Happy path: `node …/adapt-replay-source-run.mjs --case <CASE>`. | Put the script under `campaigns/dynamic-template-v5-replay/` or add a `run.mjs` verb. | Low before the first real `--case` write; path is cited in the Trial sequence. |
| Adapter output root | Library takes injected `outputRoot`. CLI resolves the primary checkout via `createProductionOutputPolicy({ campaign: 'dynamic-template-v5-replay' })` then writes `<outputRoot>/<CASE>/source-run/` and `source-run.receipt.json`. Tests never write the primary tree. | Honor `PLAN_QUALITY_OUTPUT_ROOT` even when it disagrees with the primary campaign root. | High: a redirect would look like a successful replay while writing the worktree. |
| `--feature` seam | Optional `--feature` on prepare / next / complete / verify. Default remains `FEATURE`. Path algebra and `buildSourceSnapshot({ featureId })` use the resolved id. After prepare, `next` / `complete` read `source_snapshot.json` `feature_id` for prompts and `validateCoverageBrief` / plan title so a `--run-dir` resume cannot silently re-pin BCIN-8194. | Parse `replay-<CASE>-…` out of `--trial-id` and skip `--feature`. | Medium: a guessed CASE from a mistyped trial-id writes the published BCIN-8194 tree or a wrong case tree. |
| Additive projector | New `replayProjection.mjs` composed from `projectCampaignEvents`. `generator_bound` may be the first event for an attempt (no `attempt_started`). `generator_completed` requires `generator_bound` + matching `binding_digest`. `operator_closed` is Trial-scoped: identity is `{ case_id, lane, trial }` with no `attempt`; stored on `state.trials[case/lane/trial]`, not `attempts`. `evaluation_started` is legal from `generator_completed`. Existing `qpo_*` transitions stay byte-stable. | Reuse `attempt_started` / `qpo_bound` / `attempt_terminal`, or invent `attempt: 0`. | High after any journal is appended: event types are durable. |
| Pointer lock | First successful `bind` writes `output/plan-quality/dynamic-template-v5-replay/inputs.lock.json` if absent. Bytes are the golden-backtest-v1 tracked lock with `campaign_id` set to `dynamic-template-v5-replay` and additive `source_campaign: "golden-backtest-v1"`. `frozen_root` and file paths stay the golden tracked corpus. `assertRoot` accepts `portableCorpusRoot(source_campaign)` when `source_campaign` is present and equals the lock's frozen root prefix. Later binds require the same bytes. Do not copy `frozen-inputs/`. | Copy the corpus under the Replay campaign id, or skip `verifyPortableCorpus` on this campaign. | High after the first bind: evaluate hashes this lock. |
| Reduced evaluate | Same `evaluate` verb. Selector is `config.modelPolicy.generator === 'dynamic-template-v5'`, never a campaign-id hardcode. New `readReducedExactAttempt.mjs` opens `generator-binding.json`, re-runs recorded `verifyRun` on `trials/…/generator/`, and builds the 11 unchanged exact checks from the pointer lock + plan bytes. Substitutes `generator_completeness` / `generator_receipts` for `phase_completeness` / `model_receipts`. `feature_identity` drops `child_receipt_validation.ok`. `--exact-only` is not official. | Mint a fake `qpo-binding.json`, or add a skip-set field on `campaign.json`. | High: a fake binding would score under the wrong completeness names. |
| Report additive | New `replayReport.mjs` (pure). `reportRepository` loads `campaigns/<id>/bars.json` when present; if `modelPolicy.generator === 'dynamic-template-v5'` and the file is missing or invalid, fail closed. golden-backtest-v1 has no file and keeps today's throw-on-zero-receipts shape. Replay `report` succeeds with zero issued receipts when the journal has `operator_closed`. | Hardcode the Replay campaign id or live-read golden-backtest-v1 reports. | Medium after the first preliminary digest: go/no-go cites `preliminary.sha256`. |
| Module growth | Do not grow `campaignCli.mjs`, `productionRuntime.mjs`, `armExecution.mjs`, or `exactAttemptReader.mjs`. Dispatch one line into new replay modules. | Append into the existing files. | Low now; the size gate already fails those four. |

## Assumptions & open questions (required)

- Tickets 15–18 are the contract. This plan does not re-grill them.
- Durable writes go to `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`. Live v5 generate writes `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/`. Worktree `output/` is disposable.
- Tracked corpus is `campaigns/golden-backtest-v1/frozen-inputs/<CASE>/unified/source/` plus that case's `trial-1.manifest.json`. Primary `output/plan-quality/golden-backtest-v1/frozen-inputs/` is forbidden (unredacted BCVE wiki).
- Recorded template SHA stays `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`. Adapter-receipt source SHA is per case and will differ from the BCIN-8194 default.
- `next` / `complete` after a parameterized prepare use `--run-dir` from prepare's printed `run_dir`, or `--feature` + `--trial-id`. The locked Trial sequence in ticket 17 is otherwise unchanged.
- Parent stays orchestrator. Each stage is one `implementer` slice after that stage is authorized. TDD is mandatory.
- No implementation-blocking questions remain. The pointer-lock `source_campaign` field is the decision to scrutinise.

## Out of scope (required)

- Minting `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md`.
- Graduating the replacement-boundary ticket or writing that spec.
- Running Case-gated early stop (BCVE-6124 → BCFR-4963 → BCED-5432). That is the session after this stack is green.
- Recapture, retuning v5 prompts / gates / matchers / four-call ceiling, family-level N/A, writing golden-backtest-v1, cloning canary lists, minting `qpo-binding.json`.
- Stock `prepare --campaign dynamic-template-v5-replay` (that is the capture loop).
- Changing recorded `prepare` defaults for BCIN-8194.

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/qpo-v5-frozen-replay` — this worktree. Stage branches are `wayfinder/qpo-v5-frozen-replay-s1` … `-s5`. Each is PR'd into the integration branch and closed with `/stage-done`. Do not PR the integration branch to `m2021` until the stack is green and the operator asks.

### Stage 1 — Input adapter and `--feature`

**Milestone:** `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/adapt-replay-source-run.mjs --case <CASE>` writes a six-family `source-run/` plus receipt on an injected or primary Replay campaign root, and recorded `prepare --feature <CASE>` writes `output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/` without touching the BCIN-8194 default tree.

**Branch:** `wayfinder/qpo-v5-frozen-replay-s1`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayAdapter.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/adapt-replay-source-run.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayAdapter.test.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignConfig.test.mjs` (load the minted sibling `campaign.json`)
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/preparation.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/verification.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/analysisContract.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/planContract.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/prompts.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs`
- matching `dynamic-template-v5/test/*.test.mjs`

Do not grow `armExecution.mjs`. `buildPrompt` already reads `source_snapshot.json`; pass `snapshot.feature_id` into the prompt and validator helpers.

**Implementation notes**

- Adapter reads tracked `trial-1.manifest.json`, rewrites `manifest_path` to that file's absolute path, calls `materializeFrozenEvidence` into `<outputRoot>/<CASE>/source-run/`.
- Then write Lock witnesses (ticket 09): run-root `xf_audit.json` with `articles`/`verdicts` empty and `feature_key` = CASE; BCFR only `context/figma_metadata_BCFR-4963.md` with the heading plus `No approved Figma design exists for BCFR-4963.`. Files must not name the adapter. Do not copy trial `qpo/xf_audit.json`.
- Validate six families via `buildSourceSnapshot` + `validateSnapshot` into a temp dir; discard that temp `sources/` tree. Receipt `sha256` is that snapshot digest. `source_run_id` is `source-run`. Same bytes succeed; drift fails.
- `--feature` defaults stay `BCIN-8194`. Existing v5 tests keep passing without the flag.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Adapter + sibling campaign load | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayAdapter.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignConfig.test.mjs` | Exit 0 |
| A2 | Parameterized prepare defaults | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/preparation.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/run.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/analysisContract.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/planContract.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/prompts.test.mjs` | Exit 0; omitted `--feature` still writes BCIN-8194 |
| A3 | Size gate on new adapter module | `wc -l skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayAdapter.mjs` | Line count ≤ 200 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Adapter receipt + six-family tree | Stage-1 test fixture dump under the test temp dir (print path in the test name / assertion message) | `source-run/` has matcher-visible jira/confluence/github/wiki/figma/xf; `xf_audit.json` is the empty lock object; BCFR fixture has the two-line figma metadata and no URL; receipt has `source_run_id: "source-run"` and a 64-hex `sha256`; no `sources/` leftover | `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/s1-adapter-tree.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Standalone `--case` CLI writes case-scoped `source-run/` + receipt | A1, E1 |
| Six families valid; XF and BCFR Figma are Lock witnesses | A1, E1 |
| Same bytes succeed; drift fails; no leftover `sources/` | A1, E1 |
| `--feature` relocates prepare path and identity pins; default stays BCIN-8194 | A2 |
| Minted `campaign.json` still loads | A1 |

### Stage 2 — Additive projector

**Milestone:** `projectCampaignEvents` accepts `generator_bound` / `generator_completed` (attempt-keyed) and Trial-scoped `operator_closed`, and still rejects those types' misuse and every previously rejected `qpo_*` sequence.

**Branch:** `wayfinder/qpo-v5-frozen-replay-s2`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayProjection.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignProjection.mjs` (compose only)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayProjection.test.mjs` (new)

**Implementation notes**

- `validIdentity` stays for attempt events. New `validTrialIdentity` omits `attempt`.
- `operator_closed` on a Trial refuses later `generator_bound` for any attempt of that Trial. It does not require a prior attempt.
- `generator_bound` is a legal first event. Re-bind of the same five-tuple fails (attempt already exists / already bound).
- Do not emit or accept `attempt_started` for a Replay generate. Do not reuse `qpo_bound`, `qpo_completed`, `attempt_terminal`, or `operatorDecision`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Existing projection + additive events | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayProjection.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs` | Exit 0 |
| A2 | golden-backtest-v1 CLI still green | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — pure journal projection; no operator-facing surface.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `generator_bound` then `generator_completed` project an evaluable attempt | A1 |
| `operator_closed` is Trial-scoped and blocks later binds | A1 |
| Unknown types and old `qpo_*` sequences still fail the same way | A1, A2 |

### Stage 3 — `bind`, pointer lock, `operator-close`

**Milestone:** `npm run eval:plan-quality -- bind --campaign dynamic-template-v5-replay --case <CASE> --lane unified --trial <N> --attempt <M>` copies the live v5 run into `trials/…/generator/`, re-runs `verifyRun`, writes `generator-binding.json` and journal `generator_bound` / `generator_completed`, and writes the pointer lock on first success. `operator-close` without `--attempt` appends `operator_closed`.

**Branch:** `wayfinder/qpo-v5-frozen-replay-s3`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/cliArgs.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayBind.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayOperatorClose.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayPointerLock.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs` (dispatch only)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionRuntime.mjs` (wire services only)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/portableFrozenCorpus.mjs` (`source_campaign` in `assertRoot`)
- tests: `cliArgs.test.mjs`, `replayBind.test.mjs` (new), `replayOperatorClose.test.mjs` (new), `portableFrozenCorpus.test.mjs` if present / new pointer-lock tests

**Implementation notes**

- `bind` derives `output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/runs/dynamic-template-v5-replay-<CASE>-t<N>-a<M>/` from the five-tuple. No `--run-dir`.
- Refuse if the Trial has `operator_closed`, if that five-tuple is already bound, if the live run dir is missing, or if `qa_plan_final.md` plus `run.json`, `task.json`, `source_snapshot.json`, `run_report.json`, `trace.jsonl` are not all present.
- Copy those files into `trials/<CASE>/unified/trial-N/attempt-N/generator/`. Re-run `verifyRun` on the copy with adapter-receipt source SHA + recorded template SHA. Only then write sibling `generator-binding.json` (five-tuple, `sources.plan`, `sources.input_lock`, snapshot of the five verifyRun inputs) and journal the two stages with `binding_digest` = SHA-256 of that file. No live-tree paths. No `qpo/` tree.
- `operator-close` takes `--campaign --case --lane --trial` only. No receipt. Next session refuses a new bind when that event exists.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | bind / close / pointer lock | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/cliArgs.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayBind.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayOperatorClose.test.mjs` | Exit 0 |
| A2 | golden-backtest-v1 portable corpus still locked to its own root | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/portableFrozenCorpus.test.mjs` (or the existing test file that covers `assertRoot`) | Exit 0; a lock without `source_campaign` still requires `campaigns/<id>/frozen-inputs` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Binding file shape | Fixture written by `replayBind.test.mjs` | `generator-binding.json` sits beside `generator/`; lists plan + lock + five verifyRun inputs; no absolute live v5 run path; no `qpo-binding.json` | `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/s3-binding.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `bind` copies, re-verifies, then journals `generator_*` | A1, E1 |
| First bind writes pointer lock; later bind requires same bytes | A1, A2 |
| `operator-close` is Trial-scoped and blocks bind | A1 |
| No `--run-dir`; live tree is not referenced in the binding | E1 |

### Stage 4 — Reduced-generator evaluate seam

**Milestone:** `evaluate --campaign dynamic-template-v5-replay --case --lane unified --trial --attempt` opens `generator-binding.json`, re-runs `verifyRun` on the snapshot, and emits official-path exact checks named `generator_completeness` / `generator_receipts` instead of `phase_completeness` / `model_receipts`. golden-backtest-v1 still requires `qpo_completed` / `qpo-binding.json`.

**Branch:** `wayfinder/qpo-v5-frozen-replay-s4`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/readReducedExactAttempt.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactChecks.mjs` (optional check-name set; default stays the 13 Current QPO names)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs` (evaluate gate: `generator_completed` when `modelPolicy.generator === 'dynamic-template-v5'`)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionRuntime.mjs` (openEvaluation hashes `generator-binding.json` on that selector)
- tests: `evaluation.test.mjs`, `exactAttemptReader.test.mjs`, new `readReducedExactAttempt.test.mjs`, `campaignCli.test.mjs`

**Implementation notes**

- Evaluate hashes the binding file and compares to the journal digest. It does not trust a stale `ok` bit and does not read the live v5 run tree.
- The other 11 exact checks stay. `--exact-only` is not a Replay campaign official score (existing CLI may still run it; do not treat it as official in Stage 5).
- Do not mint `qpo-binding.json`. Do not hardcode `dynamic-template-v5-replay`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Reduced reader + selector | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/readReducedExactAttempt.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs` | Exit 0; Replay fixture checks include `generator_completeness` / `generator_receipts` and exclude the two Current QPO names |
| A2 | Current QPO evaluate unchanged | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs` | Exit 0; missing `qpo-binding.json` still fail-closes on a Current QPO campaign |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Exact receipt check names | Fixture `exact.json` from the reduced-reader test | Eleven shared names plus `generator_completeness` and `generator_receipts`; no `phase_completeness` / `model_receipts` | `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/s4-exact-checks.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Same `evaluate` verb; no `--plan-path` | A2 |
| Binding digest + snapshot `verifyRun` | A1 |
| Check-name substitution selected by `model_policy.generator` | A1, E1 |
| golden-backtest-v1 still requires `qpo-binding.json` | A2 |

### Stage 5 — Report additive

**Milestone:** `report --campaign dynamic-template-v5-replay` writes `preliminary.{md,json,sha256}` whose official object is the per-case block (status, Case score only when `scored`, Cost records, `similarity_bar` / `cost_bar`). Campaign-pooled `metrics` remain and are labeled diagnostic. The command succeeds when the only signal is journal `operator_closed`.

**Branch:** `wayfinder/qpo-v5-frozen-replay-s5`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayReport.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayBars.mjs` (new; load/validate `bars.json`)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportBuilder.mjs` (optional hook; do not hardcode campaign id)
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportRepository.mjs` (discover journal + bars; skip zero-receipt throw on Replay)
- tests: `reportRepository.test.mjs`, `evaluationArchiveReport.test.mjs`, new `replayReport.test.mjs`

**Implementation notes**

- Status vocabulary is completeness only: `scored` / `incomplete` / `operator_closed` / `not_run`.
- Case score only on `scored` (three score-eligible trials). Never write a missing Trial as 0 / 1.0.
- Cost records from bound `generator/run_report.json`: `llm_calls_total`, `llm_tokens_total` with `llm_tokens_source`; `wall_clock_ms` beside the pair; missing tokens omitted, never 0.
- `similarity_bar` pass/fail when a Case score exists, or earlier fail on contamination or Operator close; omit on `incomplete` / `not_run`.
- `cost_bar` pass/fail only when three score-eligible Cost records exist, or earlier fail when a record already exceeds / is unmeasured; omit when fewer than three and none has already failed.
- Markdown leads with the per-case official table. Existing Metrics section stays below, labeled diagnostic / not official.
- Do not implement verdict prose here. That stays on ticket 19 / `go-no-go.md`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Additive report | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayReport.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluationArchiveReport.test.mjs` | Exit 0 |
| A2 | Fail closed without `bars.json` on a v5-generator campaign | same as A1, assertion inside `replayReport.test.mjs` | Test asserts throw when `modelPolicy.generator === 'dynamic-template-v5'` and bars are missing/invalid |
| A3 | golden-backtest-v1 report unchanged | same as A1 | Zero-receipt golden fixture still throws `no reportable evaluation receipts` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Markdown order | Fixture `preliminary.md` from the Replay report test | Per-case official table first; Metrics labeled diagnostic; Operator-close case has status and no 0/1.0 Case score | `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/s5-preliminary.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Same `report` verb and `preliminary.*` tree | A1 |
| Official per-case block; pooled metrics not official | A1, E1 |
| Operator close succeeds with no Case score | A1, E1 |
| `bars.json` floors/caps/maxima; fail closed if missing on v5 | A2 |
| golden-backtest-v1 shape unchanged | A3 |

---

## After this stack

Do not start Case-gated early stop from a stage PR. When Stage 5 is closed on the integration branch:

1. Run adapter `--case BCVE-6124` against the primary output root.
2. Generate Trial 1 attempt 1 with recorded `prepare --feature BCVE-6124 --trial-id replay-BCVE-6124-t1-a1` plus `next` / `complete` / `verify`.
3. `bind` then `evaluate` that five-tuple before generating Trial 2.
4. Repeat through three score-eligible BCVE trials or an Operator close. A Similarity-bar no-go (including Operator close) stops BCFR and BCED.
5. Only then author `go-no-go.md` per ticket 19.

## First implementer slice (after plan approval)

Stage 1 only. Parent stays orchestrator. Spawn an `implementer` with this plan's Stage 1 section, TDD, and the landmines in `docs/handoffs/2026-08-17-qpo-v5-frozen-replay.md`.

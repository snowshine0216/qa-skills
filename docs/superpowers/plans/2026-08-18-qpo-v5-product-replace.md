# Plan: Production generator substitution

**Status:** Spec tickets 01–11 resolved. Stage 1 is authorized. Later stages stay behind their stage boundaries.

Canonical map: `.scratch/qpo-v5-product-replace/map.md`.
Replacement-boundary: `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md`.

## Context (required)

A live `qa-plan-orchestrator` run still always executes the Current QPO pipeline. Sequence authority is the hardcoded `run_phase` list in `skills/qa-plan-orchestrator/scripts/run.sh:652-710`. `--resume` does not pick a next phase; it re-walks that list and `decidePhaseLifecycle` (`scripts/lib/workflowState/phaseLifecycle.mjs:25-48`) skips a phase only when `task.current_phase` is already at/past that gate. Skipping 3 / 4a / 4c / 4b / 5a / 6 by advancing `current_phase` would also skip 4.5 / 5b / 7 (`isPhasePast` is a total order in `phaseOrder.mjs:33-38`).

There is no Node `parseArgs` on the live path. Operator flags live in `run.sh` (`usage()` heredoc at 10–147; pipeline `case` at 272–413; refine is a second parser at 173–189). Sticky stamps today (`task.backtest`, `task.drafting_mode`) **warn and honor the stamp**; ticket 01 **refuses** a disagreeing `--generator` / `FQPO_GENERATOR`. `--as-of` exports wipe inherited env on omit (`run.sh:480`) — copying that for `FQPO_GENERATOR` would turn omit-on-resume into `FQPO_GENERATOR=` and a usage error.

Recorded Dynamic-template-v5 lives under `benchmarks/dynamic-template-v5/` and writes `output/qa-plan-orchestrator-dynamic-template-v5/`. `prepareExperiment` (`preparation.mjs:51-79`) has no production `runDir` argument; it replaces `task.json` / `run.json` and would wipe a live run. Its default snapshot SHA is the BCIN-8194 pin. Live `runDir` is already a valid `sourceRunDir` for `buildSourceSnapshot`. Ticket 07: wrap the recorded harness; do not move pins; live writes stay in `output/qa-plan-orchestrator/<KEY>/runs/<id>/`.

Phase 4.5 reads `drafts/qa_plan_phase4b_rN.md` (or `latest_draft_phase === 'phase4b'`), not root `qa_plan_final.md`. Phase 5b currently requires a Phase 5a draft plus `foundational_readiness_<KEY>.json` plus `coverage_ledger_<KEY>.json`. Phase 7 promotes from `task.latest_draft_path` / `drafts/qa_plan_*` and writes the headered `qa_plan_final.md`. Recorded v5 draft is also named `qa_plan_final.md` — that name must not be treated as already-final.

`phaseOrderContract.test.mjs` parses `run.sh` and requires the documented SKILL.md table to match the fourteen-call order. `TRACE_PIPELINE` is length 14. Both must become generator-aware when the sequence branches.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Flag front door | New domain `scripts/lib/generator/`. Pure resolve/stamp in `generatorEnv.mjs`. Apply at `run.sh` **after** `resolve_run_dir` + frozen bind, and again on `--refine` after `loadState`. Do **not** export-wipe `FQPO_GENERATOR` when CLI is omitted. | Stamp only inside Phase 0. | High after first resume: Phase 0 is skipped on `--resume`, so disagree/unstamped would never be checked. |
| Unstamped vs first entry | First entry = `task.current_phase` is null (including a just-bound frozen run). Unstamped in-flight = `current_phase` set and `generator` absent → refuse until `--generator comprehensive` (CLI, not env-only). Never infer `simplified`. | Treat any missing `task.json` as first entry and any existing file as in-flight. | High: frozen bind writes `task.json` before the stamp and would then require `--generator comprehensive` on every frozen first run. |
| Sequence branch | Branch only in `run.sh` after Phase 2.5 (same shape as the 4c stamp gate). `comprehensive` keeps today's fourteen `run_phase` calls. `simplified` omits 3 / 4a / 4c / 4b / 5a / 6. Do not jump `current_phase`. | Teach `decidePhaseLifecycle` / `isPhasePast` to skip by index. | High: a jumped stamp makes 4.5/5b/7 skip too. |
| v5 as first-class phases | Live v5 actions are `run_phase` ids `phase_v5_analyze`, `phase_v5_draft`, `phase_v5_review`, `phase_v5_refactor`. Mechanical prepare runs inside the first v5 phase (no extra operator loop). Review/refactor stay reserved rows so a no-review run shows `not_run` (same as 4c). | Hide v5 inside one `phase_v5_generate` blob, or shell `run.mjs` outside `run_phase`. | Medium after the first dashboard: stage keys are durable in `trace.jsonl` / `cost_events.jsonl`. |
| TRACE_PIPELINE | Generator-selected reserved set from the stamp. `simplified` = `0 → 0.5 → 1 → 2 → 2.5 → v5 analyze/draft/review/refactor → 4.5 → 5b → 7`. `comprehensive` stays today's 14. | Keep 14 reserved and render skipped 3/4a/4c/4b/5a/6 as `not_run`. | Medium: ticket 02 says the dashboard pipeline **is** the simplified sequence. |
| Wrap seam | Thin production adapter under `scripts/lib/generator/` that imports recorded `dispatchNext` / `completeAction` / snapshot helpers. Additive optional `requiredFamilies` + merge-into-existing `runDir` on the recorded modules; omitted args stay the six-family BCIN-8194 pins. Translate each v5 next into a production `requests[]` spawn envelope. Never call live `verify` / `compare`. | Extract the four-call machine into `scripts/`, or `exec` `run.mjs`. | High: extract drifts the recorded harness; `exec` writes the experiment tree and a non-production manifest. |
| 5b after skipped 5a | Generator-aware 5b: previous draft is the Phase 4.5 draft; skip `assertPhase5FoundationReady` / 5a-named prompt inputs on `simplified`. Do **not** mint a fake 5a draft, fake foundation cert, or fake `coverage_ledger`. | Drop 5a-shaped files into `drafts/` and `context/`. | High: fake ledger/cert is the same class of lie as a fake sidecar (ticket 11). |
| Draft alias | After the last v5 `complete`, copy the v5 plan to `drafts/qa_plan_phase4b_r1.md` and stamp `latest_draft_path` / `latest_draft_phase: 'phase4b'`. Do not leave the only copy at root `qa_plan_final.md` (Phase 7 owns that name). | Teach 4.5 to read root `qa_plan_final.md`. | Medium: Phase 7 archives an existing root final before promoting. |
| Sidecar | `prepareExecutionContract` (Phase 7 and refine) returns null when `task.generator === 'simplified'`. | Emit a stub sidecar. | High: present-invalid is fail-closed in qa-browser-test. |

## Assumptions & open questions (required)

- Tickets 01–11 plus the replacement-boundary are the contract. This plan does not re-grill them.
- Operator docs (README / `SKILL.md` / `--help`) document flag tokens only. No Replay campaign scores, no BCVE-6124, no unsupported-rate, no scored no-go.
- Say **Dynamic-template-v5** and **Current QPO pipeline**. Tokens are `simplified` / `comprehensive`. Never “dynamic workflow” / “legacy”.
- Durable live output is the primary checkout `output/qa-plan-orchestrator/` tree. Worktree `output/` is disposable.
- Parent stays orchestrator. Each stage is one `implementer` slice after that stage is authorized. TDD is mandatory.
- Stage 1 intermediate: both tokens still execute the fourteen-stage loop until Stage 2 branches. Do not PR the integration branch to `m2021` until Stage 5 is green.
- No implementation-blocking questions remain. The 5b generator-aware skip and the v5 phase ids are the decisions to scrutinise.

## Out of scope (required)

- Retuning the matcher or v5 draft (later effort, after `simplified` is live).
- Rewriting Replay campaign scores or `go-no-go.md`.
- Minting `qpo-binding.json` or a live Lock witness.
- Deleting the Current QPO pipeline.
- Recapturing Replay cohort evidence.
- A new plan-quality campaign; golden-backtest-v1 stays Current QPO only.
- qa-browser-test rewrite.
- Implementing on `wayfinder/qpo-v5-frozen-replay`.

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/qpo-v5-product-replace` — this worktree. Stage branches are `wayfinder/qpo-v5-product-replace-s1` … `-s5`. Each is PR'd into the integration branch and closed with `/stage-done`. Do not PR the integration branch to `m2021` until the operator asks.

### Stage 1 — Flag contract and generator stamp

**Milestone:** A fresh `run.sh` invocation stamps `generator: "simplified" | "comprehensive"` on both `task.json` and `run.json` (CLI > env > `simplified`); `--resume` and `--refine` continue that stamp, refuse a disagreeing CLI or env, and refuse an unstamped in-flight/finalized run until `--generator comprehensive` once; `--help`, `SKILL.md`, and the skill README document the same tokens and never cite Replay scores.

**Branch:** `wayfinder/qpo-v5-product-replace-s1`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/generator/generatorEnv.mjs` (new, pure)
- `skills/qa-plan-orchestrator/scripts/lib/generator/applyGeneratorStamp.mjs` (new, I/O)
- `skills/qa-plan-orchestrator/scripts/test/generator/generatorEnv.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/test/generator/applyGeneratorStamp.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/run.sh` (pipeline + refine parsers + `usage()`; front-door apply after resolve + frozen bind)
- `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` and/or `scripts/lib/refine/loadRefineRoundState.mjs`
- `skills/qa-plan-orchestrator/SKILL.md` (Arguments + optional env table; **not** the 14-row phase table)
- `skills/qa-plan-orchestrator/README.md` (short flag paragraph)
- `skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs` (will fail until help/SKILL/parser agree)
- refine CLI tests if the refine parser grows `--generator` (`tests/qpo_refine.sh` / `cliMatrix.refine.test.mjs` as needed)

Do not add `generator` to `defaultTask` / `defaultRun` (byte-pin + would infer `simplified` on unstamped resume). Do not change `PHASE_ORDER`, `run_phase` order, or recorded v5.

**Implementation notes**

- Tokens: trim + lowercase; only `simplified` | `comprehensive`. Unset env (key absent) = default. Empty / whitespace / any other value = usage error exit 1. `FQPO_GENERATOR=` is not `simplified`.
- CLI present: export `FQPO_GENERATOR` and `FQPO_GENERATOR_CLI=1`. CLI omitted: leave inherited `FQPO_GENERATOR` alone (do **not** copy `--as-of` wipe).
- `resolveGeneratorToken(env)` throws on empty/unknown; returns `undefined` when key absent; otherwise the token.
- Apply rules (ticket 01 / 06):
  1. Stamp present + no live token (unset env and no CLI) → keep stamp.
  2. Stamp present + live token equals stamp → keep.
  3. Stamp present + live token disagrees → refuse (exit 1).
  4. No stamp + `current_phase` null → stamp CLI else env else `simplified` on **both** files.
  5. No stamp + `current_phase` set → refuse unless CLI is `--generator comprehensive`; then stamp `comprehensive` and continue. Env-only comprehensive is not enough. `--generator simplified` on an unstamped in-flight run is refused.
- Refine does not change a present stamp. Add `--generator` to the refine `case` or `cliOptionParity` fails and `--refine --generator comprehensive` is `Unknown option`.
- Docs: tokens, default polarity, CLI > env on a fresh run, resume/refine stamp rules. No score text. SKILL `--refine` bullet today says it accepts only `--allow-provisional-ux` and `--feature-type` — update that sentence.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Pure flag + stamp rules | `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/generatorEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/applyGeneratorStamp.test.mjs` | Exit 0 |
| A2 | Help / parser / SKILL parity | `npx vitest run skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs` | Exit 0; `--generator` in parser, help, and SKILL Arguments prose (backtick form) |
| A3 | Existing stamp/round-trip pins still green | `npx vitest run skills/qa-plan-orchestrator/scripts/test/workflowState/workflowState.stateRoundTrip.test.mjs skills/qa-plan-orchestrator/scripts/test/evidence/backtestCutoffEnv.test.mjs` | Exit 0 |
| A4 | Size gate | `wc -l skills/qa-plan-orchestrator/scripts/lib/generator/generatorEnv.mjs skills/qa-plan-orchestrator/scripts/lib/generator/applyGeneratorStamp.mjs` | Each file ≤ 200 lines |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Operator flag prose | `bash skills/qa-plan-orchestrator/scripts/run.sh --help` and the new README / SKILL Arguments bullets | Tokens `simplified` / `comprehensive` only; unset = simplified; no Replay / BCVE / unsupported-rate / no-go numbers | `docs/superpowers/plans/evidence/qpo-v5-product-replace/s1-flag-docs.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Fresh run stamps CLI > env > `simplified` on both JSON files | A1 |
| Resume/refine continue stamp; omit is fine; disagree refused | A1 |
| Unstamped in-flight/final needs `--generator comprehensive` once; never infer `simplified` | A1 |
| `--help` / SKILL / README document the same tokens and no score text | A2, E1 |
| Defaults and backtest stamps unchanged | A3 |

### Stage 2 — Generator-selected sequence

**Milestone:** `run.sh` with stamp `comprehensive` still executes the fourteen-stage Current QPO order (only 4c conditional); stamp `simplified` executes `0 → 0.5 → 1 → 2 → 2.5 →` v5 phase ids `→ 4.5 → 5b → 7` and never calls 3 / 4a / 4c / 4b / 5a / 6; `TRACE_PIPELINE` / SKILL.md phase table / `phaseOrderContract` are generator-aware; v5 phases halt `HALT_V5_GENERATE_NOT_WIRED` until Stage 3.

**Branch:** `wayfinder/qpo-v5-product-replace-s2`

**Files touched:** `run.sh` (branch after Phase 2.5), `phaseOrder.mjs`, `phasePipeline.mjs`, `phaseDispatch.mjs`, `phaseLegendNotes.mjs`, dashboard skill registry / completeness reserved set if they hardcode 14, `SKILL.md` phase table, `phaseOrderContract.test.mjs`, `phasePipeline.test.mjs`, `phaseLegend*.test.mjs`, new generator pipeline tests.

**Implementation notes**

- Read the stamp, never live env, to choose the `run_phase` list.
- Add v5 phase ids to `PHASE_TO_GATE` / simplified `PHASE_ORDER`. Keep comprehensive `PHASE_ORDER` as today's 14.
- `isPhasePast` must use the **run's** order (or a union order plus run.sh that never calls the other pipeline).
- Do not stamp `current_phase` past skipped phases.
- v5 handlers exist and fail closed with a named halt; they do not no-op into 4.5.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Order contracts | `npx vitest run skills/qa-plan-orchestrator/scripts/test/workflowState/phaseOrderContract.test.mjs skills/qa-plan-orchestrator/scripts/test/workflowState/phasePipeline.test.mjs skills/qa-plan-orchestrator/scripts/test/docs/phaseLegend.test.mjs` | Exit 0; comprehensive order unchanged; simplified omits 3/4a/4c/4b/5a/6 and includes v5 ids |
| A2 | Dispatch halt | `npx vitest run` on the new simplified-sequence / dispatch tests | Exit 0; v5 phase without wrap → `HALT_V5_GENERATE_NOT_WIRED`; comprehensive still routes 3/4a/5a/6 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | SKILL.md phase tables | Open the Phase table(s) in `skills/qa-plan-orchestrator/SKILL.md` | Two sequences named; `simplified` matches the replacement-boundary; `comprehensive` is the fourteen-stage Current QPO pipeline; no score text | `docs/superpowers/plans/evidence/qpo-v5-product-replace/s2-phase-tables.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `comprehensive` fourteen-stage order unchanged | A1 |
| `simplified` omits 3/4a/4c/4b/5a/6 and lists v5 + 4.5 + 5b + 7 | A1, E1 |
| v5 phases halt until wrap exists | A2 |

### Stage 3 — Live snapshot and v5 wrap

**Milestone:** After Phase 2.5 a `simplified` run prepares a requested-only snapshot from the live production `runDir`, dispatches v5 analyze / draft / conditional review / refactor as ordinary production `SPAWN_MANIFEST:` envelopes (one action per `--resume`), writes into that same `runDir` (not the experiment tree), and aliases the v5 plan to `drafts/qa_plan_phase4b_r1.md`. Recorded BCIN-8194 six-family prepare stays the default when optional args are omitted.

**Branch:** `wayfinder/qpo-v5-product-replace-s3`

**Files touched:** `scripts/lib/generator/` adapter modules; additive optional params on `benchmarks/ablation-v4/lib/sourceSnapshot.mjs` / `contracts.mjs` and `benchmarks/dynamic-template-v5/lib/{preparation,armExecution,analysisContract,prompts}.mjs`; matching recorded tests (old assertions stay); new adapter tests; v5 `run_phase` handlers.

**Implementation notes**

- `sourceRunDir` = live `runDir`. Compute snapshot SHA; never use the BCIN default SHA on a live key.
- Requested-only (ticket 10): jira + github always; confluence only if design was ingested; figma only if `--figma-url` / `--figma-frames-dir`; wiki miss allowed; xf **not** required at prepare. Fail closed on missing required family. No Lock witness. No auto-`comprehensive`.
- Merge bind files into the existing run (`sources/`, `source_snapshot.json`, boilerplate, `dynamic_state`). Do not replace `task.json` / `run.json`. Do not `refreshReport` with `V5_PIPELINE`.
- Translate v5 `{prompt_path, output_path}` into production `requests[].dispatch.args.{task, output_file, dispatch_receipt_path}`.
- After last `complete`, alias draft for 4.5. Do not call `verify` / `compare`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Recorded pins unchanged | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/preparation.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/run.test.mjs skills/qa-plan-orchestrator/benchmarks/ablation-v4/test/sourceSnapshot.test.mjs` | Exit 0; omitted args still require six families and the BCIN default tree |
| A2 | Live wrap | `npx vitest run` on the new generator adapter / live-snapshot tests | Exit 0; requested-only jira+github succeeds; missing jira fails; xf absent at prepare ok; writes stay in the injected production `runDir`; spawn envelope has `requests[]`; no `verify` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fixture runDir after wrap | Path printed by the Stage-3 adapter test | `drafts/qa_plan_phase4b_r1.md` present; root `qa_plan_final.md` absent or not the only copy; `task.json` still has production fields (`requested_source_families`, `generator`); no `output/qa-plan-orchestrator-dynamic-template-v5/` write | `docs/superpowers/plans/evidence/qpo-v5-product-replace/s3-wrap-tree.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Recorded six-family / BCIN pins unchanged | A1 |
| Live requested-only snapshot + production `runDir` write | A2, E1 |
| Ordinary production spawn envelopes, one action per resume | A2 |
| Draft alias for 4.5; no live verify/compare | A2, E1 |

### Stage 4 — 5b, sidecar, and Phase 7 consume

**Milestone:** A `simplified` run that already has a v5/4.5 draft can run Phase 4.5 → 5b → 7: 5b reviews the 4.5 draft without a 5a foundation cert; Phase 7 writes a headered `qa_plan_final.md` plus `latest` and does **not** emit `qa_execution_contract.json`; `comprehensive` Phase 7 / refine emission is unchanged.

**Branch:** `wayfinder/qpo-v5-product-replace-s4`

**Files touched:** `draftPathResolver.mjs` (generator-aware `previousMap`), Phase 5b spawn/post-validate foundation gate, `executionContractEmission.mjs` + refine twin, Phase 7 promotion tests, new simplified consume tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Consume + sidecar | `npx vitest run` on generator-aware 5b / `executionContractEmission` / Phase 7 promotion tests | Exit 0; `simplified` 5b does not require 5a cert or ledger; `simplified` emit is null; `comprehensive` emit unchanged; Phase 7 promotes a 5b or 4.5 draft to a headered final |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Promoted header | Fixture `qa_plan_final.md` from the Stage-4 Phase 7 test | Production metadata header present; no `qa_execution_contract.json` beside it on `simplified` | `docs/superpowers/plans/evidence/qpo-v5-product-replace/s4-final-header.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| 5b runs on the 4.5 draft without fake 5a artifacts | A1 |
| No sidecar on `simplified`; no fake sidecar | A1, E1 |
| Phase 7 headered final + `latest` | A1, E1 |

### Stage 5 — Frozen-evidence, dashboard, operator loop docs

**Milestone:** `--frozen-evidence-manifest` honors the `generator` stamp (default still `simplified`; not refused); dashboard reserved rows and wall time follow the stamp including v5 generate stages; SKILL.md operator loop still documents `run.sh` / `--resume` / `SPAWN_MANIFEST:` and does not document recorded `next` / `complete` / `verify`; golden-backtest-v1 still requires a real Current QPO `qpo-binding.json`.

**Branch:** `wayfinder/qpo-v5-product-replace-s5`

**Files touched:** frozen-evidence adapters / tests as needed, `tools/run-dashboard/skillRegistry.mjs` + completeness if not finished in S2, `SKILL.md` Orchestrator Loop, README, any plan-quality test that would append a live `simplified` run.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Frozen + dashboard + docs | `npx vitest run` on frozen-evidence stamp tests, dashboard reserved-set tests, and `cliOptionParity` | Exit 0; frozen bind does not force `comprehensive`; simplified reserved set excludes 3/4a/4c/4b/5a/6 and includes v5 stages; no `next`/`complete`/`verify` in the operator loop section |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Operator loop + dashboard legend | `SKILL.md` Orchestrator Loop; dashboard legend source / fixture render | Same `run.sh` / `--resume` loop; no recorded v5 verbs; pipeline matches the stamp; no score text | `docs/superpowers/plans/evidence/qpo-v5-product-replace/s5-operator-loop.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Frozen-evidence honors stamp; default still `simplified` | A1 |
| Dashboard reserved set = stamp sequence, including v5 generate | A1, E1 |
| Operator loop unchanged in shape; no `run.mjs` / verify / compare | A1, E1 |
| No fake `qpo-binding.json`; golden-backtest-v1 untouched | A1 |

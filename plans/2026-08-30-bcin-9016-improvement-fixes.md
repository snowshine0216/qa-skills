# Plan: BCIN-9016 qa-plan-orchestrator improvement items 1–10

Source: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9016/runs/20260830T055447Z-de51afe7/improvement_suggestions.md`

Every claim below was re-verified against that run's on-disk artifacts and the current code. **Two items do not survive as written**, and **six more have the right symptom with the wrong prescription**. The plan implements what is real and says plainly what it drops.

Run under review: `20260830T055447Z-de51afe7` (1h 48m 29s). Generator: `simplified` (v5).

## Verdict board

| # | Suggestion title | Verdict | Why |
|---|---|---|---|
| 1 | Ingest sidecar usage; fail spawn on zero Usage | **Reframe** | Sidecar ingest is real. Failing spawn on zeros is wrong on Grok. |
| 2 | Stop dual-counting v5 stages and phantom phase4b | **Valid** (root cause sharper) | Nested v5 lifecycle leak + alias stamps `phase4b_round`. |
| 3 | Skip empty BI Web pages; persist routing; auto not-applicable | **Reframe** | Empty-body skip is real. Routing already persists. Auto-flip applicability is forbidden. |
| 4 | Strip camelCase/Usage before 5b; fix recorded planContract | **Reframe** | Left-shift validators + strip Usage. Do not edit recorded `planContract.mjs`. |
| 5 | Retry confluence spaces; do not skip a blocked route | **Valid** (root cause sharper) | Probe (`spaces`) ≠ later work (`read`). Setup snapshot never rewritten. |
| 6 | Register named Grok agents; fail unknown type | **Reframe** | Named types exist for Claude/Codex. Real bugs: dual Codex v5 rows, missing dispatch receipts, `tools: []` lanes dispatched as Grok. |
| 7 | Isolate wiki promote so this run cannot fuse other features | **Reframe** | Cross-feature fuse is real. Do not key the whole promote pass on the current feature id. |
| 8 | Fix Feishu tenant_access_token before phase7 notify | **Valid** (narrow) | Token mint 400, mislabeled as send failure. Do not fail the plan run. |
| 9 | Vendor jszip so Grok worktrees can start phase0 | **Valid** (root cause sharper) | Static `jszip` import on the phase0 load graph, not a missing production dep. |
| 10 | Keep successful retries in cost_report | **Valid** | First-end-wins + reused `attempt: 1` hides later success. |

---

## Context (required)

### Confirmed exactly as reported

**Item 2 — dual v5 rows + phantom phase4b.** `cost_events.jsonl` opens both `phase_v5_analyze` (from `run.sh`) and `evidence_analysis` (from live-imported v5 `openStage` in `benchmarks/dynamic-template-v5/lib/runContext.mjs` `stageFor`). Same pair for draft/`plan_generation` and review/`conditional_review`. `task.json` has `phase4b_attempts: 0` and `generator: "simplified"`, yet `cost_report.json` has a never-started `phase4b` row with `output: 20831` / `tokens_source: estimated` — identical to `qa_plan_refactored.md.usage.json` because `aliasV5Draft` copies that file onto `drafts/qa_plan_phase4b_r1.md` and `updateLatestDraftMetadata` sets `task.phase4b_round = 1` from the filename (`draftDiscovery.mjs:17-22`). `buildStageFileMap` then estimates that alias. `aggregateEvents` injects usage-only stages with no start event (`lib/cost-tracker/index.mjs:178-182`).

**Item 5 — confluence `spaces` blocked, later `read` succeeded.** `context/runtime_setup_BCIN-9016.json` still has confluence `status: blocked`, `route_approved: false`, `blockers: "command failed"`. Phase 1 fetched page `6580633818` with `confluence read`. Probe is `confluence spaces` (`sourceCommandRegistry.mjs:34-40`); phase 1 uses `confluence read`. `runPhase0` throws `PHASE_0_BLOCKED` and does **not** print `PHASE_0_COMPLETE` — the parent skipped the halt. The setup JSON is never rewritten after a successful fetch.

**Item 8 — Feishu 400 / missing `tenant_access_token`.** `logs/phase7-r1.log` and `run.json.notification_pending` match the report. Lark SDK mints the token lazily inside `sendInteractiveCard`; HTTP 400 is the token endpoint, then destructure fails. Phase 7 swallows the error and still finalizes.

**Item 9 — first phase0 died on `jszip` in 132 ms.** Stack is `lib/xmind/archive.mjs` `import JSZip from 'jszip'`. Load graph: `runPhase.mjs` → static `phaseDispatch.mjs` → static `runSpawnPhase.mjs` → `spawnPhase1.mjs` → sibling hydration → `archive.mjs`. Phase 0 itself never uses XMind. `jszip` is already in root `package.json`; the Grok worktree had no `node_modules` on first invoke (it has them now). Phase 7 `xmindExporter.mjs` already dynamic-imports.

**Item 10 — cost_report keeps the first fail.** `cost_events.jsonl`:

| stage | first | later success |
|---|---|---|
| phase0 | 05:54:47–05:54:47 (132 ms, jszip) | 05:55:40–06:03:40 (~8 min, confluence block) |
| phase2_5 | 06:22:22 (246 ms, `HALT_ROUTING_UNCONFIRMED`) | 06:24:31–06:41:07 (**996135 ms**) |
| phase5b | 07:10:54–07:22:09 (674982 ms, camelCase halt) | 07:22:29–07:25:03 (~154 s repair) |

`aggregateEvents` keeps the earliest `end` for `(stage, attempt)` (`index.mjs:140-150`). Retries reuse `attempt: 1`. First-end-wins was intended for duplicate **closes** on resume, not fail-then-success.

### Right symptom, wrong prescription — reframed

**Item 1 — 11/16 `not_reported`.** Totals `24990` / `tokens_covered_stages: 5` / `run_usage: null` are real. Sidecars exist (`coverage_brief.json.usage.json` 913/6628, `qa_plan_final.md.usage.json` 1763/15331, `qa_plan_refactored.md.usage.json` 1534/20831, `review_findings.md.usage.json` 268/334). Zero `## Usage` tables are real.

The prescription "fail the spawn when Usage is all zeros" is **wrong on Grok**. Agents are instructed to write 0 when they cannot measure (`usageReportingInstruction.mjs`). `tokensAllZero` already drops zeros and falls through to the estimator — **if the stage is in `buildStageFileMap`**. The map still only knows Current-QPO files (`costHookBridge.mjs`). It does not list `phase_v5_*`, `phase2_5`, or `phase7` LLM artifacts, and does not auto-discover sibling `*.usage.json`. That is why the sidecars never reach the report. Phase 1 **is** mapped and shows `estimated_fallback` 3567/560 — proof the zero-Usage path already works when the map hits.

Do not sum `trace.jsonl` into `cost_report` (rejected by `plans/2026-07-26-run-trace-observability.md`). Bind tokens through the map + run-dir sidecars.

**Item 3 — 16+ minutes on empty BI Web pages.** Att-2 sha256 `e3b0c442…` is SHA-256 of the empty string; att-3 is three lines. CQL is `siteSearch ~ "bi web"` (`capabilityConfluenceQuery.mjs:99-100`). SELECT ran on titles/excerpts; export treats an empty file as `ok`; `exportResult.body != null` keeps `''` (`capabilityConfluenceSummaryResolver.mjs:45`). Most of the 16 minutes is the **capability-draft spawn** (~15 min), not summarize (~35 s).

Dropped prescriptions:

- Auto-set `capability_applicability=not-applicable` — ADR 0025, no inference. Empty Confluence is not a decision. Tavily/HTTP may still ground.
- "Persist routing so `--resume` does not re-ask" — already implemented. `resolveDecisionContext` persists at the first complete Phase 2.5 decision (`decisionContext.mjs:54-60`). The first halt is the ask-once design (`HALT_ROUTING_UNCONFIRMED` with no shard). After `--feature-type`, resume did not re-ask. Phase 7 persist is a backstop.

The operator declaration `parity-port` + `legacy_reference: "bi web"` + `required` is a **bad query** for a Library footer ticket (the later plan marks project-list/login OOS). The lane then behaved as designed on a generic search. Fix the empty-body hole; do not restore exact-title as the only lookup (removed on purpose, 2026-07-17).

**Item 4 — 11m 14s 5b halt on camelCase + leftover Usage.** 19 `phase5b_executable_steps` hits and `Draft markdown must not contain ## Usage` match `halt_phase5b.md` / `run.json` validation_history. Repair then passed. `qa_plan_final.md` lines 1–23 are two headers.

Wrong prescriptions:

- Run those validators in recorded `planContract.mjs` / accept production H1 as the v5 title. Recorded contract is SHA-pinned (`livePlanContract.test.mjs`). Production H1 + contract line coexistence is **intended** (`simplifiedConsume.test.mjs`).
- Add a banned-token list including `EndToEnd`. `EndToEnd` is a required canonical layer at indent 0 (already skipped). The halt fired because it appeared at indent ≥ 8. Golden-v1 says do not loosen `validateExecutableSteps`. 4a/4b prompts already inject banned tokens; v5 and 5b do not. A list without an early machine gate still waits for 5b.
- `GitHub/PR` vs `github`: the final plan already has `| github |`. The original v5 review blocked on `GitHub/PR` because the family regex requires the cell to be the family id. Live alias in `livePlanContract`, not recorded `planContract`.

Right fix: left-shift the **existing** validators onto v5 draft/refactor and the 4.5 write; strip trailing `## Usage` deterministically at alias/4.5; tell the 5b refactor prompt not to write Usage into the draft.

**Item 6 — named Grok agents / unknown_runtime.** Manifests do request `qa-evidence-*`, `qa-wiki-compiler`, `qa-capability-summarizer`, `qa-coverage-mapper`, etc. Dispatch-time `trace.jsonl` rows are `runtime: null`, `model_source: unknown_runtime` because Node writes the dispatched row **before** `SPAWN_MANIFEST:` and cannot attest Grok (`SUBAGENT_RUNTIME` is Copilot/Claude only). Completion receipts later stamp `runtime: grok` / `grok-4.6` / `dispatch_receipt`. Named types **are** registered for Claude/Copilot/Codex (`.claude/agents`, `.github/agents`, `.codex/agents`). There is no `.grok/agents` registry the platform reads.

Parallel v5 `analyze.manifest.json` still emits Codex `agent_name: default` from `armExecution.mjs` `llmRecord` while the orch manifest names `qa-coverage-mapper`. Two traces, one call.

`docs/reference/grok-subagent-dispatch.md` **forbids** dispatching `qa-capability-summarizer` / `qa-capability-draft-resolver` through an unconstrained Grok child (`tools: []` trust boundary). This run did exactly that.

Do not invent `.grok/agents` unless the platform loads them. Do not fail every unknown type at Node level against `.github/agents`. Write the parent receipt at spawn start; fold dashboards on completed+receipt; stop the v5 Codex dual-write; honor the `tools: []` exception.

**Item 7 — 9122 fused into 8194 during a 9016 run.** Log line is verbatim. `refreshAndPromoteKnowledge` runs a **global** `runPromotePass` (`knowledgeRefresh.mjs`); `featureId` is unused. Selector fuses on ≥1 shared tag (`promoteCandidateSelector.mjs:43-68`). Capability-matrix drafts are already skipped; ordinary operational articles with stock tags (`library`, `report`, `authoring`, …) are not. Compile-time merge is stricter (≥2 tags **and** title Jaccard ≥ 0.4).

Wiki retrieval then found nothing: query bag is only feature key + Jira summary + Confluence **title** (`wikiHelpers.mjs:23-36`); `productionOnly: true` rejects drafts (`status_ineligible`); generic `library`/`grid` fail the distinctive-term gate. The 9016 article was compiled at 07:39, after phase 0.

Dropped prescriptions:

- Gate `_promote` on the current feature id — novel flips of unrelated drafts are intentional KB hygiene.
- Index capability-matrix **drafts** as phase-0 wiki sources — they are consumed through the capability lane; `productionOnly` is the trust boundary.

Right fix: refuse fuse when slug/source feature keys differ; raise promote pairing to match `mergeDetector`; optionally add distinctive tokens from Jira/Confluence **body** to the query bag (separate, smaller win).

### Premise wrong — drop

**Item 1's "fail the spawn when Usage is all zeros."** Would halt every Grok LLM stage. Zeros are the documented "I cannot measure" signal. Estimator + sidecar ingest is the contract.

**Item 3's "persist routing so resume does not re-ask" and "mark not-applicable when pages are empty."** Already persisted; auto-flip is forbidden.

**Item 4's "fix recorded planContract so the production H1 counts."** SHA-pinned recorded contract; dual title is tested as intended. Optional product change: strip the contract line **at Phase 7** when prepending the production header — that is a live finalizer change, not a recorded-contract change, and it needs an explicit product yes.

**Item 6's "register Grok project roles so spawn does not fall back" as the primary fix.** Dispatch already passed `agentName`. The zeros and `unknown_runtime` are attestation/usage, not a missing role file.

**Item 9's "lazy-load xmind only in phase7."** Phase 1 sibling hydration still needs it. Phase 7 is already lazy. Dynamic-import `jszip` in `archive.mjs` and keep sibling hydration off the phase0 graph.

---

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Fail-then-success on the same `(stage, attempt)` | Aggregator prefers later `close` over earlier `fail`; keep first-end-wins only among the same terminal lifecycle | Bump attempt on every reopen-after-fail | Low if we only change `aggregateEvents`; high if we also change `resolveLifecycleAttempt` (every fixture's attempt numbers) |
| Nested v5 cost rows on live simplified runs | Skip `openStage`/`closeStage` when `skipReportRefresh` is set (production lifecycle stays with `run.sh`) | Remap nested names onto `phase_v5_*` and merge | Low; standalone v5 benchmark still owns `evidence_analysis` when the flag is off |
| Alias `drafts/qa_plan_phase4b_r1.md` | Keep the path for Phase 4.5, but do **not** set `phase4b_round` | Teach Phase 4.5 to read root `qa_plan_final.md` | High — v5 product-replace plan explicitly rejected that |
| Wiki promote during phase 0 | Keep global novel-flip; refuse **fuse** when feature keys differ | Disable auto-promote by default (`STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`) | Low env flip, but pending drafts rot |
| Empty capability Confluence bodies | Treat whitespace-only export as non-grounding; skip SUMMARIZE/draft for those pages; continue Tavily/HTTP | Auto `not-applicable` | High — reintroduces inference |
| Dual title in `qa_plan_final.md` | Keep for this plan (recorded contract + Phase 7 header) | Strip `Feature QA Plan (KEY)` + leftover Field/Value table at finalize | Medium — `simplifiedConsume.test.mjs` currently requires both |
| Grok `tools: []` capability lanes | Fail closed (or hardened runtime) rather than unconstrained Grok child | Register them as Grok roles that inherit parent tools | High — ADR 0025 trust boundary |
| Feishu mint failure | Classify `AUTH_FAILURE`, keep `notification_pending`, do **not** fail the plan | Fail closed at phase 0 if Feishu is configured | Medium — a chat outage would block planning |

## Assumptions & open questions (required)

- Assumed the user wants a **code fix plan** for qa-plan-orchestrator, not a re-run of BCIN-9016.
- Assumed we will not change recorded v5 `planContract.mjs` / boilerplate SHA.
- Assumed Grok still has no harness token counters, so estimated sidecars remain the measurement.
- Open: should Phase 7 emit a single production header (drop the contract line)? Default in this plan: **no**, unless product asks.
- Open: should wiki query bag include Jira/Confluence **body** tokens (`last updated`, `executionTime`)? Default: **yes, as a small additive** in Stage 3, behind tests that those tokens actually move ranking.
- Open: Grok worktree `npm ci` is an operator/platform concern. This plan makes phase0 load without `jszip`; it does not vendor `node_modules`.

## Out of scope (required)

- Re-running BCIN-9016 or rewriting its QA plan.
- Billing-grade token accounting / folding `trace.jsonl` into `cost_report.totals`.
- Restoring exact-title as the only capability Confluence lookup.
- Loosening `validateExecutableSteps` for `EndToEnd` / `XSS` / OOS notes at indent ≥ 8.
- Inventing `.grok/agents` files the platform does not load.
- Changing Feishu app credentials (env, not code). Operator still has to mint a real `tenant_access_token`.
- Vendoring `node_modules` into git.

---

## Stages

**Integration branch:** `fix/bcin-9016-improvement-clusters` — long-lived; stage sub-branches `…-s1` … `…-s5`.

Item map: 1+2+10+phase7-usage → S1; 9+5 → S2; 7+3 → S3; 4 → S4; 8+6 → S5.

### Stage 1 — Cost report tells the truth on simplified + retry

**Milestone:** A fixture with fail-then-success, live v5, and an aliased `qa_plan_phase4b_r1.md` produces one cost row per real spawn, binds `*.usage.json` to `phase_v5_*`, hides the phantom phase4b row, and shows the successful retry's duration.

**Branch:** `fix/bcin-9016-improvement-clusters-s1`

**Files touched:**
- `lib/cost-tracker/index.mjs` + `lib/cost-tracker/tests/index.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cost/costHookBridge.mjs` + `scripts/test/cost/costHookBridge.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/armExecution.mjs` (skip nested `openStage`/`closeStage` when `skipReportRefresh`)
- `skills/qa-plan-orchestrator/scripts/lib/generator/aliasV5Draft.mjs` + `scripts/lib/workflowState/draftDiscovery.mjs` (alias must not set `phase4b_round`)
- `skills/qa-plan-orchestrator/scripts/lib/spawn/usageSidecars.mjs` / `spawnAgents.mjs` (lift `ensureUsageSidecar` off the `phase4a`-only special case)
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7Finalization.mjs` (stop stamping `nonllm` over classifier/wiki; map those artifacts)

**TDD (red first):**
1. `aggregateEvents`: fail then close on the same `(stage, attempt)` prefers the close duration and drops `status: error`. Duplicate closes still keep the first close.
2. `buildStageFileMap({ generator: 'simplified' })` maps `phase_v5_analyze` → `coverage_brief.json.usage.json` (and draft/review/refactor siblings). Does **not** map `evidence_analysis` / `plan_generation` / `conditional_review`.
3. Usage-only injection: only for stage keys containing `::` (sub-agent) or stages that already have a start event. Alias file present + `phase4b_round` unset → no phantom `phase4b` row.
4. `aliasV5Draft` leaves `phase4b_round` at 0 while `latest_draft_path` is the alias.
5. Live `dispatchNext` with `skipReportRefresh: true` does not append nested stage events.
6. Phase 7 with classifier + wiki-compile sidecars reports those tokens; skipped compile still `n/a`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Cost-tracker unit tests | `npx vitest run lib/cost-tracker/tests/index.test.mjs lib/cost-tracker/tests/usageParser.test.mjs` | exit 0 |
| A2 | Stage-map + alias + hook | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cost/costHookBridge.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/` | exit 0, new cases pass |
| A3 | Replay this run's events | small fixture built from the three fail-then-success pairs in this run's `cost_events.jsonl` | report duration for phase2_5 is ~996s not 246ms; no `phase4b` row with `started_at: null` |

**Verification — eyeball**

| # | What to look at | How to get there | What "good" looks like | Evidence |
|---|---|---|---|---|
| E1 | Fixture `cost_report.md` | After A3 | One row per v5 action; token source `estimated` from sidecar; no nested aliases in the table | `output/verification/bcin-9016-s1/cost_report.md` |

**Coverage map:** items 1 (ingest), 2, 10, item 8's phase7 usage, item 7's missing promote tokens *if* a run-dir sidecar is written (promote file lives outside `runDir` — Stage 1 writes `.staging/llm/<call_id>.usage.json` from `classifyTokens` and maps it under phase0; otherwise leave promote tokens to Stage 3).

### Stage 2 — Phase 0 can start and the confluence probe matches later work

**Milestone:** `node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` loads with `jszip` missing from `node_modules`. A seed-page confluence probe uses the same resolver as `confluence read`. After a successful phase 1 fetch, `runtime_setup_*.json` is not left `blocked`.

**Branch:** `fix/bcin-9016-improvement-clusters-s2`

**Files touched:**
- `lib/xmind/archive.mjs` — dynamic `import('jszip')` inside `loadZip`
- `skills/qa-plan-orchestrator/scripts/lib/sibling/attachmentHydration.mjs` — import limits from `lib/xmind/limits.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDispatch.mjs` or sibling `confluenceDeps.mjs` — do not static-import the convert path from phase0
- `skills/qa-plan-orchestrator/scripts/lib/runtimeSetup/sourceCommandRegistry.mjs` — probe `info`/`read` of seed page id when present; record `error.code` (`ENOENT` vs CLI stderr)
- `skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs` + phase 1 post-success — rewrite the confluence setup row after a successful artifact

**TDD:**
1. `archive.mjs` loads without resolving `jszip` until `loadZip` runs (subprocess or mock).
2. `runPhase.mjs` / phase0 dispatch can be imported when `node_modules/jszip` is absent.
3. Probe with `seed_confluence_url` calls `read`/`info` of that id, not `spaces`.
4. ENOENT is `blockers: "binary not found"`, not `"command failed"` pretending to be auth.
5. Successful `context/confluence_design_*.md` flips the setup row to `pass` / `route_approved: true`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | XMind + runtime-setup tests | `npx vitest run lib/xmind/tests/archive.test.mjs skills/qa-plan-orchestrator/scripts/test/runtimeSetup/runtimeEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/phase0/` | exit 0 |
| A2 | Phase0 import without jszip | test that stubs `node_modules/jszip` absence (or runs `node --input-type=module` import of `runPhase.mjs` with module path blocked) | exit 0, no `ERR_MODULE_NOT_FOUND` |

**Eyeball:** a cold Grok worktree `run.sh phase0` log starts with wiki/runtime work, not a 132 ms jszip stack.

**Coverage map:** items 9, 5.

### Stage 3 — Wiki fuse cannot cross feature keys; empty capability pages do not mint a matrix

**Milestone:** A 9122 operational draft cannot fuse into an 8194 article. Whitespace-only Confluence exports never reach SUMMARIZE/draft. Applicability is unchanged.

**Branch:** `fix/bcin-9016-improvement-clusters-s3`

**Files touched:**
- `skills/strategy-knowledge/scripts/lib/promote/promoteCandidateSelector.mjs` + tests
- `skills/qa-plan-orchestrator/scripts/lib/capability/capabilityConfluencePageExport.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/capability/capabilityConfluenceSummaryResolver.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/capability/capabilityConfluenceSummarizer.mjs` (SELECT prompt: prefer exact title; skip empty/boilerplate excerpts)
- Optional: `skills/qa-plan-orchestrator/scripts/lib/knowledge/wikiHelpers.mjs` — add distinctive tokens from Jira summary / Confluence title already present; do **not** pull full bodies unless tests show a ranking win

**TDD:**
1. `selectPromotionTarget`: draft slug/source `BCIN-9122` vs reviewed `BCIN-8194` → `null` even with overlapping tags. Novel flip still returns `{ draft, target: null }`.
2. Shared generic tags only (`library`, `report`) do not fuse; require `mergeDetector`-class pairing (≥2 non-generic tags **or** title Jaccard ≥ 0.4 **and** same feature key).
3. `exportSelectedCandidates`: `body.trim() === ''` is not pushed to `pages`; sha256 empty is not `ok` grounding.
4. All selected bodies empty → no SUMMARIZE spawn, fetch continues to Tavily/HTTP, no capability-draft spawn from Confluence-only emptiness.
5. Applicability stays `required` on that path.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Promote selector | `npx vitest run skills/strategy-knowledge/scripts/test/promote/` | 9122↛8194 case fails the fuse |
| A2 | Capability empty body | `npx vitest run skills/qa-plan-orchestrator/scripts/test/capability/` | empty export does not call summarize |

**Eyeball:** phase0 log of an unrelated feature does not contain `Promoted draft '…-BCIN-9122' into reviewed '…-BCIN-8194'`.

**Coverage map:** items 7, 3.

### Stage 4 — Executable-steps and Usage fail before the 11-minute 5b refactor

**Milestone:** A v5 draft that contains `## Usage` and indent-≥8 `EndToEnd` fails at v5 evaluate / alias / 4.5, so 5b never starts. Alias/4.5 strip Usage even if the agent writes it. Recorded `planContract.mjs` is byte-unchanged.

**Branch:** `fix/bcin-9016-improvement-clusters-s4`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/armEvaluation.mjs` (call existing `validateExecutableSteps` + `validateNoDraftUsageSection` after `validateDynamicPlan`)
- `skills/qa-plan-orchestrator/scripts/lib/generator/aliasV5Draft.mjs` — strip trailing `## Usage`
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` / `finalizeXfAuditDraft` — same strip + validate
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/refactorAgentBuilder.mjs` — Usage belongs in the phase **output summary**, not `output_draft_path`
- Optional live alias: `scripts/lib/generator/livePlanContract.mjs` accept `GitHub/PR` as `github`

**TDD:**
1. v5 `evaluateOutput` fails a fixture plan that is contract-valid but has `## Usage` or indent-12 `EndToEnd`.
2. `aliasV5Draft` of a body ending in Usage writes an alias without that section.
3. 5b refactor prompt text forbids Usage inside the draft file.
4. `livePlanContract.test.mjs` SHA pin of recorded `planContract.mjs` still matches.
5. `simplifiedConsume.test.mjs` still sees production H1 (no recorded-contract change).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Validators + v5 evaluate + alias | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewContracts/executableStepsContract.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/ skills/qa-plan-orchestrator/scripts/test/generator/simplifiedPhase45Consume.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/livePlanContract.test.mjs` | exit 0 |
| A2 | Recorded contract pin | same livePlanContract test | SHA unchanged |

**Eyeball:** a doomed draft never reaches `halt_phase5b.md` with `refactor-repair-required` for Usage/camelCase that v5 already knew.

**Coverage map:** item 4.

### Stage 5 — Feishu auth vs send; Grok dispatch folding

**Milestone:** A 400 from the tenant-token endpoint is `AUTH_FAILURE` in `notification_pending`, not a generic send failure. Live v5 no longer writes Codex `agent_name: default` rows alongside the orch Grok spawn. Capability `tools: []` lanes are not dispatched as unconstrained Grok children.

**Branch:** `fix/bcin-9016-improvement-clusters-s5`

**Files touched:**
- `lib/feishu/client.mjs` + `lib/feishu/client.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7Finalization.mjs` (keep pending; classify)
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/armExecution.mjs` `llmRecord` (do not emit Codex default when orch already traces the spawn)
- Grok dispatch docs + parent receipt-at-spawn (documentation / SKILL note; Node cannot attest Grok before pause)
- Capability spawn path: honor `grok-subagent-dispatch.md` exception

**TDD:**
1. Mock token endpoint 400 → `type: 'AUTH_FAILURE'`; mock `im.message.create` 400 with a token present → `SEND_FAILURE`.
2. Phase 7 catch stores that type on `notification_pending`.
3. Live v5 completeAction/dispatchNext does not append `runtime: "codex"` / `agent_name: "default"` when `skipReportRefresh` is set.
4. Capability summarizer/draft-resolver dispatch records the hardened-runtime requirement (fail if the parent would use unconstrained Grok).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Feishu + phase7 notify | `npx vitest run lib/feishu/client.test.mjs skills/qa-plan-orchestrator/scripts/test/notify/` | AUTH vs SEND split |
| A2 | v5 harness dual-write | v5 armExecution / run-trace tests | no Codex default row on live wrap |

**Eyeball:** `run.json.notification_pending.error` names auth, not destructure. Dashboard folds on `dispatch_receipt`, not the dispatched `unknown_runtime` line.

**Coverage map:** items 8, 6.

---

## Dropped (do not implement)

| Drop | Why |
|---|---|
| Fail spawn on all-zero `## Usage` | Grok cannot measure; zeros are the documented signal; estimator already exists |
| Auto `capability_applicability=not-applicable` on empty pages | ADR 0025 no inference |
| Persist routing shard (as a new feature) | Already persists at first complete Phase 2.5 decision |
| Edit recorded `planContract.mjs` so production H1 counts | SHA-pinned; dual title is intended |
| Banned-token list that includes `EndToEnd` | Canonical layer name; indent 0 already skipped |
| Loosen executable-steps for OOS notes | Contradicts golden-v1 |
| Gate all wiki promote on the current feature id | Novel flips are hygiene; fix fuse pairing instead |
| Index capability-matrix drafts in phase0 wiki | `productionOnly` trust boundary; capability lane owns them |
| Register `.grok/agents` as the primary fix | Platform does not load them; dispatch already passed `agentName` |
| Sum `trace.jsonl` into `cost_report` | Two oracles; rejected by run-trace observability plan |
| Lazy-load XMind only in phase 7 | Phase 1 sibling hydration still needs it |
| Fail the whole QPO run when Feishu mint fails | Plan still completed; keep `notification_pending` |
| Vendor `node_modules` / `jszip` into git | Dynamic import + worktree `npm ci` |

---

## Suggested implementation order

S1 (cost truth) unblocks every later eyeball of "did this save time." S2 unblocks Grok cold start. S3/S4 are the two largest wall-clock wins on this run (~16 min empty capability draft, ~11 min doomed 5b). S5 is reliability/observability.

Do not start S1 until this plan is approved. Decisions in the table above are the review surface.

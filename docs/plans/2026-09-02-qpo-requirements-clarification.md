# Plan: QPO requirements clarification

**Status:** Spec tickets 01–08 resolved. Operator authorized Stage 1 on 2026-09-02. Implementation worktree: `/Users/xuyin/.codex/worktrees/qpo-clarification/qa-skills` on `wayfinder/qpo-requirements-clarification-s1`. Do not implement on `research/qpo-clarification-insertion-seams`.

Canonical map: [`.scratch/qpo-requirements-clarification/map.md`](../../.scratch/qpo-requirements-clarification/map.md).
Decision note: [`.scratch/qpo-requirements-clarification/research/08-what-proves-the-clarification-system-is-general-and-creditable.md`](../../.scratch/qpo-requirements-clarification/research/08-what-proves-the-clarification-system-is-general-and-creditable.md).

## Context (required)

`qa-plan-orchestrator` can publish `qa_plan_final.md`, `qa_automation_requirements.json`, and `qa_execution_contract.json` while a testable requirement is still semantically open. Observation becomes an expected result; presence-only “still shows” text ships as an oracle; in-menu surfaces (authoring on BCIN-9016) drop without an applicability decision. Downstream consumers fail closed on a *present invalid* sidecar and fall back when the sidecar is *absent*, so absence cannot mean both modern failure and legacy compatibility ([ticket 02](../../.scratch/qpo-requirements-clarification/research/02-where-does-qpo-authority-cross-into-consumers.md)).

Tickets 01–07 already locked the contract: one post-Phase-2.5 gate before the generator split; Refine after spine refresh and before dispositions; one `qa-clarification/v1` packet; live ingest not freeze; deterministic expected projection; always-emitted `qa_clarification_closure.json`; consumers fail closed unless `--legacy-plan` / `QA_CLARIFICATION_LEGACY=1` permits **absence**. Ticket 08 locked how that contract is proved.

Today’s insertion hole is literal. Both generators share Phases 0–2.5, then `run.sh` branches (`skills/qa-plan-orchestrator/scripts/run.sh:749-771`). `PHASE_ORDER_SIMPLIFIED` / `PHASE_ORDER_COMPREHENSIVE` have no clarification row (`phaseOrder.mjs:7-39`). `PHASE_TO_GATE` ends 2.5 then v5/3 (`phasePipeline.mjs:19-38`). Refine obtains dispositions immediately after `resolveRefineSpine` (`refine/assembleRefinedPlan.mjs`). Phase 7 prepares sidecars then writes (`final/phase7PlanPromotion.mjs`); Refine’s analogue is `commitRefinedRound.mjs`. Browser init copies only the execution sidecar (`qa-browser-test/scripts/lib/pipeline/initScaffold.mjs:21-29`). WDIO falls back to the E2E table when the automation sidecar is absent (`qa-wdio-author/scripts/lib/inputs/confirmInputs.mjs`).

`ASK_MARKERS` has no `HALT_CLARIFICATION_UNRESOLVED` (`lib/run-trace/operatorHalt.mjs:1-6`). Exit 5 is Feature decision; exit 8 is collapse. Clarification is exit **9**.

`PHASE_ORDER_UNION` slices comprehensive `[0, 5]` as the shared prefix (`phaseOrder.mjs:45-48`). Inserting a phase after 2.5 rewrites those indices.

Load-bearing sources (do not re-grill):

| Fact | Home |
|---|---|
| Insertion seams | [ticket 01](../../.scratch/qpo-requirements-clarification/research/01-where-does-clarification-enter-every-qpo-path.md) |
| Consumer authority | [ticket 02](../../.scratch/qpo-requirements-clarification/research/02-where-does-qpo-authority-cross-into-consumers.md) |
| Ambiguity kinds + properties | [ticket 03](../../.scratch/qpo-requirements-clarification/research/03-what-ambiguities-block-credited-planning.md) |
| Packet / identity / status | [ticket 04](../../.scratch/qpo-requirements-clarification/research/04-what-is-the-clarification-question-and-decision-contract.md) |
| Workbook layout | [ticket 05](../../.scratch/qpo-requirements-clarification/research/05-what-should-the-clarification-workbook-look-like.md), prototype `.scratch/qpo-requirements-clarification/prototypes/clarification-workbook-v1.xlsx` |
| Halt / live ingest | [ticket 06](../../.scratch/qpo-requirements-clarification/research/06-how-does-the-asynchronous-workbook-round-trip-resume-safely.md) |
| Projection, overlay, closure, consumers | [ticket 07](../../.scratch/qpo-requirements-clarification/research/07-how-do-answers-become-binding-plan-and-consumer-authority.md) |
| Suites, gates, families, stages | [ticket 08](../../.scratch/qpo-requirements-clarification/research/08-what-proves-the-clarification-system-is-general-and-creditable.md) |
| Skill layout | [`docs/agents/skill-layout.md`](../agents/skill-layout.md) |

Parent stays orchestrator. Each authorized stage is one `implementer` slice (TDD). On Grok the child inherits this session’s model and thinking effort. Modules < 200 lines; functions < 50; no shared mutable state.

## Decisions likely to change (required)

Grilled product contracts (tickets 01–08) are **not** in this table. These are the implementation choices a reviewer should push on.

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Proof split | New `benchmarks/requirements-clarification/` with always-on contract eval + later `campaigns/recall-v1/`. | Fold into `plan-quality/golden-backtest-v1` | High after the first scored campaign: two scoring identities in one harness |
| Workbook I/O | Node `exceljs` (already in `package.json`) projecting the packet. Prototype Python remains the layout look-alike, not production. | Shell out to the prototype `build_clarification_workbook.py` | Medium: two runtimes in the live gate |
| Analyzer in tests | `TEST_SPAWN_OUTPUT_MODE=materialize` supplies candidate claims for Stages 1–5. Validator/ingest/renderer/consumers are real. | Live LLM in every pipeline test | High: Stages 1–5 wait on Stage 6 variance |
| Phase id | `phase_clarification` as both dispatch and gate, immediately after 2.5, both generators. Rewrite `PHASE_ORDER_UNION` slices. | `phase_2_6` or skip-by-index in `isPhasePast` | High after the first dashboard: stage keys are durable in `trace.jsonl` / `cost_events.jsonl` |
| In-flight past the gate | Lifecycle may skip derivation; pre-publication closure always runs; unclosed claims re-open the clarification halt. Not consumer `--legacy-plan`. | Treat in-flight as legacy | High: silently publishes unresolved modern output |
| Consumer tests | Each consumer skill owns fail-closed tests; shared fixtures under the QPO benchmark `fixtures/published/`. | All consumer cases inside the QPO skill | Medium: QPO tests would import browser/WDIO internals |
| Enhancement recall key | Capture in Stage 6 under the selection rule (real `enhancement`, not 9016-adjacent). | Invent a key now | Low: no production code names it |
| Integration branch | `wayfinder/qpo-requirements-clarification` with `-s1`…`-s6`. Planning stays on `research/qpo-clarification-insertion-seams`. | Implement on the research branch | High: map artifacts mix with production stages |

## Assumptions & open questions (required)

- Tickets 01–08 plus `CONTEXT.md` terms are the contract. This plan does not re-grill them.
- Operator captures Stage 6 frozen inputs (including the enhancement case and BCIN-9016 pre-defect snapshot) under the benchmark README’s allowlist. Stages 1–5 are green from synthetic fixtures + materialize; they do not require live Jira.
- `exceljs` stays the workbook writer; LibreOffice recalc is eyeball-only (`python3 ~/.agents/skills/xlsx/scripts/recalc.py`), never live-controlled Excel.
- Durable live output is the primary checkout `output/qa-plan-orchestrator/` tree. Worktree `output/` is disposable.
- No implementation-blocking questions remain. The UNION slice rewrite, in-flight re-open, and materialize seam are the decisions to scrutinise.

## Out of scope (required)

- Implementing on `research/qpo-clarification-insertion-seams`, `main`, `m2021`, or `wayfinder/qpo-v5-product-replace`.
- Deciding BCIN-9016 / BCFR-6193 / BCIN-9746 / BCIN-9707 timestamp semantics.
- Product-specific Last Updated / BI Web / authoring rules in `scripts/lib/`.
- Feishu/Teams halt delivery (map fog).
- Operational budgets for ambiguity analysis (map fog).
- Live-control of Microsoft Excel.
- Writing requirement decisions back to Jira/Confluence.
- Executing browser tests or authoring WDIO suites as part of this enhancement.
- Treating `[PROVISIONAL]` executable scenarios as closure.
- Replacing Feature decision (ask-once) or the parity-map with clarification decisions.

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/qpo-requirements-clarification` — a new worktree; not this research checkout. Stage branches are `wayfinder/qpo-requirements-clarification-s1` … `-s6`. Each is PR’d into the integration branch and closed with `/stage-done`. Do not PR the integration branch to `m2021` until Stage 6 is green and the operator asks.

Shipped contract families grow only in the stage that implements them. `caseValidation`’s `SHIPPED_FAMILIES` is updated in that same PR. Vacuous `pending` rows are forbidden.

Eyeball artifacts land under `docs/handoffs/evidence/qpo-clarification/s<N>/`.

### Stage 1 — Packet, validator, contract harness

**Milestone:** `npm run eval:clarification` scores families `clear-source-closed`, `requirement-gap-core` (including the still-shows fixture), `contradictory-evidence`, `observation-cannot-close`, `extra-implication`, `in-menu-applicability`, `non-blocking-kinds`, and `unconfirmed-provisional` at 100% against synthetic packets; production `scripts/lib/clarification/` validates those packets with no `run.sh` insertion; `scripts/lib/` still has zero forbidden-token hits.

**Branch:** `wayfinder/qpo-requirements-clarification-s1`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/clarification/` (new domain: packet schema, identity/`question_id`/`claim_key`, merge, status, five-kind filter, implication gating)
- `skills/qa-plan-orchestrator/scripts/test/clarification/` (mirrored)
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/` (`README.md`, `cases.json`, `lib/caseValidation.mjs`, `lib/evaluate.mjs`, `lib/reportFormat.mjs`, `run-eval.mjs`, `test/`)
- `package.json` (`eval:clarification`)
- `skills/qa-plan-orchestrator/scripts/test/skillGovernance/forbidden-tokens.txt` (only if a leak appears)
- `skills/qa-plan-orchestrator/scripts/test/skillGovernance/noFeatureCoupling.test.mjs` (unchanged unless the token list grows)

Do not edit `run.sh`, `phaseOrder.mjs`, Refine, Phase 7, or either consumer.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Domain unit tests | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification` | Exit 0 |
| A2 | Contract suite Stage-1 families | `npm run eval:clarification` | Exit 0; printed table 100% on the eight Stage-1 families; `reports/report.json` `silentMisdecision` 0 |
| A3 | Case validation pins | `npx vitest run skills/qa-plan-orchestrator/benchmarks/requirements-clarification/test` | Exit 0; `SHIPPED_FAMILIES` is exactly the eight Stage-1 ids; dropping `requirement-gap-core` or the still-shows case fails validation |
| A4 | Forbidden tokens | `npx vitest run skills/qa-plan-orchestrator/scripts/test/skillGovernance/noFeatureCoupling.test.mjs` | Exit 0; 0 hits in `scripts/lib/` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Eval report | `npm run eval:clarification` then open `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/reports/report.md` | Family table all green; only `requirement_gap` / `contradictory_evidence` appear as asked kinds; still-shows is a gap not a closed oracle | `docs/handoffs/evidence/qpo-clarification/s1/report.md` |
| E2 | Synthetic packet sample | The still-shows fixture in `cases.json` plus its emitted packet in the report’s per-case detail | Claim identity is `claim_key`+property; no Last Updated / BI Web / BCIN-9016 tokens | `docs/handoffs/evidence/qpo-clarification/s1/still-shows-packet.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Stage-1 families score 100% on synthetic packets | A2, A3, E1 |
| Still-shows is an `expected_transition` gap | A3, E2 |
| Observation cannot close | A1, A2 |
| Uncited extras are dropped | A1, A2 |
| No `run.sh` insertion yet | A1 (no phaseOrder test change); review of the stage diff |
| Production lib stays generic | A4, E2 |

### Stage 2 — Workbook and inline ingest

**Milestone:** One asked item projects inline with no `.xlsx`; two or more write one create-once workbook under `clarification/rounds/<packet_sha256>/`; ingest matches by `question_id`, stamps the audit envelope, refuses tamper/wrong-round/schema mismatch without overwriting the original bytes, and never publishes the three executable artifacts.

**Branch:** `wayfinder/qpo-requirements-clarification-s2`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/clarification/` (workbook projection, ingest, round files, inline projection, exclusive `ingest.provenance.json`)
- `skills/qa-plan-orchestrator/scripts/test/clarification/`
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/cases.json` (add Stage-2 families)
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/lib/caseValidation.mjs` (`SHIPPED_FAMILIES` grows)
- prototype layout remains the look-alike; do not live-control Excel

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Ingest / projection unit tests | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification` | Exit 0 |
| A2 | Contract suite through Stage-2 families | `npm run eval:clarification` | Exit 0; Stage-1 families still 100%; new families `inline-one`, `workbook-many`, `partial-open`, `unknown-reject-invalid`, `vacated-sibling`, `stale-rearm`, `tamper-wrong-round` at 100% |
| A3 | Original-bytes pin | included in A1 | Tamper case: ingest throws; `clarification-workbook.xlsx` sha256 unchanged; `clarification-packet.json` sha256 unchanged |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Workbook layout | Build the two-item fixture workbook, `python3 ~/.agents/skills/xlsx/scripts/recalc.py <xlsx>`, export PDF via LibreOffice | Questions is Choice + Status + Cue; Other/Reject extras on QuestionDetail; `_Machine!packet_sha256` present; headers not truncated | `docs/handoffs/evidence/qpo-clarification/s2/workbook.pdf` |
| E2 | Halt markdown naming | Fixture halt file from the two-item case | Names the original packet path and the original workbook path; `HALT_CLARIFICATION_UNRESOLVED`; no sequential chat instructions | `docs/handoffs/evidence/qpo-clarification/s2/halt.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Inline vs one workbook by asked-item count | A2, E1, E2 |
| Create-once round identity is packet digest | A1, A2 |
| Tamper/wrong-round refuse and original untouched | A3 |
| Unknown/reject/invalid/partial do not close | A2 |
| Vacate is same-`claim_key` only | A1, A2 |
| Stage-1 families still green | A2 |

### Stage 3 — Authoring and Refine gates

**Milestone:** Both generator orders run `phase_clarification` immediately after `phase_2_5_coverage_spine`; Refine runs the same semantic gate after spine refresh and before dispositions; unresolved blockers exit 9 with `HALT_CLARIFICATION_UNRESOLVED` and `NEXT_ACTION` fill-then-`--resume`/`--refine`; recapture-then-ingest is live; recapture failure restores and does not ingest; `--reask-clarification` re-opens named ids; accepted applicability overlays the live spine. No executable publication yet.

**Branch:** `wayfinder/qpo-requirements-clarification-s3`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/phaseOrder.mjs` (insert gate; **rewrite UNION slices**)
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/phasePipeline.mjs` (`PHASE_TO_GATE`, `TRACE_PIPELINE`)
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDispatch.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/phaseHaltPersistence.mjs`
- `skills/qa-plan-orchestrator/scripts/run.sh` (common `run_phase phase_clarification` after 2.5, before generator branch)
- `skills/qa-plan-orchestrator/scripts/lib/clarification/` (phase driver, overlay, reask)
- `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` and `scripts/lib/refine/assembleRefinedPlan.mjs` (gate before dispositions)
- `lib/run-trace/operatorHalt.mjs` (add `HALT_CLARIFICATION_UNRESOLVED`)
- `skills/qa-plan-orchestrator/SKILL.md` (phase tables + `--reask-clarification` + `--clarification-workbook`)
- `skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/workflowState/phaseOrderContract.test.mjs` and related lifecycle tests
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/` (Stage-3 families)

Do not emit `qa_clarification_closure.json`, automation v2, or execution v4 yet.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Phase-order contract | `npx vitest run skills/qa-plan-orchestrator/scripts/test/workflowState` | Exit 0; both orders contain `phase_clarification` immediately after `phase_2_5_coverage_spine`; UNION still treats v5 as past for 4.5/5b/7 |
| A2 | Halt + overlay + reask | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification skills/qa-plan-orchestrator/scripts/test/refine` | Exit 0; exit-code 9 fixture; recapture-fail restore; overlay writes live spine `status`; unknown reask id refuses |
| A3 | CLI / help / SKILL parity | `npx vitest run skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs` | Exit 0; `--reask-clarification` and `--clarification-workbook` in parser, help, and SKILL Arguments |
| A4 | Contract suite through Stage-3 families | `npm run eval:clarification` | Exit 0; added `recapture-fail-restore`, `phase-order-after-2.5`, `reask` at 100% |
| A5 | Operator-ask marker | `npx vitest run lib/run-trace` (or the existing operatorHalt test file) | `HALT_CLARIFICATION_UNRESOLVED` is an ask halt, not a crash |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Halt stdout | Materialized two-item fixture through `run.sh` (injected tmp main root) | `HALT_REASON:` / token `HALT_CLARIFICATION_UNRESOLVED`; exit 9; `NEXT_ACTION` is fill the named original then `--resume`; later phases `not_run` | `docs/handoffs/evidence/qpo-clarification/s3/halt-stdout.txt` |
| E2 | `outstanding.json` + overlaid spine | Same run dir | Pointer names `packet_sha256`; matching in-menu `not_applicable` is `out-of-scope` on live `coverage_spine.json` | `docs/handoffs/evidence/qpo-clarification/s3/outstanding.json`, `spine-overlay.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Gate after 2.5 on both generators | A1, A4 |
| Refine before dispositions | A2, A4 |
| Exit 9 operator-ask halt | A2, A5, E1 |
| Live recapture-then-ingest; fail restores | A2, A4 |
| Overlay on live spine | A2, E2 |
| `--reask-clarification` | A2, A3 |
| No publication artifacts yet | A2 (promotion tests unchanged this stage) |

### Stage 4 — Publication closure

**Milestone:** Phase 7 and Refine refuse `qa_plan_final.md`, `qa_automation_requirements.json`, and `qa_execution_contract.json` unless every in-scope claim has a covering whose expected bytes match the renderer; every successful publication, including zero-question and simplified, writes adjacent `qa_clarification_closure.json` with `schema_version: qa-clarification-closure/v1`; automation sidecar is v2 and execution contract (when emitted) is schema 4, both stamping `clarification_sha256`.

**Branch:** `wayfinder/qpo-requirements-clarification-s4`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/clarification/` (renderer, covering join, closure file, pre-publication assertion)
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7PlanPromotion.mjs` (assertion **before** sidecar prepare)
- `skills/qa-plan-orchestrator/scripts/lib/refine/commitRefinedRound.mjs` (same)
- `skills/qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs` and projector (v2 + `claim_keys` + `clarification_sha256`)
- `skills/qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs` and builder (v4 + `claim_keys` + `clarification_sha256`)
- `skills/qa-plan-orchestrator/references/automation-requirements.md`
- `skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/refine/commitRefinedRound.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/` (Stage-4 families)
- in-flight: if `current_phase` is past `phase_clarification` and claims are unclosed, re-open the halt rather than publish

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Promotion refusal | `npx vitest run skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs skills/qa-plan-orchestrator/scripts/test/refine/commitRefinedRound.test.mjs skills/qa-plan-orchestrator/scripts/test/clarification` | Exit 0; unresolved fixture writes none of the three artifacts and no closure file; baseline Refine plan untouched |
| A2 | Zero-question emit | included in A1 | Clear-control fixture writes closure with every property `closure_kind: source_evidence` or `vacated`; `question_id` null; `clarification_sha256` matches sidecar |
| A3 | Covering bytes | included in A1 | Expected string equals renderer; drop/swap covering refuses; simplified covering_ids are `req_*` only when no execution contract |
| A4 | Contract suite through Stage-4 families | `npm run eval:clarification` | Exit 0; `zero-question-closure`, `covering-trace`, `overlay-out-of-scope`, `simplified-no-exec-contract` at 100% |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Clear-control publication | Fixture run dir from A2 | `qa_plan_final.md`, `qa_automation_requirements.json`, and `qa_clarification_closure.json` present; `plan_sha256` and `clarification_sha256` match; no packet/workbook next to the plan | `docs/handoffs/evidence/qpo-clarification/s4/closed/` |
| E2 | Unresolved run dir | Fixture run dir from A1 | None of the three executable artifacts; no closure file; packet/analysis may exist under `clarification/` | `docs/handoffs/evidence/qpo-clarification/s4/unresolved/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All three artifacts refused together when unclosed | A1, E2 |
| Closure always emitted on successful publication | A2, A4, E1 |
| Expected bytes = renderer; covering join | A3, A4 |
| Simplified still emits closure without execution contract | A3, A4 |
| In-flight unclosed re-opens halt | A1 |
| Sidecar versions v2 / 4 stamp the digest | A2, E1 |

### Stage 5 — Downstream consumers

**Milestone:** `qa-browser-test` and `qa-wdio-author` require the adjacent `qa_clarification_closure.json` on modern output, fail closed on missing/unreadable/unknown-schema/`status != closed`/digest mismatch, copy/stamp `clarification_sha256` into the v3 manifest and WDIO contract v3, and fall back only when `--legacy-plan` or `QA_CLARIFICATION_LEGACY=1` **and** the closure file is absent. `QA_EXECUTION_CONTRACT_MODE=off` does not skip clarification. Present-invalid never falls back.

**Branch:** `wayfinder/qpo-requirements-clarification-s5`

**Files touched:**
- `skills/qa-browser-test/scripts/lib/pipeline/initScaffold.mjs` (copy closure next to the plan)
- `skills/qa-browser-test/scripts/lib/coverage-contract/executionContractV3.mjs` (`buildV3Manifest` copies `clarification_sha256` and schema 4)
- `skills/qa-browser-test/scripts/test/pipeline/initScaffold.test.mjs`
- `skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs`
- `skills/qa-wdio-author/scripts/lib/inputs/confirmInputs.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/` (v3 + required `clarification_sha256`; procedure expected equals source expected for `claim_key` steps)
- `skills/qa-wdio-author/scripts/test/inputs/confirmInputs.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/fixtures/published/` (closed, missing, invalid, digest-stale, unresolved)
- both consumer SKILL.md flags for `--legacy-plan` / `QA_CLARIFICATION_LEGACY`
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/` (Stage-5 families)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Browser fail-closed + copy | `npx vitest run skills/qa-browser-test/scripts/test/pipeline/initScaffold.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs` | Exit 0; missing modern closure throws; invalid present throws; absence + legacy switch restores today’s fallback; `buildV3Manifest` retains `clarification_sha256` |
| A2 | WDIO fail-closed + expected equality | `npx vitest run skills/qa-wdio-author/scripts/test/inputs/confirmInputs.test.mjs skills/qa-wdio-author/scripts/test/contract` | Exit 0; same missing/invalid/legacy matrix; `claim_key` procedure expected equals source expected |
| A3 | Shared published fixtures | `npm run eval:clarification` | Exit 0; `legacy-absence`, `present-invalid-never-fallback`, `execution-mode-off-still-clarifies` at 100% |
| A4 | Mode-off does not skip | included in A1 | `QA_EXECUTION_CONTRACT_MODE=off` still requires closure on modern output |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Browser init copy | Fixture init against `fixtures/published/closed/` | `context/qa_clarification_closure.json` present; manifest JSON contains `clarification_sha256` equal to the file | `docs/handoffs/evidence/qpo-clarification/s5/browser-copy.json` |
| E2 | WDIO refuse | Fixture confirmInputs against `fixtures/published/invalid/` | Usage/validation error; no E2E-table fallback | `docs/handoffs/evidence/qpo-clarification/s5/wdio-refuse.txt` |
| E3 | Legacy absence | Fixture with no closure file + `--legacy-plan` | Today’s sidecar-absent path; no invented closure | `docs/handoffs/evidence/qpo-clarification/s5/legacy-absence.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Modern missing/invalid/digest-stale fail closed | A1, A2, A3, E2 |
| Closure copied and stamped | A1, E1 |
| WDIO source expected preserved for `claim_key` steps | A2 |
| Legacy is absence-only | A1, A2, E3 |
| Execution-mode off still clarifies | A4, A3 |
| Present-invalid never falls back | A3, E2 |

### Stage 6 — Frozen recall campaign

**Milestone:** `CLARIFICATION_RECALL_CORPUS_GATE=1 npm run eval:clarification-recall` is green on the Q4 bars: training BCED-5432 and BCVE-6124 at 100% labeled-blocker recall and ≥0.85 precision; captured enhancement at the same training bar; sealed BCIN-9016 holdout at 100% of the three named miss shapes and ≥70% / 0.70 median of 3 trials; BCFR-4963 canary visible and unscored; contamination 0; no sealed token in `inputs/` or `scripts/lib/`.

**Branch:** `wayfinder/qpo-requirements-clarification-s6`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/campaigns/recall-v1/` (`campaign.json`, `frozen-inputs/`, `sealed/` for BCIN-9016 only, README)
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/lib/` (recall scorer, contamination, cutoff)
- `skills/qa-plan-orchestrator/benchmarks/requirements-clarification/run-recall.mjs`
- `package.json` (`eval:clarification-recall`)
- analysis spawn wiring under `scripts/lib/clarification/` (live path; still no product tokens)
- `skills/qa-plan-orchestrator/scripts/test/benchmarks/` (always-on mechanics; corpus gate env-flagged)
- human-authored labels in `cases.json` / sealed classification — **no script writes them**

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Always-on mechanics | `npx vitest run skills/qa-plan-orchestrator/scripts/test/benchmarks` matching the clarification-recall files | Exit 0 without the env flag; does not read sealed classification in the planner path |
| A2 | Corpus gate | `CLARIFICATION_RECALL_CORPUS_GATE=1 npm run eval:clarification-recall` | Exit 0; training recall 100% and precision ≥0.85; holdout three miss shapes 100%; holdout overall ≥70% / 0.70 median of 3; canary `unscored`; contamination 0 |
| A3 | Contamination / sanitizer | included in A1/A2 | 0 sealed tokens in `frozen-inputs/**/inputs/` and `scripts/lib/`; fixture sanitizer 0 secrets |
| A4 | Contract suite still green | `npm run eval:clarification` | Exit 0 on all shipped families (Stages 1–5) |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Recall gate table | A2 report | Training 100%/≥0.85; holdout three miss shapes listed and 100%; overall ≥70%/0.70; canary row present and not in denominators | `docs/handoffs/evidence/qpo-clarification/s6/report.md` |
| E2 | Sealed firewall | `rg -n 'still shows|Last Updated|BCIN-9746' skills/qa-plan-orchestrator/scripts/lib skills/qa-plan-orchestrator/benchmarks/requirements-clarification/campaigns/recall-v1/frozen-inputs` | No production-lib hits; no sealed labels under planner `inputs/` | `docs/handoffs/evidence/qpo-clarification/s6/contamination.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Training recall/precision bars | A2, E1 |
| Sealed holdout three miss shapes | A2, E1 |
| Holdout overall ≥70% / 0.70 | A2 |
| Enhancement case present and scored as training | A2, E1 |
| Canary unscored | A2, E1 |
| Contamination 0 / generic production | A3, A4, E2 |
| Contract suite not regressed | A4 |

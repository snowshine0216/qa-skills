# Plan: adaptive qa-browser-test execution — Stage 2

Date: 2026-09-23. Revision: 1 draft. Authority: approved [roadmap revision 2](plan.md), [contracts](contracts.md), and closed Stage 1 at integration HEAD `922519477968a4d5f77e1250ee438694fd284f9f`. This is a planning packet. The [work-item index](stage-2-work-items.json) contains exactly S2.1 and S2.2.

## Context

Stage 1 provides frozen policy, scoped admission, auxiliary identity/booking/commit, checkpoint ingestion, and live progress. Its policy still sets exploration allowance to zero. Current `v3DispatchEntries` calls `buildScenarioPrompt` without the C1/C2/C3 options derived by `phase2Wiring` on classic paths. The v3 branch also occurs before classic capture and invariant loading. `defectCandidateContract` accepts console/network C3 signals, while C1 prompt text requests `source: invariant`; Stage 8/9 has no behavioral store. `auxiliaryWork` admits readiness, diagnosis and reprobe only. These are current-source observations at the HEAD above, not deductions from the historical gap report.

The Stage 2 milestone is: **All dispatch versions carry the same enabled exploratory capabilities, and evidence-backed charters can discover an unscripted defect without inflating planned coverage.** S2.1 repairs prompt and finding transport. S2.2 adds charter admission, action permits, outcome accounting and an adaptive decision loop. Stage 3 owns effectiveness on unseen/live cases and default rollout.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Prompt authority | One shared option builder after persisted capture and validated invariant input for v1/v2/v3 | Pass only booleans directly into v3 | Medium: later callers and restart behavior would diverge |
| Behavioral finding channel | `behavioral_candidates[]` into a separate typed `behavioral_findings.jsonl`; preserve C3 `defect_candidates[]`/ErrorSignal path | Coerce invariant failures into C3 signals | High: changes report and filing authority |
| Confirmation | Parent confirmation after sourced oracle and clean-baseline repro; executor output remains a candidate | Treat an executor claim as confirmed | Medium: affects report trust and dedup |
| Charter identity | `charter_id = aux_id`, with a separate frozen charter manifest bound to the base manifest digest | Add charter IDs to planned manifest | High: would corrupt coverage and frozen provenance |
| Spend authority | Durable reservation before booking; permits before each CLI command; settle from exact terminal receipt | Count commands or time after execution | High: crash and concurrent admission could overspend |
| Rollout and stop | Operator adoption sets `budgets.exploration` to 1; a separate admission control can drain/disable charters while required work continues | Turn exploration on for every run or disable the whole policy | Medium: requires migration and audit |

## Assumptions & open questions

- The closed Stage 1 code and accepted exception are prerequisites, but the Stage 1 **workflow exception applies only to Stage 1**. Stage 2 needs its own closure-hook decision before code dispatch.
- The current task authorizes Stage 2 planning. Implementation begins after this packet's review and user approval.
- The existing browser CLI and auxiliary launch boundary are available; Stage 2 can implement a receipted gateway in the local runtime. This does not assert physical sandbox control over a native agent's other tools.
- No unresolved product behavior is delegated to the implementer. The one open workflow decision is whether to supply a QBT-compatible gate or approve a Stage-2-only exception with the Stage 1 controls.

## Out of scope

Changing required check or unit verdict schemas; auto filing behavioral findings; rewriting frozen planned manifests; broad skill/role rollout; claims that pure replay proves real defect-discovery quality; changing protected branches or the foreign QPO evidence paths.

## Numbered work items

1. **S2.1 — Prompt and behavioral finding round trip** (R3/R4/R5): [`stage-2-work-items.json#S2.1`](stage-2-work-items.json). Establish the persisted capture/invariant inputs before v3 dispatch, derive C1/C2/C3 options once, add a separate behavioral candidate validator and canonical commit projection, then run typed Stage 8 triage and Stage 9 report-only consumption. RED is the exact named `dispatchParity.test.mjs` case. Preserve C3 ErrorSignal validation and filing unchanged.
2. **S2.2 — Bounded adaptive charter loop** (R3/R4/R5): [`stage-2-work-items.json#S2.2`](stage-2-work-items.json). Extend the existing auxiliary lifecycle with an exploration subtype, frozen charter and journal, prerequisite/lease/priority admission, durable time reservation and browser-command permits. Commit outcomes and live/final risk accounting without planned credit. RED uses `charterLoop.test.mjs`, `actionBudget.test.mjs` and `charterLifecycle.test.mjs`. S2.2 depends on S2.1; both depend on the closed Stage 1 contracts.

The [focused Stage 2 contracts](stage-2-contracts.md) fix identity, authority, states, unknown behavior, order and downstream consumers. The index carries exact owners, RED/GREEN bindings, verification and rollback. Existing paths were checked against this checkout; proposed paths are not claimed as current behavior.

## Execution order

### S2.1

1. Write the named RED test through real classic/v3 dispatch; assert v3 misses enabled C1/C2/C3. Include present `invariants.json` values `null`, `{}`, and wrong-typed `invariants`, persisted C3 capability and restart, plus a supported/unsupported C2 control. Repair `loadInvariantsDoc` and ensure v3 loads and validates the same inputs before its branch; use frozen v3 check semantics for C2 and keep pure prompt assembly.
2. Add the behavioral result shape and validation in a focused exploration module. C1/C2 prompts emit `behavioral_candidates[]`; C3 emits its existing field. A malformed behavioral entry fails attributable result validation before publication. Canonical scenario and auxiliary commit must retain the validated variant and exact attempt identity.
3. Add typed behavioral triage to the real Stage 8 path. Dedup by behavior/oracle and exact build/account/scope, not message. Parent confirmation requires a sourced oracle and clean-baseline repro. Stage 9 and `collectLiveProgressInputs`/live/final readers use triaged stores only; the behavioral store is report-only, while C3 filing remains its current path. Verify idempotent restart and unknown/missing evidence explicitly.

### S2.2

1. Write named RED cases for the valid save/reopen charter, the four-row/ten-row-limit weak oracle, shared blocker, busy fixture, P0/P1 runnable priority, exhausted budget, repeated no-information result, direct unreceipted action, and restart. The test must exercise public auxiliary prepare/booking/checkpoint/commit/termination, not only a pure validator.
2. Parent validates sourced risk, falsifiable hypothesis, independent oracle, alternatives, starting/reset state, allowed actions, exact prerequisite/lease bindings, evidence and stop rule. Put base plan/manifest digests in the hashed auxiliary proposal body, then verify them against the committed policy at prepare and booking. `charter_id` equals `aux_id`. Child proposals cannot append either manifest.
3. Operator opt-in uses existing `adopt-execution-policy` with `mode: enforce` and `budgets.exploration: 1` at the policy repository's quiescent adoption boundary; `0` or missing means disabled. On a new successful adoption, policy commit writes digest-bound `exploration/admission_control.json` as enabled under its existing locks. A missing/corrupt/mismatched control fails closed for charters but not required work. Register public `set-exploration-admission <runDir> --state enabled|draining|disabled`; enabling or repairing requires exact policy digest and quiescence, draining stops new charters immediately, and disabling requires terminal receipts. Idempotent policy adoption never overwrites draining/disabled. RED covers initial enablement, crash after policy pointer, missing/corrupt restart, drain and explicit repair. Under `dispatchAdvanceLock -> commitLock`, reserve cumulative exploration time, prepare immutable charter/auxiliary blobs and publish one digest-bound commit pointer before booking. A charter without that pointer cannot dispatch. Rebuild the two append-only logs from committed pointers after a crash; discard an uncommitted reservation only after proving no booking or actor exists, otherwise fail closed. RED injects a crash after each prepare/reserve/pointer/log/booking step. Compute allowance from measured completed **planned agent** active seconds only, summing parallel lanes; exclude auxiliary, parent idle, standalone and unmeasured intervals. Reserve at most five minutes and twelve permits per charter; overall run budget dominates. Preserve outstanding reservation across crash until exact settlement/termination. Admit one exploration lane only and give runnable required P0/P1 work priority.
4. Issue and persist one permit before each pinned-session browser CLI invocation. Action thirteen, passed deadline and unsafe compound mutation are rejected. Timeout consumes the permit and requests existing termination. Record host termination overshoot separately. An unreceipted direct browser action invalidates charter evidence and stops further admission.
5. The controller records observation → competing explanations → cheapest discriminating next action or stop. `controlTick` proposes exploration only when no runnable required P0/P1 work needs the lane. `auxiliaryCli` and `runStageMarkDispatched` recheck the exact charter commit pointer, current blockers, priority, lease, reservation and admission-control state under the Stage 1 booking locks; the generic auxiliary bypass in `scopedAdmission` remains only for readiness/diagnosis/reprobe. Two no-information observations end that branch; at most two follow-up charters per seed and two levels. Ambiguous oracle becomes `oracle_uncertain`/inconclusive. The existing auxiliary result keeps `failed` as its outcome; a validated behavioral candidate plus `failed` projects to charter risk state `finding`, while `failed` without one is `inconclusive`. A `passed` charter needs a sourced oracle and evidence. Commit the risk disposition and usage through the auxiliary lifecycle; preserve planned manifest bytes, journal and denominators. `collectLiveProgressInputs` reads typed behavioral findings and risk journal for separate live/final sections.

## Planning readiness reviews

Structural command: `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`.

### Cold implementer review

Independent findings and dispositions: [stage-2-readiness-review.md](stage-2-readiness-review.md). The reviewer traces each RED fixture, production owner, public caller and report consumer.

### Cross-stage contract review

Independent findings and dispositions: [stage-2-readiness-review.md](stage-2-readiness-review.md). The reviewer reconciles Stage 1 auxiliary/policy/live authority, Stage 2 stores and Stage 3 evidence/rollout.

## Stage closure gate hook

**G1 is open for Stage 2.** Stage 1's documented exception expressly did not authorize Stage 2, and the installed CDT hook is bound to CDT paths. No QBT hook or gate result is asserted. Before dispatch, either provide a compatible literal read-only closure hook and hash-bound packet, or record a separately approved Stage-2-only exception naming its replacement controls. In either route, preserve TDD, exact ownership, independent reviews, durable evidence, user evidence acceptance, `ship`, `stage-done`, and no protected-branch auto merge.

## Stages

**Integration branch:** `codex/qbt-adaptive-execution`. **Stage branch:** `codex/qbt-adaptive-execution-s2`. Stage 1 is closed; S2.1 precedes S2.2 within this single Stage 2 packet.

### Stage 2 — Make exploration a first-class QA activity

**Milestone:** All dispatch versions carry the same enabled exploratory capabilities, and evidence-backed charters can discover an unscripted defect without inflating planned coverage.

**Files touched:** exact existing/proposed path inventory is in `stage-2-work-items.json`; new runtime leaves use `scripts/lib/exploration/` with mirrored `scripts/test/exploration/`. Existing shared dispatch, auxiliary and reporting leaves are changed serially.

**Work items:** S2.1, S2.2.

**Verification — automated (blocking)**

Each new named test must be discovered with a nonzero count. Commands run from the stage checkout with installed locked dependencies. Historical Stage 1 `npm test` has an accepted 23 Vitest plus 4 isolation baseline deviation; Stage 2 must report a fresh full-run result and exact identities, with no new attributable failures, before requesting acceptance.

| ID | Check and literal command | Pass criterion |
|---|---|---|
| A5 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/dispatchParity.test.mjs` | v1/v2/v3 enabled option parity, explicit unsupported C2 reason, valid/malformed behavioral validation, canonical commit, exact Stage 8/9 triage/report round trip and C3 compatibility pass |
| A6 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/charterLoop.test.mjs` | Evidence changes the next action, weak oracle cannot pass, blocker/lease/P0/P1 gates hold; planned manifest and denominators remain byte-identical |
| A6b | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/actionBudget.test.mjs skills/qa-browser-test/scripts/test/exploration/charterLifecycle.test.mjs` | Permit 13 refused, reservation survives restart, no-budget/parallel/overshoot arithmetic correct; real auxiliary dispatch/commit/termination gives no planned credit |
| A6c | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/auxiliaryLifecycle.test.mjs skills/qa-browser-test/scripts/test/execution-control/policyAdoption.test.mjs skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs skills/qa-browser-test/scripts/test/pipeline/directVerbs.test.mjs skills/qa-browser-test/scripts/test/pipeline/cliArgs.test.mjs` | Existing readiness/diagnosis/reprobe and policy/live compatibility retained; public admission-control verb parses and routes exactly |
| A6d | `npm test` | Fresh failure identities contain no new attributable failure; accepted baseline deviations are disclosed for user evidence review |

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to review | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E2 | Captured charter transcript and before/after browser evidence | Open the Stage 2 `charter-review.md` and its linked screenshots in the primary checkout run | Hypothesis is falsifiable; chosen action distinguishes alternatives; oracle is sourced and non-vacuous; next action cites the observed result; no required scripted check is silently omitted | Primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260923-stage-2/reports/s2/charter-review.md` and linked `output/playwright/qbt-adaptive-execution/s2/` captures |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Equivalent enabled capabilities on v1/v2/v3 | A5 |
| Behavioral evidence reaches readers without C3 contamination | A5, E2 |
| Charter can pursue a discriminating unscripted defect | A6, A6b, E2 |
| Exploration remains bounded and planned coverage stays honest | A6, A6b, A6c |

## Rollback and handoff

Set exploration admission control to `draining` under the booking locks: new charter bookings stop immediately, while required execution continues. Set `disabled` after active charter attempts settle or receive exact termination receipts. Keep frozen charters, reservations, permits, candidate/triage history and planned verdicts. For a source rollback of S2.1, settle in-flight prompts first, restore prior C1/C2 prompt production, retain compatible readers and the typed store; old results without behavioral fields remain readable and new behavioral records remain report-only. RED tests prove the drain does not hold required work and old/new result reads remain valid. Capture exact RED/GREEN, source digest, A/E results and review notes in the primary checkout's Stage 2 run. Use `ship` and `stage-done` only after user acceptance; refresh the roadmap handoff and stop before S3.

# Stage 2 uncommitted-budget void proof amendment

Status: **proposed; awaiting exact-scope approval**. Date: 2026-09-28. This adds one bounded repair to the approved Stage 2 roadmap and PL-R5 implementation. The original plan and prior approval-bound amendments remain byte-identical. The last user-accepted evidence packet SHA-256 `302068fab2c4115d5d699ec58b91f8f040f6c09412875bfc6a50cdcada8cff41` is historical for its 144-path source. The current PL-R5 source digest `b0b6da0ec7f2ec6cb0e4a378a01525d3decf51a2aaec0a0ac18582e476298cbc` passed its named/affected gates and narrow reviews, but has not been accepted or landed. Ship remains held before commit, push, PR or merge.

## Context

The Stage 2 contract permits voiding a prepared action-budget reservation only after proving no committed charter pointer, booking, actor/start, runtime binding or lease exists. `proveUncommittedAuxiliaryAbsence` in `execution-control/auxiliaryUsage.mjs:43-62` currently treats `readJson(..., null)` as absence for pointer and attempt files, reads the event journal with tolerant tail parsing, and ignores invalid runtime-binding rows. A read-only stage-wide review reproduced **full public** `voidUncommittedActionBudget` refunds from a valid reserved/unbound zero-permit budget with each of these invalid evidence shapes:

- `exploration/commits/<auxId>.json`: existing JSON `null` or dangling symlink;
- `auxiliary/<auxId>/attempts/<generation>/attempt.json`: existing JSON `null` or dangling symlink;
- `dispatch/runtime-bindings/...json`: existing JSON `null` or dangling symlink;
- `events.jsonl`: malformed nonempty final line.

Each case returned `status:'voided'` with an all-true durable absence receipt even though the relevant authority was unknown or present. The seven public reproductions and distinction from pre-existing C3/planned-unit behavior are in primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-stage8/final-silent-failure-review.md`. The current `auxiliaryUsage.mjs` is 200 lines, so the proof needs a focused module rather than more code in that leaf.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Pointer absence | Use directory-entry inspection (`lstat`) and require exact `ENOENT` for `no_pointer:true`. Any existing regular, symlink, dangling, malformed, null, directory or unreadable pointer entry makes `no_pointer:false` or throws before refund. | Treat a JSON `null` read as absent. | Low: only void safety changes; it may hold malformed reservations until evidence is repaired. |
| Booking absence | Read the raw `dispatch/stage_pool_requests.json` array in the new proof and validate every row's known stage/kind/unit ID/positive generation before filtering. Valid persisted kinds are `scenario|object|standalone_file|standalone|strategy_object|auxiliary`; normalize `standalone→standalone_file` and `strategy_object→object` as the ledger does before comparing optional stamped identity. Unknown kinds/stages cannot prove the target was unbooked. Any row with exact auxiliary ID/generation blocks refund regardless of stage. | Trust `readStageDispatches(runDir,'execution')`, which filters away rows with a missing stage and can hide an unknown booking. | Medium: malformed unrelated dispatch rows can hold an uncommitted reservation until repaired. |
| Attempt/actor absence | Inspect the attempt path entry before parsing. A truly absent attempt gives no actor/lease; a present attempt can prove absence only with schema `qbt-auxiliary-attempt/v1`, matching aux ID/generation, status `reserved`, and no actor or lease binding. Present malformed/null/symlink/unreadable/foreign attempt cannot prove actor or lease absence. | Treat an unreadable/null attempt as an absent actor. | Medium: some corrupt reservations now hold their full charge for repair. |
| Runtime and event evidence | Strictly parse every nonempty event-journal line, including the final one. Require each parsed row to be a plain object with a nonempty string `kind`; any `object_start` must have a positive attempt and usable ID before it can be classified as other work. Modern execution starts require known object-like unit kind. Older `stage:'object_creation'` starts may omit `unit_kind` when `id`/`object_name` identify another unit; a same-ID start still blocks refund. The journal has heterogeneous kinds, so non-start rows with valid kind remain allowed. Inspect every runtime-binding JSON path; a present invalid/null/symlink/unreadable binding prevents a no-actor/start proof. Validate readable bindings with the existing runtime-binding contract and require their path to match their typed kind/unit/generation. Only exact valid bindings for other units can be ignored. | Tolerate journal tail/row-shape errors or skip malformed runtime rows. | Medium: fail-closed void can be delayed by unrelated corrupt runtime files until repaired. |
| Module boundary | Move `proveUncommittedAuxiliaryAbsence` into proposed `execution-control/auxiliaryVoidProof.mjs`; update its two internal callers directly. Keep `auxiliaryUsage.mjs` for usage/browser-authority responsibilities without a compatibility facade or dependency cycle. | Add dense code to the 200-line auxiliaryUsage leaf. | Low: three import sites change, no persisted schema or public CLI changes. |

## Assumptions and open questions

- `no_pointer`, `no_booking`, `no_actor_or_start`, and `no_lease` remain the existing durable receipt fields. They are true only when the evidence for their absence is complete. A false field or a strict parser error makes `voidUncommittedActionBudget` refuse refund and leaves the reservation `reserved`.
- `readStageDispatches` does **not** validate array rows and can silently filter a row with missing `stage`. The new proof reads the raw ledger once, validates every row before filtering, and refuses refund on an unknown row. Valid unrelated `standalone`/`strategy_object` aliases retain their canonical dispatch identity. Existing producers use stages `execution`, `execution_v3` and `object_creation`.
- `readEvents(...,{strict:true})` validates JSON syntax, not row shape. The new proof additionally rejects parseable scalar/array/null rows and malformed `object_start` identities. It allows older `object_creation` starts without `unit_kind` only when a usable other-unit ID/attempt makes them distinguishable. It does not impose a new complete event schema on unrelated kinds; an object with a nonempty `kind` other than `object_start` retains existing journal compatibility.
- A valid `status:'reserved'` prepared attempt with matching schema/aux ID/generation and no actor/lease/start can still be voided when all other absence proofs are exact. Dispatched, foreign or unsupported-status attempts cannot prove absence. The repair does not make every existing attempt permanently non-voidable.
- A runtime-binding file with typed identity for another auxiliary does not block this auxiliary; a present malformed/null/symlink/unreadable runtime binding has unknown identity and cannot be ignored for this proof.
- The existing `validateRuntimeBinding` and `runtimeBindingPath` helpers can check schema, exact dispatch identity and path-to-identity agreement for each binding. A valid record under a mismatched path is unknown and cannot prove absence.
- Only this void proof validates raw dispatch rows and uses `readEvents(runDir,{strict:true})` plus event-shape checks; unrelated tolerant readers are unchanged.
- No product behavior question remains, subject to independent cold and cross-stage review. The prior PL-R5 source remains staged; this packet authorizes no code before exact approval.

## Out of scope

C3 attempt scanning, pre-existing planned-unit scoped admission, charter publication/booking changes, general runtime-binding cleanup, Stage 3, planned coverage credit, foreign QPO paths, protected-branch merge, or broad filesystem adversary hardening. A writable path beyond the exact list below needs a new reviewed ownership decision.

## Numbered work items

1. **PL-R6 — require exact uncommitted absence before budget refund (R3/R4/R5).** Writable production: `skills/qa-browser-test/scripts/lib/execution-control/auxiliaryUsage.mjs` (remove the old proof), proposed `skills/qa-browser-test/scripts/lib/execution-control/auxiliaryVoidProof.mjs` (one focused proof), and the two direct callers `skills/qa-browser-test/scripts/lib/exploration/actionBudget.mjs` and `publicationAdmission.mjs` (import-path changes only). Writable test: `skills/qa-browser-test/scripts/test/exploration/admissionReservationRecovery.test.mjs`, with seven reproduced pointer/attempt/runtime/event public REDs, malformed dispatch-row/unknown-kind, runtime path/identity, parseable event-row and malformed `object_start` guards, and valid no-evidence/prepared-attempt/other-unit standalone alias positive controls. Read-only adjacent tests: `actionBudgetAuthority.test.mjs` and `charterPublication.test.mjs`. RED: invalid evidence currently returns `status:'voided'` and refunds the reservation. GREEN: each invalid variant and guard rejects before writing a void receipt; the action budget remains reserved and fully charged. A truly absent set and a valid prepared unbooked attempt remain voidable. The [structured index](stage-2-ship-review-void-proof-work-items.json) binds exact RED names, commands, authority fields, evidence, and rollback.

## Planning readiness reviews

Run `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-ship-review-void-proof-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`. The companion [independent review](stage-2-ship-review-void-proof-review.md) must record cold-implementer and cross-stage findings and resolved material dispositions on exact hashes. The structural checker proves only that the index can be checked.

## Stage closure gate hook

The approved [Stage-2-only G1 exception](stage-2-g1-exception-proposal.md) replaces the CDT-specific hook for this stage. This amendment adds no fabricated QBT hook. Exact owners, RED/GREEN, independent review, named/aggregate/full gates, source/evidence hashes, fresh aggregate human acceptance, `ship` and `stage-done` remain required.

## Stages

**Integration branch:** `codex/qbt-adaptive-execution`. **Stage branch:** `codex/qbt-adaptive-execution-s2`. This is one repair within active Stage 2.

### Stage 2 repair — void only after exact absence proof

**Milestone:** An exploration action budget cannot be refunded while a charter pointer, actor attempt, runtime binding or run start event may still exist.

**Files touched:** exactly the four production and one test owner above, plus this amendment/index/review/eventual approval receipt and primary-output evidence. Existing staged PL-R5 source stays intact; foreign QPO/handoff paths remain unstaged.

**Work item:** PL-R6.

**Verification — automated (blocking)**

| ID | Literal command | Pass criterion |
|---|---|---|
| R6-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/admissionReservationRecovery.test.mjs skills/qa-browser-test/scripts/test/exploration/actionBudgetAuthority.test.mjs skills/qa-browser-test/scripts/test/exploration/charterPublication.test.mjs` | Seven reproduced invalid-evidence REDs plus malformed dispatch-row, runtime path/identity and parseable event-row guards turn GREEN; safe void and valid prepared-attempt controls pass; no skipped tests. |
| R6-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration skills/qa-browser-test/scripts/test/execution-control skills/qa-browser-test/scripts/test/run-reporting skills/qa-browser-test/scripts/test/defect-detection` | Zero failures in affected aggregate suites. |
| R6-A3 | `npm run ratchet:qbt` | Exit 0, no size or import cycle regression. |
| R6-A4 | `git diff --check` | Exit 0. |
| R6-A5 | `npm test` | Fresh isolated full run with exact failure identities versus accepted historical baselines; no new attributable identity. A nonzero historical baseline remains a disclosed deviation. |

Rerun the original Stage 2 A5/A6/A6b/A6c and FI-A1–A4, PL-R4/R5 focused/aggregate gates, refresh FI3 public-entry and source manifest, independently audit evidence, and request fresh human aggregate acceptance before shipping.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to inspect | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| R6-E1 | Public void/refund proof matrix | Open primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-void-proof/evidence-packet.md` | Seven reproduced invalid-evidence cases and the dispatch/path guards leave budget reserved with no void receipt/refund; true absence and a valid prepared attempt void exactly once; planned credit remains false. | Primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-void-proof/evidence-packet.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Pointer absence is directory-entry exact | R6-A1, R6-E1 |
| Attempt/runtime/event unknown state cannot authorize refund | R6-A1, R6-A2, R6-E1 |
| Safe void and Stage 2 planned-credit invariants remain | R6-A1–A5, refreshed FI3, R6-E1 |

After TDD, independent code review, final gates, source/evidence audit and fresh human acceptance, resume `ship` and `stage-done` only into `codex/qbt-adaptive-execution` and stop before Stage 3.

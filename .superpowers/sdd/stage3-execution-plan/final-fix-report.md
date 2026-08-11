# Stage 3 final fix report

**Status:** DONE

**Implementation commit:** `72e08bd3` (`fix(qpo): close final Stage 3 review findings`)

**Independent scoped re-review:** CLEAN — no Critical or Important blockers

**Boundary:** fixture and non-live production-front-door verification only; no live capture, frozen real case, measured QPO run, Stage 4 entry, or PR #674 mutation occurred.

## Delivered outcomes

- Replaced the contradictory lifecycle with explicit QPO running/paused/completed, evaluation/exact-issued/paused, and whole-attempt terminal transitions. A same-attempt run can be evaluated; an unrun attempt cannot; terminal attempts cannot mutate; rejected restarts release their leases.
- Bound answer-key access and exact evaluation to the durable same-attempt QPO binding. Task, run, trace, plan, parent receipt, child archives, frozen manifest, and input lock are identity- and digest-checked. Manifest feature/lane/trial, exact `as_of`, digest, and QPO commit must match the locked lane.
- Made exact-only continuation immutable by persisting the issued exact digest in the append-only event projection. Changing both `exact.json` and its sidecar is rejected before semantic evaluation.
- Added production-default prepare/verify/run/resume/evaluate/report boundaries without requiring `PLAN_QUALITY_FIXTURES_DIR`. Preparation emits one ordered family request per lane, verifies each predecessor receipt, uses capable source/capture roles, Node-validates file containment/digests/GitHub ledgers/answer-set absence, and issues and later verifies the no-replace campaign lock receipt.
- Constructed the ordinary frozen QPO invocation with manifest, exact cutoff, campaign run ID, parent receipt, dry-run, optional resume, allowlisted environment, and spawn-manifest relay. Production terminal discovery validates all 14 phases, validated child receipts, and compiled/skipped/no-files Phase 7 knowledge-hook outcomes.
- Added campaign-owned exact readers, real filesystem projection locking with unique atomic projection paths and a two-process regression, real knowledge-diff bytes and issued archive receipts before workspace disposal, and issued-receipt report discovery with repetition completeness and feature/campaign scope.
- Reports now render JSON/Markdown/digest forms for Golden, P0/P1, post-cutoff defect, exact/semantic credit, unsupported rate, contamination, disagreement, primary variance, and design-shadow delta.
- Closed M1, M2, M3, M5, M6, and M8 in touched code/docs. M4 remains an explicitly historical TDD-evidence gap; M7 remains an explicit authorized-Figma-source prerequisite.

## RED evidence

The cohesive fix wave began from the independent `final-review.md` NOT READY verdict (C1-C3, I1-I4, M1/M2/M3/M5/M6/M8). Focused behavioral additions initially produced 19 failures with 46 passes across the selected campaign tests. Subsequent targeted REDs included:

- same-attempt fixture flows rejected by the old/synthetic start event;
- exact checks invalid after introducing catalog cardinality and source-derived provenance;
- production exact reuse accepting modified evidence;
- input-lock replacement after QPO binding;
- missing compiled/no-files Phase 7 trace evidence;
- rejected restart lease leakage;
- fetch-failed GitHub exclusion acceptance;
- production verification accepting a lock without a Node receipt;
- stale generated Codex profile after adding the capable capture role;
- the repository-wide agent-definition count failing at 45 versus the new generated total of 46.

The final repository gate also exposed one unrelated `cp` subprocess timeout in `runStageInitStrategyTest`; its isolated rerun passed without code changes. The agent-count failure was corrected and the whole repository gate was rerun from scratch.

## GREEN evidence

| Gate | Final evidence |
| --- | --- |
| Focused final-review regressions | Campaign + Phase 7 hook set passed; independent reviewer rerun reported 19 files / 104 tests. |
| A1 | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` — 18 files / 97 tests passed. |
| A2 | Fixture `verify --inputs-only` printed `INPUTS_VALID`. |
| A3 | Bare campaign `run` exited 1 and named `--case`, `--lane`, `--trial`, and `--attempt`. |
| A4 | Documentation contract — 1 file / 7 tests passed. |
| A5 | `npm test` — 1,644 Vitest files / 19,346 tests passed (1 file and 12 tests skipped), 12 isolation suites, 164 Bats checks, and 13 cleanup checks. |
| A6 | Unstaged and staged `git diff --check` passed; generated Codex agent `--check` passed. |
| Fixture acceptance | Same attempt completed `prepare -> verify -> run -> resume -> evaluate -> report` and ended `REPORT_READY`; fixture bytes were repeatable and live tripwires remained untouched. |
| Production non-live front doors | Production prepare relay, Node lock-receipt enforcement, receipt discovery/report, exact-only, lock-tamper rejection, and semantic pause manifests passed in the campaign subprocess suite. |
| E1 | Default fixture preliminary Markdown/JSON/digest regenerated; design-shadow delta is `null` without a shadow attempt. |
| E2 | Benchmark-map source was not changed in this wave; prior inspected desktop/mobile evidence remains applicable. |

## Review rounds

Independent re-review found and drove fixes for commit self-selection, output-root knowledge admission, fixture event nondeterminism, repeated-run corruption, missing hook/source/archive provenance, wrong GitHub cardinality, inert production prepare, lock containment, exact-receipt mutability, manifest/input-lock/QPO-commit binding, impossible zero-tool capture roles, Node lock-receipt verification, and generated-profile freshness. The final scoped verdict was **CLEAN**.

## Deviations and unresolved items

- No live provider call was made, so Stage 4 capture bytes and authenticated Figma URLs remain deliberately absent.
- M4 cannot be reconstructed and was not rewritten.
- M7 remains explicit: authorized canonical Figma sources must be supplied before affected design-shadow captures can freeze.
- The first complete A5 attempt after the final role addition failed only for the expected agent-count assertion plus a transient unrelated copy timeout; focused rerun was 2 files / 36 tests green, and the fresh final A5 run passed all four repository gates.

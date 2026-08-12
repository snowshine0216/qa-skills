# Plan: Customer Defect Triage Parallel-Lane Acceleration

## Context

The seven-stage implementation is currently on Stage 2, while Stages 3–7 contain 26 remaining tasks. The original implementation plan requires strict stage promotion and also says never to dispatch implementation tasks in parallel. That task-level serialization is now superseded because it prevents the requested Wednesday–Saturday core-delivery cadence and leaves independent work waiting unnecessarily.

This amendment is the durable execution entry point for current and future sessions. It changes scheduling and ownership, not product behavior, evidence standards, trust contracts, stage milestones, or human approval requirements in the canonical implementation plan.

Target cadence:

- Wednesday–Saturday: finish as much verified core implementation as possible, targeting Stage 6 closure and Stage 7 implementation readiness.
- Sunday: UI/accessibility polish, documentation, focused regression cleanup, and final review preparation.
- Calendar-bound Stage 7 shadow, canary, rollback, channel-receipt, and cutover evidence remains real evidence and cannot be compressed or simulated merely to meet Saturday.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Default execution model | Parallelize every bounded independent work package; serialization requires a stated dependency, shared-file conflict, approval boundary, or gate-authority reason. | Keep all tasks serial. | Medium: returning to serial work is simple but gives up the requested cadence. |
| Concurrency | Use one root integrator plus up to three concurrent worker/reviewer lanes, matching the available four-agent capacity. | Allow unbounded agents or only one worker. | Low: lane count can be adjusted without changing artifacts. |
| Isolation | Each implementation lane owns an explicit file/module set and works in its own branch/worktree; only the integrator combines lanes. | Multiple writers edit the same branch/files. | Medium: shared writers increase conflict and make exact-commit review unreliable. |
| Stage ordering | Stage gates and production authority remain Stage 2→3→4→5→6→7; within an entered stage, independent tasks run concurrently. Read-only research, fixtures, approval packs, and environment preparation may run ahead across stages. | Implement arbitrary downstream production code before predecessor promotion. | High: weakens the established trust chain and can invalidate downstream evidence. |
| Review cadence | Review lane candidates as soon as focused tests pass; integrate in declared dependency order; perform one broad stage review at the merged stage candidate. | Re-review every intermediate fix with repository-wide tests. | Low: reverting costs throughput rather than architecture. |
| Verification cadence | RED/focused tests per lane, affected integration suite after merge, stage gate before promotion, repository-wide suite only at required stage/final boundaries. | Run the full repository suite after every small change. | Low: extra full runs can be reintroduced when risk warrants. |
| Saturday definition | A verified core release through Stage 6 plus Stage 7 implementation readiness is the aggressive target; actual Stage 7 rollout closure remains evidence-bound. | Claim all production rollout evidence by Saturday regardless of elapsed real operations. | High: the alternative would fabricate or weaken required rollout evidence. |

## Assumptions & open questions

- The user approved parallel lanes as a mandatory operating rule on 2026-08-12.
- Product scope and all approved data/trust semantics remain unchanged.
- Human approvals are requested in consolidated, scheduled windows instead of opportunistically after long idle gaps.
- No blocking open question remains for adopting this execution model.

## Out of scope

- Weakening or bypassing a stage entry/gate, trust seal, exact-commit review, real outer-orchestrator boundary, or human approval.
- Simulating Stage 7 evidence and presenting it as real rollout evidence.
- Adding features beyond the approved customer-defect-triage design.
- Editing code merely to make work easier to parallelize unless the owning stage already requires that refactor.

## Steps

1. At the start of every session, read this amendment, the active handoff, the canonical implementation plan, and the current stage-specific amendment. Inspect Git status and live agents before assigning work.
2. Maintain one critical-path lane. It owns the current stage's gate authority, integration sequence, exact candidate, approval requests, and `stage-done` closure.
3. Fill every other available slot with bounded independent work. Prefer implementation, tests, review, research, environment readiness, and evidence-pack preparation in that order. Never leave capacity idle when an unblocked bounded package exists.
4. Before dispatching a lane, record its dependency, owned files/modules, base commit, required focused tests, expected artifact/commit, and merge order. Tell every worker that other agents are active and it must not revert their edits.
5. Do not let two implementation lanes own the same files. If an overlap is discovered, the integrator reassigns the shared seam to one lane or serializes only that seam.
6. Integrate completed lanes in dependency order. Rebase or merge onto the current stage candidate, resolve seams centrally, run affected integration tests, then dispatch review against the exact integrated commit.
7. Keep approval/authority work moving beside code: prepare evidence before it is requested, reserve review windows, validate credentials without printing them, and provision required environments early.
8. Run broad review and the declared stage gate only after all stage lanes are integrated. Downstream production implementation begins only after predecessor promotion; downstream read-only preparation may continue throughout.
9. Refresh the active handoff after each material integration or approval so a new session can resume from a literal next command rather than reconstructing state.

### Required lane topology by stage

| Stage | Parallel lanes | Serial join |
|---|---|---|
| 2 | Trust-amendment implementation; exact-commit review; verifier/credentials/approval preparation | Amendment approval → real E2 → E2 approval → final capsule approval → `stage-done` |
| 3 | Lane A: Tasks 3.1–3.2 lifecycle/projections. Lane B: Tasks 3.3–3.4 journals/outboxes. Lane C: fixtures/replay review preparation. | Task 3.5 replay, integrated review, gate, promotion |
| 4 | Lane A: Tasks 4.1–4.2 research/truth. Lane B: Tasks 4.3–4.4 ranking/calibration. Lane C: Task 4.5 Stage 5 trust machinery. | Task 4.6 real freeze, approvals, gate, promotion |
| 5 | Parallelize pure closure/reopening reducers, knowledge-readiness rules, and strategy-knowledge adapter tests only when ownership is disjoint. | First sealed entry, closure replay, integrated gate and promotion remain ordered |
| 6 | After Task 6.1: Lane A Task 6.2 Jira state machine. Lane B Tasks 6.3–6.4 HTTP/view/UI. Lane C Task 6.5 delivery. | Integrated service, Playwright desktop/mobile/accessibility evidence, delivery reconciliation, gate |
| 7 | Lane A Tasks 7.1–7.2 orchestration/completeness. Lane B Task 7.3 retention. Lane C Task 7.4 rollout verifier. | Task 7.5 actual shadow → canary → rollback → cutover and four approvals |

### Wed–Sun execution target

| Window | Target |
|---|---|
| Wednesday | Approve and implement the Stage 2 trust amendment; run focused review; prepare verifier and all approval packs concurrently. |
| Thursday | Close Stage 2, then implement and close Stage 3 using parallel lanes. Begin read-only Stage 4 preparation concurrently. |
| Friday | Implement and close Stages 4 and 5, subject to their real evidence and approval boundaries. Prepare Stage 6 environment concurrently. |
| Saturday | Implement, integrate, browser-test, and target closure of Stage 6. Prepare Stage 7 operations and evidence tooling. |
| Sunday | Polish responsive/accessibility behavior, documentation, focused regressions, and final-review artifacts. Do not introduce new architecture. |

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Acceleration plan is linked from both canonical entry documents | `rg -n "customer-defect-triage-acceleration" docs/handoffs/2026-08-10-customer-defect-triage.md docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md` | Exactly two matching files are reported. |
| A2 | Parallel-default and serial-boundary rules are durable | `rg -n "Parallelize every bounded independent|Stage gates and production authority remain|Never leave capacity idle" docs/superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md` | All three rules are present. |
| A3 | Documentation has no whitespace errors | `git diff --check -- docs/superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md docs/handoffs/2026-08-10-customer-defect-triage.md` | Exit 0. |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Parallel execution boundaries | Read this document's decisions, steps, and lane topology. | Independent work defaults to parallel; shared-file seams, gates, approvals, and real rollout remain explicitly serial. | This plan. |
| E2 | New-session resumability | Open the active handoff and follow its acceleration link and next command. | A session can identify the critical path, available parallel lanes, and first command without reconstructing prior chat. | `docs/handoffs/2026-08-10-customer-defect-triage.md` |

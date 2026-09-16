# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `stage-planned`
- Human handoff Status: `awaiting-operator-decisions`
- Updated: `2026-09-16T09:20:00Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stage 1 and Stage 2 are closed. Stage 3 is planned, not
implemented.** No Stage 3 code exists on any branch.

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@017c3d915862dd603c64f98374f1f500e4ca42f62c3868f5f93250848f35fe18`
- Active packet: `docs/plans/qbt-object-manifest-continuation/s3-work-items.json@12fcea53fae19f7fa3ae86f71e8995a5cc71f53541e522f35fe6b84af0b1fe7f` (revision 2)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s3-readiness-review.md@411da6c54e1fe71d1ea204d8b62bc71cd01d2bfe016355e3f0a718e001bb83b8`
- Active stage: **Stage 3 — Same-run continuation with scope segments** (planned; implementation blocked on OD-1 / OD-2 / OD-5)
- Work-item IDs: `S3.1, S3.2, S3.3, S3.4` (plan's S3.2 split into S3.2 / S3.3 / S3.4; plan text to be amended at stage close, see review §"Plan-text amendments")
- Requirement IDs: `R1, R2, R3, R4, R5, R6, R7`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Previous transition receipt: `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json`
- Integration branch: `fix/qbt-object-manifest-continuation` (head `b8a62bed7`, contains merge `6a7e3b61f` of PR #879)
- Work branch: `fix/qbt-object-manifest-continuation-s3` (from `b8a62bed7`; docs only so far)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Milestone (verbatim): "`--continue <KEY> --scenario <expr>` on a completed run appends a segment to `execution_scope.json`, leaves prior results untouched, re-opens the manifest gate only for aliases new to the union, provisions only new clones, and regenerates `final_report.md` / `reverification_report.md` over the union; a differing `plan_sha256` or `env_build_identity` refuses with a named reason."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s3` (packet + review committed; no PR yet)
- PR/ref: none — the Stage 3 PR targets `fix/qbt-object-manifest-continuation`, never `main`, and merges S3.1–S3.4 as ONE pull request (review XS-19)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet structure | `docs/plans/qbt-object-manifest-continuation/s3-work-items.json` | `12fcea53fae19f7fa3ae86f71e8995a5cc71f53541e522f35fe6b84af0b1fe7f` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s3-work-items.json --root .` | `ready: false` solely because of 3 `OPEN_MATERIAL_DECISION` (OD-1, OD-2, OD-5); 0 other issues; `reviewItems: []` | pending operator |
| Cold implementer review | `s3-readiness-review.md` §CI | as above | independent subagent on checkout `b8a62bed7` | CI-1 blocker + 5 important + 8 minor; every finding dispositioned in rev 2 | pending operator |
| Cross-stage contract review | `s3-readiness-review.md` §XS | as above | independent subagent on `b8a62bed7` + S1/S2 packets | 6 material + 14 non-material; every finding dispositioned in rev 2 | pending operator |

No code, no test, no run artifact was produced for Stage 3 in this session.

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git rev-parse HEAD` on integration after ff-pull equals merge SHA |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1).

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] Branch `fix/qbt-object-manifest-continuation-s3` created from `b8a62bed7`
- [x] Stage 3 packet rev 2 (S3.1–S3.4, R1–R7, 11 shared contracts, 96-path index) — checker clean apart from the three material decisions
- [x] Cold implementer + cross-stage reviews run and folded in (`s3-readiness-review.md`)

## Awaiting human confirmation

Three material decisions block implementation. Recommendations are recorded in the packet and the
review; the packet is written to the recommendations.

- **OD-1 (S3.2)** — defer clones owned by out-of-scope scenarios at Stage 2.7 (`out_of_scope` / `EXECUTION_SCOPE_DEFERRED`) so Stage 5 provisions only the frozen scope's clones, un-deferring the delta on `--continue`. Recommendation: **defer**.
- **OD-5 (S3.3)** — the bound strategy-test run is `finalized` after `knowledge_save`, and every Stage 5/6 dispatcher refuses a non-active binding. Recommendation: **fresh strategy-test run per segment** under `<runDir>/strategy-test/segment-<kk>/`, rebind `run.json`, reopen `knowledge_save`.
- **OD-2 (S3.3)** — park `run.finalized_at` to `null` while a continuation is live (previous stamp kept in `continuations[k].superseded_finalized_at`). Recommendation: **null it**.

Non-material (adopted unless overridden): OD-3 refuse v3 runs; OD-4 do not regenerate `improvement_suggestions.md` / re-run `github_issues`.

## Remaining (ordered)

1. [ ] Operator decides OD-1, OD-2, OD-5 (reply "confirm" to adopt all three recommendations, or name the alternative).
2. [ ] Orchestrator sets `material: false` on the decided ODs (recording the decision text), re-runs the checker to `ready: true`, commits rev 3.
3. [ ] Implement S3.1 → S3.2 → S3.3 → S3.4 with one `implementer` subagent per item, TDD per each item's `redTest`; orchestrator never writes code.
4. [ ] Run each item's `verification.commands`; capture E1 evidence (`QBT_S3_EVIDENCE_DIR=docs/handoffs/evidence/qbt-object-manifest/s3`).
5. [ ] Apply the plan-text amendments listed in `s3-readiness-review.md` at stage close; `/stage-done` → PR to `fix/qbt-object-manifest-continuation`.

## Deviations

- Plan's Stage 3 index lists two work items; the packet has four (S3.2 split), mirroring the S2 precedent. Plan text is amended at stage close, not now.
- Plan says the continuation entry lives in `stageDispatch.mjs` / `executionStage.mjs`; the packet makes `continue` a `LAZY_VERBS` direct verb served by `lib/continuation/*.mjs` (rationale in S3.3 evidence: direct verbs run before `loadState` / `stopBeforeHandler`, so `isCompletedShortCircuit` never intercepts them).
- OD-5 is new relative to the plan's "Decisions likely to change" table (the strategy-test run lifecycle was not anticipated there).

## Transition repair

- none

## Gotchas & landmines

- PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do not edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs` — the frozen manifest already carries every clone binding; scope-awareness lives in provisioning (Stage 5), not minting (Stage 2.7).
- Stage 2.7 still never writes `test_objects_decisions.json`; on a continuation gate block the rebuilt manifest and carried decisions go to `continuation/pending/` (XS-3), never the run root.
- `run.sh` must NOT export `SCENARIO_FILTER` in continue mode (CI-2) or `loadTracedStageState` throws the frozen-conflict error at Stage 1.
- `testObjectManifestMd.mjs` is 196 lines; its parser moves to `testObjectDecisionsMd.mjs` (CI-5). `workflowState.mjs` is 301 lines; `reopenForContinuation` / `stageAttemptFor` live in `run-context/continuationState.mjs`.
- Reopened stages must run at lifecycle attempt = segment index (CI-6) or events dedupe and logs/trace merge into `-r1`.
- The S3.4 E2E may stub only the subagent, never `assertStrategyTestRunUsable` (CI-1 / XS-1).

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch fix/qbt-object-manifest-continuation-s3 && node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s3-work-items.json --root .
```

## Fresh-session prompt (paste verbatim, after deciding OD-1 / OD-2 / OD-5)

> Stage 3 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is planned, not
> implemented. Read `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`,
> `docs/plans/qbt-object-manifest-continuation/s3-work-items.json` (rev 2) and
> `docs/plans/qbt-object-manifest-continuation/s3-readiness-review.md`. Operator decisions:
> OD-1 <defer | whole-plan>, OD-2 <null | keep>, OD-5 <fresh-run-per-segment | reopen | refuse>.
> Worktree `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`, branch
> `fix/qbt-object-manifest-continuation-s3`. Record the decisions in the packet (material: false),
> get `check-readiness.mjs` to `ready: true`, then implement S3.1 → S3.4 with one `implementer`
> subagent per item, TDD from each `redTest`. PR target is `fix/qbt-object-manifest-continuation`,
> never `main`. Do not touch other worktrees or `output/qa-browser-test/BCIN-9446/**`.

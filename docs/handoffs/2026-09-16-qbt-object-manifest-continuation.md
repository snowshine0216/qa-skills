# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `stage-ready`
- Human handoff Status: `ready-to-implement`
- Updated: `2026-09-16T09:22:32Z`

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
- Active packet: `docs/plans/qbt-object-manifest-continuation/s3-work-items.json@eafb58f89d765fbfdd9b190d03e64fbc145122cf64581a19909e667e460f1337` (revision 3)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s3-readiness-review.md@2c36908412843ed23cbe2e117a14e80de034541a3f3a19cd35e1e45a2583f72a`
- Active stage: **Stage 3 — Same-run continuation with scope segments** (planned and approved; implementation not started)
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
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s3-work-items.json` | `eafb58f89d765fbfdd9b190d03e64fbc145122cf64581a19909e667e460f1337` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s3-work-items.json --root .` | `ready: true`, `issues: []`, `reviewItems: []` (rev 3) | `user-message:confirm` 2026-09-16 |
| Cold implementer review | `s3-readiness-review.md` §CI | as above | independent subagent on checkout `b8a62bed7` | CI-1 blocker + 5 important + 8 minor; every finding dispositioned in rev 2 | `user-message:confirm` |
| Cross-stage contract review | `s3-readiness-review.md` §XS | as above | independent subagent on `b8a62bed7` + S1/S2 packets | 6 material + 14 non-material; every finding dispositioned in rev 2 | `user-message:confirm` |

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
- [x] OD-1 / OD-2 / OD-5 approved by operator (`confirm`), recorded in packet rev 3; checker `ready: true`

## Decisions (approved by operator 2026-09-16, `confirm`)

- **OD-1 (S3.2)** — **defer**: Stage 2.7 stamps clones owned by out-of-scope scenarios `out_of_scope` / `EXECUTION_SCOPE_DEFERRED`; Stage 5 provisions only the frozen scope's clones; `--continue` un-defers the delta.
- **OD-5 (S3.3)** — **fresh strategy-test run per segment** under `<runDir>/strategy-test/segment-<kk>/`; `run.json` rebound; `knowledge_save` reopened.
- **OD-2 (S3.3)** — **null** `run.finalized_at` while a continuation is live (prior stamp in `continuations[k].superseded_finalized_at`).
- Non-material, adopted: OD-3 refuse v3 runs; OD-4 do not regenerate `improvement_suggestions.md` / re-run `github_issues`.

## Awaiting human confirmation

- none

## Remaining (ordered)

1. [ ] Fresh session: implement S3.1 → S3.2 → S3.3 → S3.4 with one `implementer` subagent per item, TDD per each item's `redTest`; orchestrator never writes code.
2. [ ] Run each item's `verification.commands`; capture E1 evidence (`QBT_S3_EVIDENCE_DIR=docs/handoffs/evidence/qbt-object-manifest/s3`).
3. [ ] Apply the plan-text amendments listed in `s3-readiness-review.md` at stage close; `/stage-done` → PR to `fix/qbt-object-manifest-continuation`.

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

## Fresh-session prompt (paste verbatim)

> Stage 3 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is planned and
> approved (packet rev 3, `check-readiness.mjs` `ready: true`), not implemented. Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`,
> `docs/plans/qbt-object-manifest-continuation/s3-work-items.json` and
> `docs/plans/qbt-object-manifest-continuation/s3-readiness-review.md`. Worktree
> `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`, branch
> `fix/qbt-object-manifest-continuation-s3`. Implement S3.1 → S3.2 → S3.3 → S3.4 with one
> `implementer` subagent per item, TDD from each `redTest`; the orchestrator writes no code. PR target is `fix/qbt-object-manifest-continuation`,
> never `main`. Do not touch other worktrees or `output/qa-browser-test/BCIN-9446/**`.

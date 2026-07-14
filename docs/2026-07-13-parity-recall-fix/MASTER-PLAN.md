# MASTER-PLAN — parity-recall-fix

Mode: backlog
Project type: non-web    # no dev/serve script, no UI framework deps — CLI/skills monorepo → per-item /verify (never /qa)
PR shape: A              # per-item PRs; no --rollup in the invocation
Sonnet override: none    # operator resolved 2026-07-13: "token budget explicitly not a concern" — Opus authoring stands
Item order: 001, 002, 003, 004, 005

## Item-order rationale (dependency scan superseded)

The source plan locks the order itself: "Sequencing: Items 1+2 first (they gate everything), then 3,
then 4 (parallelizable with 3), then 5" — and the HANDOFF adds "Item 2 must land before Item 3's
validators have teeth". A Sonnet dependency-scan dispatch was not run because it could only confirm
or contradict an operator-approved ordering; the plan's clause is treated as the locked answer.
Item 004 runs sequentially after 003 (cross-item parallel execution is out of autodev scope).

## Branch strategy

- Feature branch (integration base): `autodev/parity-recall-fix-feature`, synthesized off `main`
  @ `8e71513b`, pushed. All per-item PRs target this branch. autodev never merges it into `main`
  — it is left open at close-out for the operator to land.
- Per-item branches: `claude/parity-recall-fix-<id>` cut from the feature branch, each in its own
  worktree (per-item worktree isolation per the source plan + operator worktree discipline).
- Merge: `gh pr merge --squash --delete-branch` per item after the full pre-merge gate.

## Per-mode skill schedule (backlog — no skips)

| Phase | Dispatch | Model |
|-------|----------|-------|
| spec | `superpowers:brainstorming` subagent — input: the master plan's item section + standing constraints (already-resolved G/D/Q decisions are FIXED constraints, not open questions) | opus |
| grill | `grill-with-docs` auto-accept — must NOT reopen operator-resolved decisions; writes CONTEXT/ADR docs inline | opus |
| plan | `superpowers:writing-plans` — consumes refined spec + the item's concrete steps from the source plan | opus |
| impl | `superpowers:subagent-driven-development` | sonnet |
| drift | in-prompt diff-vs-plan check | sonnet |
| ship | `/ship` (PR + docs + inline review captured to `items/<id>-review.md`) | — |
| post-ship | `/verify` (non-web XOR) ‖ `/code-review` on the PR | sonnet |
| fix | triage + fix loop until all 3 post-ship verdicts PASS / PASS-WITH-NITS | sonnet |
| merge | pre-merge gate + squash merge | — |

## Run-level tail

run-doc-sync (Sonnet) → run-final-verify (/verify smoke on integrated feature branch) →
close-out (feature-branch PR opened into `main` as roll-up review surface — opened, NOT merged).

## Acceptance target (Item 005 = the run's proof)

≥70% combined recall (deterministic + trusted-judge) on BCIN-8337, dup <5%, final size ≤ 60,667 B.
Below target → exactly ONE adjustment round + one re-run (G6), then ship honestly + file residual.

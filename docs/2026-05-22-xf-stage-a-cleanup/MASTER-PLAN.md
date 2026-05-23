# MASTER PLAN — PR #211 follow-up cleanup

Mode: backlog
Project type: non-web
Base branch (final destination, NOT auto-merged): main (protected)
Feature branch: autodev/xf-stage-a-cleanup-feature (synthesized off main; pushed to origin)
PR shape: A
Sub-branch prefix: claude/xf-stage-a-cleanup-

## Per-mode skill skips (backlog mode)

| Phase | Required skill | Status |
| ----- | ---------------- | ------ |
| spec | `superpowers:brainstorming` (Opus) | runs per item |
| grill | `grill-with-docs` (Opus, auto-accept) | runs per item |
| plan | `superpowers:writing-plans` (Opus) | runs per item |
| implement | `superpowers:subagent-driven-development` (Sonnet) | runs per item |
| drift | drift-check subagent (Sonnet) | runs per item |
| ship | `/ship` skill (review verdict captured inline) | runs per item |
| post-ship verifier | `/verify` (non-web project — XOR with `/qa`) | runs per item |
| pr-review | `/code-review` skill (Sonnet) | runs per item |
| triage-fix | fix loop (Sonnet) | runs as needed |
| merge | gh pr merge --squash --delete-branch (after pre-merge gate) | runs per item |

## Item order (locked)

Order matches the priority list in [issue #212](https://github.com/xuyin_mstr/qa-skills/issues/212):

1. **001** — Resume idempotency: `source_evidence` doubling (qa-plan-gap-miner)
2. **002** — Atomic writes for `xf_audit*.json` + appended articles (qpo + gap-miner)
3. **003** — `safeReservoirRetrieve` error surfacing (qpo)
4. **004** — `content_hash` invariant verification (strategy-knowledge)
5. **005** — Bundled silent-error & CLI validation cleanup across all 3 skills (11 sub-fixes)

Dependency observations:
- 001 and 002 share `applyGapFindingsToFs.mjs` — 001 changes the append logic; 002 wraps it in atomic writes. 001 must land first.
- 005 sub-bullet (a) cross-references 002; treat as no-op if 002 already landed it.
- 003, 004 are independent and could in principle parallelize; we keep them serial to respect the simple-then-complex priority order and keep the merge train deterministic.

## Pre-merge gate (every item)

Per [autodev/references/merge.md](file:///Users/xuyin/.claude/skills/autodev/references/merge.md), every `gh pr merge` must verify:

1. PR base is not protected (here: base = `autodev/xf-stage-a-cleanup-feature`, which is NOT in the protected list — safe).
2. `items/<id>-ship.md` exists with a PR URL.
3. `items/<id>-drift.md` verdict = PASS.
4. `items/<id>-grill.md` verdict = PASS (backlog mode).
5. `items/<id>-verify.md` verdict = PASS.
6. `items/<id>-review.md` verdict ∈ {PASS, PASS-WITH-NITS} (captured inline by /ship steps 8+9).
7. `items/<id>-pr-review.md` verdict ∈ {PASS, PASS-WITH-NITS}.

## Final landing

The feature branch is left open. The user PRs `autodev/xf-stage-a-cleanup-feature` → `main` themselves (autodev does not auto-merge to a protected branch).

## Cost-budget ceiling

Soft ceiling per item: ~12 Sonnet dispatches (1 impl + 1 drift + 1 ship internal review + 1 verify + 1 pr-review + ≤3 fix rounds × 2 verifiers). Item 005 is allowed up to 15 dispatches because of its 11 sub-fixes. Stop and escalate if any item exceeds 18 Sonnet dispatches.

Spec/Grill/Plan are Opus dispatches (1 each per item) — non-negotiable per [autodev/SKILL.md](file:///Users/xuyin/.claude/skills/autodev/SKILL.md) → "Model selection".

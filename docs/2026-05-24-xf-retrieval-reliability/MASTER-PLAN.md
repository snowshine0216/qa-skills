# MASTER-PLAN — XF Retrieval Reliability

**Mode:** spec
**Project type:** non-web
**PR shape:** A (per-item PRs — no `--rollup`)
**Feature branch:** `autodev/xf-retrieval-reliability-feature` (synthesized off `main` — default branch `main` is protected and the invocation contained no explicit opt-in)
**Sub-branch:** `claude/xf-retrieval-reliability-001`
**Item order:** 001 (single-task — no dependency scan needed)

## Skill skips (mode = spec)

| Phase | Status | Reason |
|-------|--------|--------|
| `001-spec` | ⏭️ pre-completed | User-provided spec copied verbatim to `items/001-spec.md` |
| `001-grill` | ⏭️ pre-completed | User-grilled (autonomous run — per `mode-spec.md`, the orchestrator MUST NOT auto-invoke `grill-with-docs` on a user-authored spec; absence is OK at the merge gate) |

All other phases (`plan`, `branch`, `impl`, `drift`, `ship`, `verify`, `pr-review`, `fix`, `merge`) run normally. Plan is the **entry phase** for spec mode — dispatched via Opus `superpowers:writing-plans`.

## Post-ship XOR

Project type is **non-web** (Node.js CLI/skills toolkit; `package.json` has no `dev`/`start`/`serve`/`web` script; no `index.html` or browser framework dependency). Therefore the post-ship verifier is **`/verify`**, never `/qa`.

- `001-verify` task is created.
- `001-qa` task is **NOT** created.

## Protected-branch guard

Default branch `main` is protected per `references/protected-branches.md` (case-insensitive exact match against `main`). The user's invocation (`/autodev <spec-path>`) contains no explicit opt-in (no "merge to main", "land on main", etc.). Therefore:

- A synthetic feature branch `autodev/xf-retrieval-reliability-feature` is cut from `main`.
- The sub-branch `claude/xf-retrieval-reliability-001` is PR'd into the feature branch.
- The feature branch is left **open** at end of run for user review. Autodev never PRs the feature branch into `main`.

## Loop-exit contract (per `mode-spec.md`)

Merge requires:

- `items/001-spec.md` — presence (from decompose)
- `items/001-plan.md` — presence (from Opus `superpowers:writing-plans` dispatch)
- `items/001-drift.md` — `^Verdict: PASS`
- `items/001-ship.md` — first line `PR: https://…`
- `items/001-verify.md` — `^Verdict: PASS` (non-web XOR branch)
- `items/001-review.md` — `^Verdict: PASS|PASS-WITH-NITS` (captured inline by `/ship` steps 8+9)
- `items/001-pr-review.md` — `^Verdict: PASS|PASS-WITH-NITS` (from `/code-review` on the open PR)

Grill verdict is absence-OK in spec mode; PROGRESS shows `⏭️ user-grilled`.

## Model contract (per `references/subagent-prompts.md`)

| Phase | Model | Notes |
|-------|-------|-------|
| Orchestrator (this session) | Opus 4.7 (1M ctx) — session default; no override | Coordinates only; dispatches heavy work |
| Plan subagent | `opus` | Plans are source-of-truth for impl — judgment-heavy authoring |
| Implement / Drift / Verify / PR-review / Fix subagents | `sonnet` | Execution against a well-specified plan |

Every `Agent(...)` dispatch MUST include `model=` explicitly.

## Working-tree note

The working tree at run start contained pre-existing unrelated changes in `skills/fix-script-failure/learnings/...` (from a different skill's session). Autodev will NOT touch those files; commits will use explicit path lists (e.g., `git add docs/2026-05-24-xf-retrieval-reliability` and the implementation paths declared by `items/001-plan.md`), never `git add -A` or `git add .`.

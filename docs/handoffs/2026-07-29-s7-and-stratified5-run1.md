# Handoff — S7 landed; stratified-5 run 1 (BCIN-8171) mid-flight

**Date:** 2026-07-29
**Parent plan:** [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md) (revision 3)
**Predecessor:** [`docs/handoffs/2026-07-29-bcin-8194-upstream-fixes.md`](2026-07-29-bcin-8194-upstream-fixes.md)

## Goal

S7 (cross-run index + eligibility floor), then the stratified-5 backtest, then re-decide S9.

## Done (with evidence)

- [x] **S7 — cross-run index + eligibility floor.** PR **#464**, branch
      `claude/run-trace-observability-a8b579`, worktree
      `.claude/worktrees/run-trace-observability-a8b579`, VERSION `0.15.62.0` — rebumped twice from
      `0.15.60.0` at merge time because other sessions released `0.15.60.0` AND `0.15.61.0` first, which is the
      same "VERSION bumps several times a day, non-monotonically" behaviour the plan's eligibility
      floor exists to cope with, observed live.
      New: `lib/run-trace/{eligibility,crossRunIndex,indexIo,prune}.mjs`,
      `lib/run-trace/cli/runTrace.mjs`, `isSafeSegment` on `layout.mjs`.
      **677 tests green** in `lib/run-trace/` (40 files).
      All three plan acceptance criteria executed — index lists all four BCIN-8194 runs as one
      feature; raising the floor to `0.15.56.0` moves both stamped runs to `below_floor` with the
      listing unchanged; `prune` refuses `is_latest` and `unfinalized` with the directories intact.
- [x] **The `unknown`-fingerprint decision, made explicitly.** An unknown fingerprint may contribute
      to **presence** (listing, status, gate verdict, triage, its own `run_report.json`) and to
      **nothing cross-run**. `classifyComparability` maps the sentinel to `cohort_key: null`, so no
      group-by can collapse two unstamped runs into one cohort. Metrics eligibility (version floor)
      and comparability (fingerprint) are kept as **separate axes**, because a stamped version with
      an unreadable git sha passes one and fails the other.
- [x] **Five P0s found by review and fixed before landing** — all the same class, an absence of
      evidence reported as evidence of absence. Regression suite:
      `lib/run-trace/tests/indexHonesty.test.mjs`. The worst made the tool state something FALSE:
      an unreadable `run.json` was reported as `unstamped` with the reason "run recorded no
      version … cannot be reconstructed from git", said of a run stamped `0.15.56.0`.
- [x] **TODOS.md — seven findings recorded**, three of which existed only in PR #458's body.

## THE FINDING THAT MATTERS MOST FOR THE BACKTEST

**Provenance is stamped from the MAIN CHECKOUT, not from the tree that runs the pipeline.**

`stampStartProvenance` → `readVersion(mainRoot)` / `readGitSha(mainRoot)`. Run 1 was launched from
this worktree (VERSION `0.15.60.0`, sha `2f16cf71`) and stamped **`0.15.59.0` / `f73b00e9`** — the
main checkout's values.

Main moved **three times during this one session**: `b1e2b602` → `7d2d1fbf` → `c99cd1ce` →
`f73b00e9` (PRs #459, #462, #463 merged by another session).

Consequence, and it is severe: the plan wants the stratified-5 to establish "the zero-point cohort
at **one known version**". But each run stamps whatever main happens to be at when it starts, so if
main moves between runs the five runs get five different fingerprints and land in **five cohorts of
one** — exactly the fragmentation S7's eligibility work exists to detect. BCIN-8194 already
demonstrates it: its two stamped runs share a version, differ in git sha, and form two singletons.

**Before spending the remaining ~8 h, decide one of:**
1. Freeze main for the duration of the cohort (no merges until all five finish), or
2. Accept five singletons and compare on `version_at_start` alone rather than on fingerprint, or
3. Change provenance to stamp the *running* tree — a real change to `stampProvenance.mjs`, and it
   would want its own PR rather than riding the backtest.

This is not a blocker for any individual run; it is a blocker for the cohort being worth anything.

## Run 1 — BCIN-8171, IN FLIGHT

- Run dir: `output/qa-plan-orchestrator/BCIN-8171/runs/20260729T032131Z-ea228563/`
- Stamped: `version_at_start 0.15.59.0`, `git_sha f73b00e9`, `evidence_reused_from
  20260714T083717Z-3f4eeb7f`
- **Position: phase 2.5**, paused at
  `context/.orch-phase2_5-capability-confl-select-BCIN-8171-manifest.json`
- Done: phase 0, 0.5, 1, 2. Phase 1 sibling retrieval `used`, 179 candidates → 5 selected, 174
  rejected, `degraded=false`, ranker `sibling-ranker-v1`.

### Operator decisions in force (answered this session)

| Decision | Answer |
|---|---|
| `--feature-type` | **Let each run halt and ask.** Still pending for BCIN-8171 — 2.5 has not reached the gate yet; `task.json.feature_type` is still null and `references/parity-map/` is still absent. |
| Evidence | **`--reuse-evidence-from latest`** on all five. |
| Sequencing | **One run per session**, starting with BCIN-8171. |

Do NOT choose `--feature-type` on the operator's behalf. It has no inference, halts exit 5, is
attributed to a person, and is persisted forever. Parity-port/enhancement also need a
`legacy_reference` surface.

**The maps live at `skills/qa-plan-orchestrator/references/{design-map,parity-map}/`, NOT at the
repo root.** Checking the root path is what produced the earlier, wrong claim that all five features
needed an answer. The real state:

| Feature | parity-map | design-map | Needs from the operator |
|---|---|---|---|
| BCIN-8171 | have — `parity-port`, legacy `Strategy Developer object browser (Report Editor)` | have (written by run 1) | **nothing** |
| BCIN-8337 | have — `parity-port`, legacy `Developer / Workstation Report Editor > Data > Sorting`, capability matrix `capability-matrix-advanced-sort` | needs | `--confluence-url` only (URL below) |
| BCIN-8038 | **needs** | needs | `--feature-type` + `--confluence-url` |
| BCVE-8234 | **needs** | needs | `--feature-type` + `--confluence-url` |
| BCED-4819 | **needs** | needs | `--feature-type` + `--confluence-url` |

So **three** features need a `--feature-type` answer, not five. And BCIN-8337 does **not** contradict
itself after all: the parity-map is authoritative and says `parity-port`; the lone `enhancement` in
one prior `task.json` was a transient value that the map supersedes.

## Gotcha that cost time — the spawn bridge under Claude Code

`SUBAGENT_RUNTIME` is unset, so the manifest is written for the copilot runtime. Dispatching it with
Claude Code's Agent tool is **not enough**: the orchestrator's completion check looks for the
manifest's `output_file` on disk, and nothing writes it. A bare `--resume` then re-emits the *same*
manifest and the run appears stuck.

The working loop is:

1. `bash skills/qa-plan-orchestrator/scripts/run.sh <KEY> --resume` → note `SPAWN_MANIFEST: <path>`
2. Read the manifest; dispatch `requests[].openclaw.args.task` to a subagent
3. **Write the subagent's response text to `requests[].openclaw.args.output_file`** ← the missing step
4. Verify the artifacts named in the task are on disk **before** trusting the response — a subagent
   that returns prose destroys the file it just wrote
5. `--resume` again

## Next command

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8171 --resume
```

## Remaining four, with design URLs already recovered

`references/design-map/` is empty, so phase 0 halts (exit 7) without `--confluence-url`. Every URL
below was recovered from that feature's prior run's `task.json` — none of them needs `--no-design`.

| Feature | `--confluence-url` | `--figma-url` |
|---|---|---|
| BCIN-8038 | `.../pages/6418006048/BCIN-8038+Support+to+create+snapshots+with+multiple+selections` | — |
| BCVE-8234 | `.../pages/6398214748/BCVE-8234+Export+report+with+Report+SQL+and+Report+Details` | — |
| BCED-4819 | `.../pages/6265733354/Design+BCED-4819+Support+copy+a+group+of+contents+cross+pages` | `.../D5Vum6gfWzk0XY5mogDxA0/...?node-id=0-1` |
| BCIN-8337 | `.../pages/6441893983/Advanced+Sort+Editor+Column-Axis+Metric+Sort+Design` | `.../6LPtH1nTu6VtmdencRGPLu/...?node-id=150-1553` |

Full URLs are in each feature's prior run `task.json` under `seed_confluence_url` /
`seed_figma_url`; BCIN-8171's are in this session's transcript and in its run's `task.json`.

## Still open

- **S9 — re-decide after the stratified-5 has real numbers.** Unchanged; blocked on the cohort.
- **S8 — only if a `lib/eval-harness` consumer is written first.** Unchanged across three handoffs.

## Landmines (carried forward, all still live)

- **Known-red on main, NOT yours:** `qaSkillDocumentationDiagrams` ×2, `runPhase2_5` matching-digest,
  `featureKeyedBacklink`, plus the qa-browser-test `batch/*` and qa-plan-gap-miner `run.*` bash
  subprocess tests, which are **load-flaky** — the failing *case* names shift run to run and
  `runShPhaseLogs` failed in the full suite but passes in isolation (68 s). Baseline proved this
  session in a **detached worktree at origin/main**: 16 failed / 14234 passed across 10 files.
  Never `git stash` to check.
- **A fresh worktree has no `node_modules`** — symlink the main checkout's or every suite fails:
  `ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules`
  (`node_modules`, no trailing slash, is in `.git/info/exclude`; `.gitignore`'s `node_modules/`
  does not match a symlink).
- **Never rely on the shell working directory.** It silently resets to the main checkout. Use
  `git -C <worktree>` and absolute paths for every command. It fired again this session — a
  `vitest` run reported `Shell cwd was reset to …`.
- **`git commit --amend` amends HEAD**, which after a merge is the MERGE commit, not your feature
  commit. Recovered via reflog this session; check `git log --oneline -2` before amending.
- **The Edit/Write tools turn a typed `\u0000` into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects. Build such escapes programmatically
  (`String.fromCharCode(92) + "u0000"`) via a node one-liner instead.
- **`knowledge/raw/.gitignore` is `*`** — everything phase 7 collects is untracked and dies with a
  worktree. Rescue before removing one; the baseline worktree had accumulated **49 files** from a
  single test run this session, of which 9 were new and were rsynced into the main checkout.
- **Another session works in the main checkout.** Do not commit there, do not reset it — and note
  its merges are what move the provenance stamp (see the finding above).
- **Do not choose `--no-design`, `--defer-risk` approvals, `--feature-type`, or manual-gate owners
  on the operator's behalf.**

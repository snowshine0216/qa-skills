# Plan: Required TODOS fixes

## Context (required)

`TODOS.md` was slimmed on 2026-08-18 to 34 required items in seven stages. Archive:
[`docs/archive/2026-08-18-todos-pre-cleanup.md`](../../archive/2026-08-18-todos-pre-cleanup.md).
Working list: [`TODOS.md`](../../../tasks/TODOS.md).

Stage 1 (customer-defect-triage live ops) is already implemented on `cursor/1b5b2eee` without a
stage-done plan. This document exists so later stages can close with `/stage-done`.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Integration branch | Stay on `cursor/1b5b2eee` | Rename to `todos/required-fixes` | Low; rewrite this plan + handoff |
| Stage 2 scope | Publish-path only (`--file`, curl errors, basename collision) | Also rewrite wiki comment format | Medium; extra Jira attach contract |
| Parked programs | Pointers only (QPO frozen-evidence, Knowledge Review Center) | Copy items back into TODOS.md | Low |

## Assumptions & open questions (required)

- Production CDT output stays at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Launchd wrapper on disk is a *copy* under Application Support; deploy script changes do not apply until that copy is refreshed.
- Open: whether Stage 1 wrapper should be installed onto the launchd copy before Stage 6.

## Out of scope (required)

- QPO frozen-evidence and Knowledge Review Center item lists (parked).
- Merging this workstream into `main` (final PR only, never auto-merged).
- Auto-assign, Teams, sealed Stage 4 five-project `EXACT_SOURCE_PROJECTS`.

---

## Stages (required for multi-stage work)

**Integration branch:** `cursor/1b5b2eee` — worktree
`/Users/xuyin/.cursor/worktrees/qa-skills/i2m3` survives every stage.
Stage sub-branches are `cursor/1b5b2eee-s<N>` when a stage is split off. Stage 1 landed on the
integration branch itself.

### Stage 1 — Customer defect triage live ops

**Milestone:** Hour refresh fails loud on a missing projection or missing pinned Node, carries
End-of-day archive from the latest hour, reuses that hour when mid-hour ingest skips, and Assign
replays load after Commenting without minting a second commandId on an unknown write.

**Branch:** `cursor/1b5b2eee` (implemented on integration; no `*-s1` PR)

**Files touched:** `skills/customer-defect-triage/deploy/refresh-and-serve.sh`,
`deploy/refresh-hour.mjs`, `scripts/lib/deploy/hourProjection.mjs`, `static/app.js`,
`static/api.js`, `static/view-refresh.mjs`, `static/assign-outcome.mjs`, `static/assign-submit.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Refresh + assign suites | `npx vitest run skills/customer-defect-triage/scripts/test/deploy/refresh-hour.test.mjs skills/customer-defect-triage/scripts/test/deploy/refresh-timer.test.mjs skills/customer-defect-triage/scripts/test/deploy/hourProjection.test.mjs skills/customer-defect-triage/scripts/test/view/assign-actions.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs skills/customer-defect-triage/scripts/test/view/assign-outcome.test.mjs skills/customer-defect-triage/scripts/test/view/view-refresh.test.mjs` | exit 0, 76 passed |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Assign & comment on LAN HTTP | http://10.197.104.237:4319/?view=no-progress hard-refresh | Modal opens; submit does not throw `crypto.randomUUID` | uncaptured — restart only, no screenshot |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Missing projection / pinned Node fail on `.log` and `.err` | A1 |
| Archive from latest hour; mid-hour skip reuses projection | A1 |
| Load replays after Commenting; unknown write keeps commandId | A1 |
| LAN HTTP mint works on live :4319 | E1 (uncaptured) |

### Stage 2 — Customer defect analysis publish

**Milestone:** `init`'s printed absolute `--file` path publishes; a failed attach/comment prints
Jira `errorMessages`; two `--file`s that share a basename do not collide on the wiki thumbnail.

**Branch:** `cursor/1b5b2eee-s2`

**Files touched:** `skills/customer-defect-analysis/scripts/lib/publish/attach-comment.mjs`,
`wiki-comment.mjs`, `attach-and-comment.sh`, `scripts/test/publish/*.test.mjs`,
`references/publish.md`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Publish unit tests | `npx vitest run skills/customer-defect-analysis/scripts/test/publish/attach-comment.test.mjs skills/customer-defect-analysis/scripts/test/publish/wiki-comment.test.mjs skills/customer-defect-analysis/scripts/test/publish/attach-and-comment.test.mjs` | exit 0 |
| A2 | Absolute `--file` accepted | same as A1; includes a case whose path is absolute and exists under the workspace | that case does not throw `Unsafe filename` |
| A3 | Failed curl keeps `errorMessages` | A1 includes a failed-comment fixture whose stderr/stdout contains `errorMessages` | assertion present and passing |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — publish path is CLI/Jira JSON; A1–A3 prove the contract.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Absolute `--file` from `init` is accepted | A2 |
| Failed attach/comment surfaces Jira `errorMessages` | A3 |
| Shared basenames do not collide | A1 |

### Stage 3 — Dynamic-template-v5 leftovers

**Milestone:** `generator: simplified` is proven to enter the v5 arm; phases 4.5 / 5b / 7 consume
a real v5-aliased draft; omitting `--generator` cannot one-shot-stamp a later key via a leftover
`FQPO_GENERATOR_CLI`.

**Branch:** `cursor/1b5b2eee-s3`

**Files touched:** `skills/qa-plan-orchestrator/scripts/run.sh`, consume tests under
`skills/qa-plan-orchestrator/scripts/test/`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Simplified-arm stamp read | targeted vitest named in the Stage 3 commit | exit 0; a test asserts `generator: simplified` enters the v5 arm |
| A2 | 4.5 / 5b / 7 consume v5 draft | targeted consume tests | exit 0; fixtures are v5-aliased, not Current QPO-shaped only |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — CLI stamp / consume contracts.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `simplified` enters the v5 arm | A1 |
| 4.5 / 5b / 7 consume a v5-aliased draft | A2 |
| Omitting `--generator` clears leftover `FQPO_GENERATOR_CLI` | A1 |

### Stage 4 — Small current-path bugs

**Milestone:** Managed-clone `REPO_ROOT=` loads node first; copied-run rebase keys on
`basename(runDir)`; android-jobs-analyze no longer mentions `ci-batch-report`; human-only
lock-in covers `CLAUDE.md`; qa-summary `--post` is idempotent after success.

**Branch:** `cursor/1b5b2eee-s4`

**Files touched:** `cli/resolveMainRoot.mjs`, run-trace rebase, `skills/android-jobs-analyze/SKILL.md`,
human-only contract tests, `skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Targeted suites for the files touched | named `npx vitest run …` in the Stage 4 commit | exit 0 |
| A2 | `--post` already-done | qa-summary phase1 test | exit 0 / `PHASE1_ALREADY_DONE` |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — path/docs/CLI contracts.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Node loads before main-root resolve | A1 |
| Copied-run keys on folder basename | A1 |
| No stale `ci-batch-report` mention; CLAUDE.md lock-in | A1 |
| `--post` retry is idempotent | A2 |

### Stage 5 — Wiki / post-campaign landmines

**Milestone:** Resume with only `wiki_generation` compiles; invalid compile manifests are not
rewritten as `SPAWN_MANIFEST`; Phase 7 cost gets an `end` on `runPhase.mjs` recovery; failed
compile is retryable; compile-skip stamp survives a new run.

**Branch:** `cursor/1b5b2eee-s5`

**Files touched:** qa-plan-orchestrator wiki compile / `runPhase.mjs` recovery

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Wiki / recovery suites named in the Stage 5 commit | `npx vitest run …` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Phase 7 fold after recovery | error dashboard for a recovered wiki key | Phase 7 is not stuck `paused (cost+trace)` when wiki compiled | `docs/superpowers/plans/evidence/todos-required-fixes/s5/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Resume compiles `wiki_generation` | A1 |
| Invalid compile is not a spawn manifest | A1 |
| Phase 7 cost lifecycle closes | A1, E1 |
| Failed compile retryable; skip stamp persists | A1 |

### Stage 6 — Triage scheduled-rollout gates

**Milestone:** Bulk Jira hydration is bounded with 429 retry; a key that left the snapshot is
pruned; search+hydrate share one as-of cutoff; rebuild publication is serialized; generation-read
I/O failures are not treated as replay mismatches.

**Branch:** `cursor/1b5b2eee-s6`

**Files touched:** `skills/customer-defect-triage/scripts/lib/` ingest / rebuild / approval

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Ingest / rebuild suites named in the Stage 6 commit | `npx vitest run …` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — fail-closed ingest contracts. Do not enable unattended Stage 7 until A1 is green.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Bounded hydration + 429 retry | A1 |
| Left-scope keys pruned; as-of snapshot | A1 |
| Serialized rebuild; I/O ≠ replay mismatch | A1 |

### Stage 7 — QPO forward-only review

**Milestone:** Dashboard artifact reads stay descriptor-confined; legacy migration verdicts parse
only from disposition sections; `resolveTraceAttempt()` does not turn a typed migration failure
into attempt `1`.

**Branch:** `cursor/1b5b2eee-s7`

**Files touched:** QPO dashboard read + migration disposition parse + `resolveTraceAttempt`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Targeted QPO suites named in the Stage 7 commit | `npx vitest run …` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — confinement and parser contracts.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Descriptor-confined artifact reads | A1 |
| Disposition-only verdict parse | A1 |
| Migration integrity survives trace-attempt | A1 |

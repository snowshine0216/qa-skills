# Handoff — runStage.mjs decomposition (COMPLETE) and its follow-ups

## Goal

Decompose `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` — the CLI entrypoint for the
13-stage qa-browser-test pipeline — and put the skill under a line-count ratchet so it cannot drift
again. **This is done and merged.** This handoff exists for the follow-up work it deliberately left
behind, and for the gotchas a later session will otherwise rediscover.

## Branch + PR

All merged into `main` (at `482561fb`). No open branches; both worktrees removed.

| PR | What | Merged |
| --- | --- | --- |
| [#432](https://github.com/xuyin_mstr/qa-skills/pull/432) | Slice 0 — scope descriptor for `test-support/qpo-ratchet/`, seeded qa-browser-test baseline, enforcing gate | 2026-07-28 |
| [#433](https://github.com/xuyin_mstr/qa-skills/pull/433) | 8 dead imports out of `runStage.mjs` (found during the project, fixed separately off `main`) | 2026-07-28 |
| [#436](https://github.com/xuyin_mstr/qa-skills/pull/436) | Slices 1–8 — the decomposition itself, 34 new modules | 2026-07-28 |

Design: `docs/superpowers/specs/2026-07-27-runstage-decomposition-design.md`
Plan: `docs/superpowers/plans/2026-07-27-runstage-decomposition.md` (corrected mid-execution)
Project record: `docs/2026-07-27-qa-browser-test-runstage-decomposition/{progress.md,discovered-defects.md}`

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate. Everything is
offline; nothing contacts MSTR.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt          # qa-browser-test size + dependency gate
npm run ratchet:qpo          # qa-plan-orchestrator, unchanged by this work
```

## Done (with evidence)

- [x] **`runStage.mjs`: 3,744 → 64 lines**, across 8 slices into **34 new modules**. Verified on
      `main`: `wc -l` = 64.
- [x] **The one rule held.** Pure structural movement only — moved bodies byte-identical modulo
      import lines. The whole-branch review verified by two independent mechanical passes: all **66**
      top-level functions from the original file present byte-identically modulo added `export`,
      **zero** invented declarations across all 34 modules, and across **3,673 relocated lines**
      exactly **three** differing non-comment non-import lines, all permitted import rewrites.
- [x] **`runStage.mjs` never moved.** `run.sh` invokes it by literal path at 8 sites and a stale path
      there is a silent no-op exiting 0. Verified working as a subprocess via the literal path **and**
      through the `.claude/skills` symlink (exit 1 + usage on stderr, not a silent 0).
- [x] **Dispatch intact.** The review drove the real CLI: all 13 stages and all 14 bypass verbs
      dispatch to real logic, no fallthrough.
- [x] **The `runStage ↔ prepBatch ↔ dispatchBatch` cycle is gone** (Slice 1), and domain→entrypoint
      reverse dependencies have been **0** ever since. Zero production modules import the entrypoint.
- [x] **The ratchet bites.** Proven by mutate-observe-revert in Slice 0, then independently
      reproduced by the reviewer across six regression classes.
- [x] **Suite unchanged throughout**: 2 failed / 6,187 passed / 4 skipped. Both failures are
      pre-existing and unrelated (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`, the
      `qa-skill-enhancements-docs` workstream).

## Remaining (ordered)

- [ ] **Comment reconciliation — the biggest piece, and the only one with a deadline-ish quality.**
      `discovered-defects.md` D3–D10 catalogue **17 files** whose comments now misstate where code
      lives: "see X below" where X moved, or asserting survival of text that was deleted. Every one
      was recorded rather than fixed, because fixing a comment is a comment edit and the one rule
      forbade it. One mechanical pass closes the set.
      **D10 records the methodological trap**: the audit greps *identifiers*, so a comment saying
      "knowledge-save stage" in prose instead of `runKnowledgeSave` is invisible to it. Three defects
      survived eight audits that way. Grep prose descriptions too.
- [ ] **D1 — the highest-value one-line fix, and I would do it first.** `runStage.mjs` hand-rolls its
      main guard with `realpathSync` instead of the shared `lib/isMainModule.mjs`, and is **absent
      from `test-support/tests/mainGuardSymlink.test.mjs`'s `ENTRY_POINTS`** — the list that exists
      precisely to catch entrypoints that exit 0 when reached through this repo's `.claude/skills/`
      symlinks. The project treated "runStage.mjs never moves" as sacred and left the file's own
      reachability unguarded. One import swap plus one list entry.
- [ ] **The function-level work the decomposition did not do.** `runExecution` is still **565** lines
      and `runObjectCreation` **268** — they have their own files now, nothing more. The ratchet books
      **13 paths** in a `relocated` batch, created mid-project for violations carried forward by a
      structural move rather than introduced or absolved by it. "3,744 → 64" invites a reading the
      work does not support.
- [ ] **The other 45 oversized modules**, in the `deferred` batch (52 paths total). Untouched and out
      of this project's scope — frozen so they cannot grow. Largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `executionStage.mjs` 612, `dispatchBatch.mjs` 603.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated to this work, still gated on their own open questions.
      See `docs/handoffs/2026-07-27-bcin-8194-improvement-fixes.md`.

## Gotchas & landmines

- **`LEFTOVER_INBOX` makes three test files fail in the main checkout, and it is not a regression.**
  `skills/strategy-test/drafts/*` is **gitignored** (`.gitignore:88`) and `inbox.md` is untracked. The
  main checkout has ~1,655 lines of accumulated knowledge-capture notes; `bin/strategy-test-run begin`
  refuses to start with `{"ok":false,"error_code":"LEFTOVER_INBOX"}`, failing
  `seedIngestion.integration.test.mjs`, `runShDryRun.test.mjs` and `lib/strategy-test/tests/findingsSync.test.mjs`.
  Fresh worktrees have only `.gitkeep` and pass. **Do not delete that file** — it is the user's
  drafts. To get a clean run, use a fresh worktree.
- **`git stash` writes to a REPO-GLOBAL stack shared by every worktree** — not per-worktree. This repo
  carries 27 entries from other workstreams. A subagent stashed here despite an explicit prohibition;
  it recovered, but only because nothing else stashed in that window. Never stash in a shared
  worktree; commit instead. Verify with `git stash list --date=iso` that the newest entry predates
  today, not just that the count is unchanged — a push+pop pair leaves the count identical.
- **`--close-batch slice-N` is vacuous for an empty batch.** `slice-8` reports "fully compliant"
  because success removed `runStage.mjs` from the violation set, leaving zero paths to measure. The
  real proof is that **`runStage.mjs` appears nowhere in `baseline.json`**. Never cite a green
  `--close-batch` on an empty batch as evidence.
- **`assignedButNotAViolation` is diagnostic only.** `ratchet.mjs:196-198` computes it but excludes it
  from `ok`; `reportFormat.mjs` never prints it. Assigning a non-violating path passes silently. The
  batch definitions, not the machinery, are what keep `assignments.json` honest.
- **Plan symbol groupings derived from a declaration map are wrong wherever it matters.** Three slices
  had groupings that put functions with the wrong caller, and three had unlisted module-local
  dependencies (`spawnSignal`, `assertV3RolloutMode`, `closeOnceIfNeeded`) whose naive import-back
  would have re-created the cycle Slice 1 removed. **Run a call-graph recon before cutting** — see
  `progress.md` for the technique; it caught every one before a line was cut.
- **`runStage.mjs` has an import statement BELOW the function bodies** (`import { realpathSync }`),
  outside the top block every audit script parsed. It cost one missed dead import in Slice 5.
- **Verify byte-identity by reconstruction**, not inspection: delete the moved spans from the base
  file and diff the remainder — the only residual should be the import block. That catches reordering
  and comment-boundary clipping that reading past them will not.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect 2 failed / 6,187 passed — the two pre-existing `qaSkillDocumentationDiagrams` ones. If you see
five failing files instead, you are in the main checkout and hitting `LEFTOVER_INBOX`; use a fresh
worktree.

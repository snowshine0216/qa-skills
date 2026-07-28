# Handoff — runStage.mjs decomposition (COMPLETE) and its follow-ups

## Goal

Decompose `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` — the CLI entrypoint for the
13-stage qa-browser-test pipeline — and put the skill under a line-count ratchet so it cannot drift
again. **This is done and merged.** So are the two follow-ups it deliberately left behind (D1 and the
comment-reconciliation pass). This handoff exists for the work that is still genuinely open, and for
the gotchas a later session will otherwise rediscover.

## Branch + PR

All merged into `main` (at `b5cf5d5f`). No open branches; all worktrees removed.

| PR | What | Merged |
| --- | --- | --- |
| [#432](https://github.com/xuyin_mstr/qa-skills/pull/432) | Slice 0 — scope descriptor for `test-support/qpo-ratchet/`, seeded qa-browser-test baseline, enforcing gate | 2026-07-28 |
| [#433](https://github.com/xuyin_mstr/qa-skills/pull/433) | 8 dead imports out of `runStage.mjs` | 2026-07-28 |
| [#436](https://github.com/xuyin_mstr/qa-skills/pull/436) | Slices 1–8 — the decomposition itself, 34 new modules | 2026-07-28 |
| [#438](https://github.com/xuyin_mstr/qa-skills/pull/438) | **D1** — main guard onto `lib/isMainModule.mjs` + `ENTRY_POINTS` entry | 2026-07-28 |
| [#439](https://github.com/xuyin_mstr/qa-skills/pull/439) | **D3–D10** — the comment-reconciliation pass, 63 files, comments only | 2026-07-28 |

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

- [x] **`runStage.mjs`: 3,744 → 67 lines**, across 8 slices into **34 new modules**.
- [x] **The one rule held.** Pure structural movement only — moved bodies byte-identical modulo
      import lines. Verified by two independent mechanical passes: all **66** top-level functions
      present byte-identically modulo added `export`, **zero** invented declarations across all 34
      modules, and across **3,673 relocated lines** exactly **three** differing non-comment
      non-import lines, all permitted import rewrites.
- [x] **`runStage.mjs` never moved.** `run.sh` invokes it by literal path at 8 sites.
- [x] **Dispatch intact.** All 13 stages and all 14 bypass verbs dispatch to real logic.
- [x] **The `runStage ↔ prepBatch ↔ dispatchBatch` cycle is gone** (Slice 1); domain→entrypoint
      reverse dependencies have been **0** ever since.
- [x] **The ratchet bites.** Proven by mutate-observe-revert in Slice 0, independently reproduced by
      the reviewer across six regression classes.
- [x] **D1 — main-guard gap closed** (#438). The guard was **not** broken: it already realpath'd
      `argv[1]` rather than comparing raw strings, and answered a bare invocation with usage + exit 1
      through the literal path, the repo's `.claude/skills/` symlink, and a tmpdir repo-level symlink
      alike. What it lacked was a *test*, around a file the decomposition had just rewritten from
      3,744 lines to 64. Now on `lib/isMainModule.mjs` and listed in `mainGuardSymlink.test.mjs`'s
      `ENTRY_POINTS`. Proven to bite by mutate-observe-revert: the naive
      `` `file://${process.argv[1]}` `` form makes the symlinked invocation exit 0 with empty
      output — the exact silent no-op — and the new case fails.
- [x] **D3–D10 — comment reconciliation closed** (#439). **63 files, comments only**, mechanically
      verified (filtering the diff to non-comment lines yields nothing). D5/D6 item 2 stays retracted;
      re-read at HEAD, that sentence parses exactly as the retraction says.
- [x] **Suite**: 2 failed / **6,188** passed / 4 skipped on merged `main`. Both failures are
      pre-existing and unrelated (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`, the
      `qa-skill-enhancements-docs` workstream). Passing count rose 6,187 → 6,188: the new
      `ENTRY_POINTS` case. `npm run ratchet:qbt` exits 0.

## Remaining (ordered)

- [ ] **`repositoryBoundary.test.mjs`'s runStage.mjs scan is VACUOUS — the one thing #439 found and
      deliberately did not fix.** `skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs`'s
      case *"runStage.mjs no longer contains any quoted legacy-artifact path directive of its own"*
      scans `pipeline/runStage.mjs`, which is now header + imports + main guard. It passes because
      there is nothing left to scan, **not** because the Task 14 relocation held. The v1 review
      branch it was written to guard now lives in `review/reviewStage.mjs`. Repointing it is a *test*
      change and was kept out of a comments-only PR on the never-mix rule. The comment states the
      vacuity in place. **Smallest real piece of work left; do it first.** Whatever you repoint it
      at, prove it bites first (re-introduce a root `review_result.md` literal, watch it fail) — a
      boundary test that cannot fail is what created this item.
- [ ] **The function-level work the decomposition did not do.** `runExecution` is still **565** lines
      and `runObjectCreation` **268** — they have their own files now, nothing more. The ratchet books
      **13 paths** in a `relocated` batch, created mid-project for violations carried forward by a
      structural move rather than introduced or absolved by it. "3,744 → 67" invites a reading the
      work does not support.
- [ ] **The other 45 oversized modules**, in the `deferred` batch (52 paths total). Untouched and out
      of this project's scope — frozen so they cannot grow. Largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `executionStage.mjs` 612, `dispatchBatch.mjs` 603.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated to this work, still gated on their own open questions.
      See `docs/handoffs/2026-07-27-bcin-8194-improvement-fixes.md`.

## Gotchas & landmines

- **The ratchet counts COMMENT lines, in both module and function budgets.** A pure comment edit can
  trip it. #439's first draft tripped **15 module and 4 function regressions** purely by rewrapping
  comments. Every rewrite was compacted to be line-neutral rather than raising a baseline entry —
  D2 records the one hand-raise this project allowed, and there must not be a second. If you rewrite
  a comment inside an already-baselined module, **keep the line count identical**.
- **An identifier grep cannot find a stale comment written in prose.** D10 recorded this; #439
  confirmed it and found the gap far wider than recorded. The D3–D9 audits grepped `runStage\.mjs`
  or a moved symbol's name and found **17 files**. Re-running those *plus* a prose sweep found
  **63**. The sweep that works: for every comment containing `above`/`below`, mechanically check
  whether each identifier it names is actually declared **or** imported in that same file; plus grep
  the phrasings that name no identifier at all — `only caller is`, `sole caller`, `<X> stage`,
  `stays at the ... edge`.
- **Cite file+symbol, never a line number.** Every stale line-number citation the register recorded
  (D3's `:1088`/`:1102`, D5's `(2860)`/`(2200, 2479)`, D7's `~runStage.mjs:2337`) was already stale
  *before* the slice that noticed it. #439 removed them rather than updating them.
- **A "provenance" mention of `runStage.mjs` is usually correct; a "containment" mention is usually
  not.** After the decomposition the file holds only header + imports + `export { runReview }` +
  main guard. So *"Relocated verbatim from runStage.mjs"*, *"Task 6 does not modify runStage.mjs"*,
  *"drives runStage.mjs via spawnSync"*, and *"CLI adapter for runStage.mjs's `prep-batch` sub-verb"*
  are all still true and must be left alone. *"runStage.mjs's runExecution"* is not. #439's final
  audit turned on exactly this distinction.
- **`LEFTOVER_INBOX` makes three test files fail in the main checkout, and it is not a regression.**
  `skills/strategy-test/drafts/*` is **gitignored** (`.gitignore:88`) and `inbox.md` is untracked. The
  main checkout has ~1,655 lines of accumulated knowledge-capture notes; `bin/strategy-test-run begin`
  refuses to start with `{"ok":false,"error_code":"LEFTOVER_INBOX"}`, failing
  `seedIngestion.integration.test.mjs`, `runShDryRun.test.mjs` and `lib/strategy-test/tests/findingsSync.test.mjs`.
  Fresh worktrees have only `.gitkeep` and pass. **Do not delete that file** — it is the user's
  drafts. To get a clean run, use a fresh worktree.
- **`git stash` writes to a REPO-GLOBAL stack shared by every worktree** — not per-worktree. This repo
  carries 27 entries from other workstreams. Never stash in a shared worktree; commit instead. Verify
  with `git stash list --date=iso` that the newest entry predates today, not just that the count is
  unchanged — a push+pop pair leaves the count identical.
- **`gh pr merge --delete-branch` fails when a worktree still holds the branch**, with
  `fatal: 'main' is already used by worktree at ...`. **The merge itself still succeeds** — only the
  local cleanup fails. Confirm with `gh pr view <N> --json state,mergedAt` before assuming otherwise,
  then `git worktree remove` and `git branch -D` by hand.
- **`--close-batch slice-N` is vacuous for an empty batch.** `slice-8` reports "fully compliant"
  because success removed `runStage.mjs` from the violation set, leaving zero paths to measure. The
  real proof is that **`runStage.mjs` appears nowhere in `baseline.json`**. Never cite a green
  `--close-batch` on an empty batch as evidence.
- **`assignedButNotAViolation` is diagnostic only.** `ratchet.mjs:196-198` computes it but excludes it
  from `ok`; `reportFormat.mjs` never prints it. Assigning a non-violating path passes silently.
- **Plan symbol groupings derived from a declaration map are wrong wherever it matters.** Three slices
  had groupings that put functions with the wrong caller, and three had unlisted module-local
  dependencies (`spawnSignal`, `assertV3RolloutMode`, `closeOnceIfNeeded`) whose naive import-back
  would have re-created the cycle Slice 1 removed. **Run a call-graph recon before cutting.**
- **Verify byte-identity by reconstruction**, not inspection: delete the moved spans from the base
  file and diff the remainder — the only residual should be the import block.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect 2 failed / **6,188** passed — the two pre-existing `qaSkillDocumentationDiagrams` ones. If you
see five failing files instead, you are in the main checkout and hitting `LEFTOVER_INBOX`; use a
fresh worktree.

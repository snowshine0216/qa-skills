# Item 002 ship verdict

**PR:** [apps#207](https://github.com/xuyin_mstr/qa-skills/pull/207)
**Head:** `claude/xf-augmentation-002`
**Base:** `autodev/xf-augmentation-feature` ✅ (non-protected feature branch)
**State:** OPEN
**Opened:** 2026-05-21

## Diff summary

- ~650 LOC new/modified production code, ~650 LOC tests
- 3 new lib modules (`tokenBagOverlap.mjs`, `xfReservoirFilter.mjs`, `wikiScore.mjs`)
- 4 new test files (45 new tests)
- `cmd-retrieve.mjs`, `wikiRetrieval.mjs`, `catalogBuilder.mjs` extended
- 1 existing test assertion updated (`run-sh.test.mjs` for the spec-driven multi-input gate change) — documented in commit `66b3886`

## Ship-phase verification

- PR base verified as `autodev/xf-augmentation-feature` via `gh pr view 207 --json baseRefName` — NOT protected.
- 193/193 vitest green from `skills/strategy-knowledge/`.
- Item 001 backward-compat invariant verified live: `domain`+`operational`-only tree produces a content_hash byte-identical between runs and contains zero XF frontmatter keys.
- Multi-input gate exit code is 2 (matches new spec); enum-listing error on unknown `--type` / `--exclude-type`.

## Pre-merge gate inputs

| Required | Status |
|----------|--------|
| PR exists with correct base (non-protected) | ✅ |
| Implementation matches plan | ✅ |
| All 36 acceptance criteria covered | ✅ |
| `items/002-qa.md` PASS | pending |
| `items/002-review.md` PASS or PASS-WITH-NITS | pending |

## Notable for QA / review

1. **One existing test was edited** (`run-sh.test.mjs:140`) — the spec explicitly changes that test's asserted behavior. Reviewer should confirm this is in line with AC-CR-2/9 intent.
2. **Scope expansion documented in plan** — catalog entry shape extension was added in item 002 to surface XF frontmatter fields. Backward-compat invariant verified live; no XF keys leak into the catalog for non-XF trees.

## Adversarial check reminder

Per MASTER-PLAN: build a synthetic 3-article reservoir, assert retrieve with `--type cross_functional --keywords "X Y" --min-overlap 2 --include-universal` returns universal + matching domain-tagged only. Covered by `wikiRetrieval.xf.test.mjs`.

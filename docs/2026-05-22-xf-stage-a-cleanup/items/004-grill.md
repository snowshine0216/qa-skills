Verdict: PASS

**Item:** 004 — `content_hash` invariant verification + contingent guard
**Spec:** `docs/2026-05-22-xf-stage-a-cleanup/items/004-spec.md`
**Grill mode:** Autonomy override (no live operator; all recommendations auto-accepted per autodev directive)
**Date:** 2026-05-22

## Scope grilled

The spec is pure verification: it ships defensive invariant tests for `catalogBuilder.mjs` + a CONTEXT.md glossary entry + a grep evidence file. NO production code change in `skills/strategy-knowledge/scripts/lib/`. Five-grep empirical evidence (zero non-canonical `type:` values, zero `_*.md` files in `domain/` or `operational/`, zero historical adds of such files) justifies the no-code-change conclusion.

## Questions raised and resolved

Three new grill questions (this pass), captured as RD-16..RD-18 in the spec's new `## Resolved decisions (item-004 grill pass)` section. One AC clarified (AC-DOC-1 scope expanded to name two sites, not one). No spec lines struck — original 15 RDs all remain valid.

| RD | Question | Resolution |
|----|----------|------------|
| RD-16 | Is the `_`-prefix exclusion convention load-bearing? | **YES — two sites.** `catalogBuilder.mjs:30` AND `qa-plan-gap-miner/lib/loadExistingPatterns.mjs:13` apply the identical filter. The latter cites "item 001's underscore-prefix exclusion convention" in its comments. Two-site dependency confirms it's a project-wide rule. CONTEXT.md entry expanded to name BOTH sites. |
| RD-17 | Real-corpus tests vs synthetic fixtures? | **REAL-CORPUS WINS.** Synthetic loses the load-bearing signal (an invariant test must fail against the live corpus, not a frozen copy). Fixture drift critique mis-aimed because tests assert SHAPE not content. RD-9 missing-dir skip handles stripped CI. Affirms RD-2. |
| RD-18 | Any corner-case `_*.md` in scanned subdirs anywhere on disk? | **NO.** `_template*.md` files exist at: (a) `knowledge/_template.md` root-level (NOT scanned), (b) `skills/strategy-knowledge/knowledge/cross_functional/_template*.md` (skill-local, NOT the repo-root scan path). Repo-root `knowledge/cross_functional/` directory does NOT exist as of 2026-05-22 — `catalogBuilder.mjs:26` skips via `existsSync` guard. AC-T-3 correctly limits scan to `domain/` + `operational/`. |

## Edits applied to the spec

1. **New `## Resolved decisions (item-004 grill pass)` section** appended at end of spec (after existing `### Cross-references back to the spec` block), capturing RD-16..RD-18 with cross-references and the ADR re-check (0/3, no ADR).
2. **AC-DOC-1 scope clarification** documented inside the new section (no strike-through — original line was correct in intent, just narrower in cited scope; the new "Additions to AC text" block under RD-16 captures the expanded requirement).
3. No struck lines. Spec stayed internally consistent.

## Edits applied outside the spec

- **`CONTEXT.md`** — added one new term entry `_`-prefix exclusion under the "Wiki" section (after `Stage B byproduct fixtures`). Documents the project-wide convention, names BOTH enforcement sites (`catalogBuilder.mjs:30` + `loadExistingPatterns.mjs:13`), explains why it's silent, why `cross_functional/` is exempt from the AC-T-3 check, and lists three "avoid" synonyms that would mis-frame the rule.
- **`docs/adr/0007-*.md`** — NOT WRITTEN. Three-of-three ADR filter scored 0/3 (not hard to reverse, not surprising without context, no architectural trade-off). Per RD-6 / AC-DOC-2. Verified against the rule set used for item-003's ADR-0006 decision.

## ADR three-of-three filter (re-run for item-004 grill pass)

- (a) hard to reverse? **NO** — adding/removing a test or a glossary entry is trivial.
- (b) surprising without context? **NO** — "we ran 5 greps, found zero triggers, added defensive tests" is documentation, not a decision.
- (c) real trade-off? **NO** — alternatives all rejected with one-line rationales; no architectural commitment.
- **Result: 0/3. No ADR.**

## CONTEXT.md three-of-three filter (re-run for item-004 grill pass)

- (a) project-specific terminology? **YES** — the `_`-prefix exclusion is a project convention not present in standard `find`/`readdir` semantics.
- (b) collides with general meaning? **YES** — Unix readers expect `_*` to be a private-name marker at the filesystem level, not a per-tool catalog-exclusion rule.
- (c) future reader misunderstanding likely? **YES** — an article author who names a file `_my_draft.md` will see it silently vanish from search results with no runtime warning. Worse: the convention applies in two skills, so the same gotcha exists across gap-miner and strategy-knowledge.
- **Result: 3/3. Entry added.** Affirms RD-7.

## Net delta from grill pass

- `CONTEXT.md`: +1 term entry (~12 lines, including avoid list).
- `docs/2026-05-22-xf-stage-a-cleanup/items/004-spec.md`: +1 section (`## Resolved decisions (item-004 grill pass)`, ~50 lines).
- `docs/2026-05-22-xf-stage-a-cleanup/items/004-grill.md`: this file.
- `docs/adr/*`: no change.

## Verdict reasoning

Spec is fundamentally correct: pure verification, empirically grounded, no production code change. Grill surfaced one strengthening (RD-16 expands AC-DOC-1 to two sites), one reinforcement (RD-17 affirms real-corpus over synthetic), one corner-case clearance (RD-18 confirms no missed `_*.md` location). Zero spec lines struck. Production code stays untouched. PASS.

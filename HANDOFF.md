# Handoff Document
*Last updated: 2026-04-20 09:03 CST*

## Goal

Reduce noise in qa-browser-test **Stage 2 wiki retrieval** (observed on BCED-4945: 3 of 5 loaded articles were off-topic), and make **Stage 9 knowledge injection** gap-aware so the wiki doesn't accumulate near-duplicate articles. Add a real regression eval so the fix is verifiable.

**Branch:** `claude/serene-germain-acb10d` (worktree)
**Base:** `main` at `2722f7f` (clean — no commits ahead yet)

## Current Progress

### Design + Planning — COMPLETED

Plan written and saved (not yet committed):
[docs/superpowers/plans/2026-04-20-qa-browser-test-wiki-retrieval-accuracy.md](docs/superpowers/plans/2026-04-20-qa-browser-test-wiki-retrieval-accuracy.md)

10 TDD tasks split across three PR-sized chunks:
- **PR 1 (Tasks 1–5)** — Refined Stage-2 query + `minScore` filter + `knowledge_gaps.json`
- **PR 2 (Tasks 6–8)** — Gap-aware `buildCompilePrompt` + `injectKnowledge(runDir)` plumbing
- **PR 3 (Tasks 9–10)** — BCED-4945 regression eval fixture + SKILL.md doc update

### Implementation Phase — COMPLETED

12 commits on `claude/serene-germain-acb10d`. All 2573 tests pass (2 pre-existing failures in `runStageWiki.test.mjs` unrelated to this work).

## What Worked

- **Root-causing through code + telemetry** — read `wikiRetrieval.mjs` scoring (3 pts title / 2 pts per tag / 1 pt search_text), then traced the Stage-2 query builder in [runStage.mjs:178-188](skills/qa-browser-test/scripts/lib/runStage.mjs:178). The generic `categories + subcategories` dump is what lets "i18n" / "regression" / "library" tags over-match.
- **Separating scope from content for Stage 9** — `lessons_learned.md` is *content* (what was observed during execution); `knowledge_gaps.json` is *scope* (what's already covered vs. uncovered). They're orthogonal prompt inputs, not overlapping.
- **Making `minScore` a pure addition** — existing behavior unchanged when `minScore` is absent; facade passes through; telemetry gains `rejectedArticles` for visibility.

## What Didn't Work / Ruled Out

- **Drop generic words via stopword list alone** — wouldn't help because "library" is both a plan heading *and* a canonical tag. Solution: stopword list exempts canonical tags; additionally apply `minScore: 3` threshold on retrieval.
- **Have Stage 9 call Stage 2 retrieval again** — redundant I/O and risks divergence between plan-time and compile-time classification. Better to persist `knowledge_gaps.json` once in Stage 2 and consume it in Stage 9.
- **Put gaps into `lessons_learned.md`** — `lessons_learned.md` is executor-facing and rendered into the final report; mixing planning-time gap metadata into it would muddy its format. Separate JSON artifact is cleaner.

## Next Steps

### Immediate

Open PR from `claude/serene-germain-acb10d` → `main`.

```bash
git push -u origin claude/serene-germain-acb10d
gh pr create --title "fix(qa-browser-test): refined wiki retrieval + gap-aware injection"
```

### Optionally before PR

Manually replay Stage 2 against the real BCED-4945 plan to confirm only `prompt-file-import-datatransfer` loads (see Task 10 Step 5 of the plan).

## Key Files & Locations

### Created this session

- [docs/superpowers/plans/2026-04-20-qa-browser-test-wiki-retrieval-accuracy.md](docs/superpowers/plans/2026-04-20-qa-browser-test-wiki-retrieval-accuracy.md) — 10-task plan

### Files to create during implementation

- `skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs` — pure (`buildWikiQuery`, `classifyGaps`)
- `skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs`
- `skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs`
- `skills/qa-browser-test/scripts/test/fixtures/bced4945/` — 6 fixture articles + trimmed plan
- `skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs`
- `skills/strategy-knowledge/scripts/test/compilePromptBuilder.gapAware.test.mjs`
- `skills/strategy-knowledge/scripts/test/knowledgeInjector.gapAware.test.mjs`
- `lib/tests/wiki-retrieval.minScore.test.mjs`

### Files to modify

- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — add `minScore` option; return `rejectedArticles`; surface `score` + `matchedTerms` on each article
- `lib/wiki-retrieval.mjs` — pass-through `minScore`, `rejectedArticles`
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — `runKnowledgeRetrieval` uses `buildWikiQuery` and writes `context/knowledge_gaps.json`; Stage 7 per-scenario refresh (~line 917) uses the same builder; `runKnowledgeInjection` passes `opts.runDir` to `injectKnowledge`
- `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` — `buildCompilePrompt` gains optional `knowledgeGaps` param → emits `## Coverage Context` block
- `skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs` — read `<runDir>/context/knowledge_gaps.json`; pass to `buildCompilePrompt`
- `skills/qa-browser-test/SKILL.md` — update Stage 2 / Stage 9 descriptions

## Context & Notes

### Environment

- **Worktree:** `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/serene-germain-acb10d`
- **Branch:** `claude/serene-germain-acb10d` (clean, no commits ahead of `main`)
- **Node 22 required** (nvm): `source "$HOME/.nvm/nvm.sh" && nvm use 22`
- **Test runners:** `npx vitest run <path>` for single files; `npm test` for full suite
- **Auto mode is on** — user expects autonomous execution with minimal interruption

### Architectural decisions baked into the plan

1. **Scenario titles are the primary signal, not categories.** Generic plan headings (`Core Functional Flows`, `i18n`, `Regression`, `Compatibility`, `Performance`) over-match via tag-scoring. Stopword list drops them *unless* the token is in `CANONICAL_TAGS` (so "library", "prompt" stay).
2. **`retrieve()` defaults `minScore` to 0; `qa-browser-test` Stage 2/7 explicitly uses `minScore: 4`.** The stricter Stage-2 threshold is the shipped noise-reduction setting. Anything that only hits `search_text` via a single generic term should stay below that Stage-2 filter unless stronger title/tag evidence is present.
3. **`knowledge_gaps.json` is JSON, not Markdown.** `rawCollector` only copies `.md` — so it won't get muddled into `RAW INPUT`. `injectKnowledge` reads it separately and passes to `buildCompilePrompt` as prompt metadata.
4. **Gap seeds = multi-word phrases from scenario titles.** A seed is "covered" when ≥2 of its tokens overlap some retained article's `title + tags`. Uncovered seeds tell the compiler where to focus; covered seeds tell it where to `[[wikilink]]`.
5. **"SKIP: already covered" escape hatch.** When every gap seed is already covered, the prompt instructs the compiler to emit the literal `SKIP: already covered` string instead of a new article. Prevents duplicate insertion even if the mergeDetector misses.

### Relationship between `lessons_learned.md` and `knowledge_gaps.json`

Orthogonal inputs to Stage 9:
- `lessons_learned.md` = content source (what was observed during execution; picked up by `rawCollector` into `RAW INPUT`).
- `knowledge_gaps.json` = scope signal (covered vs. uncovered seeds; embedded as `## Coverage Context` in the prompt).

The LLM uses lessons for *what to write* and gaps for *what to keep vs. wikilink vs. skip*.

### User preferences observed

- Terse replies preferred; match the tone.
- Auto mode expected — keep interruptions minimal.
- User thinks in terms of "reduce noise + add real eval" — every plan needs a measurable regression test, not just unit tests.

### Upstream pointers worth re-reading before Task 4

- Existing Stage-2 query builder: [skills/qa-browser-test/scripts/lib/runStage.mjs:178-188](skills/qa-browser-test/scripts/lib/runStage.mjs:178)
- Retrieval scoring rules: [skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs:151-163](skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs:151)
- Existing integration-test pattern (subprocess + KNOWLEDGE_DIR env): [skills/qa-browser-test/scripts/test/runStageKnowledgeRetrieval.test.mjs:57-203](skills/qa-browser-test/scripts/test/runStageKnowledgeRetrieval.test.mjs:57)
- Stage-9 compile prompt: [skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs:24-53](skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs:24)

### Restart phrase for the next session

> *"Continue from HANDOFF.md — implement the wiki retrieval accuracy plan via subagent-driven-development, starting with Task 1."*

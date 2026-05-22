# Code Review — Item 002: strategy-knowledge XF retrieval flags

**Date:** 2026-05-21
**PR:** #207 — branch `claude/xf-augmentation-002` vs `autodev/xf-augmentation-feature`
**Reviewer:** code-review subagent (autodev pipeline)
**Verdict:** PASS-WITH-NITS

---

## Summary

The implementation is clean, correct, and spec-complete. All 193 tests pass (28 files). No blockers found. No latent bugs found after deep inspection of the five review priorities. Three cosmetic nits.

**Counts:** blockers=0 / latent=0 / nits=3

---

## Findings

### Blockers
_None._

### Latent bugs
_None._ All five priority checks came up clean (detailed in Spot-checks below).

### Nits

**N-1 — `tokenBagOverlap.mjs:25` — `let text` can be a const + ternary**
The multi-branch assignment to `let text` is the only non-accumulator `let` in the pure helpers. It could be written as a single `const text = typeof input === 'string' ? input : Array.isArray(input) ? input.join(' ') : Array.from(input).join(' ')` after the early `instanceof Set` guard, making the immutability intent explicit. Not a correctness issue; the current code is idiomatic for the conditional-branches pattern and CLAUDE.md explicitly exempts accumulators. Cosmetic only.

**N-2 — `xfReservoirFilter.mjs:32` — `scoreEntry` passed as a parameter (dependency injection) adds cognitive distance**
`buildScoredEntries` receives `scoreEntry` as its fifth argument rather than importing it directly. This was done to keep `xfReservoirFilter.mjs` free of a circular import chain (xfReservoirFilter ← wikiRetrieval ← wikiScore, and xfReservoirFilter uses scoreEntry from wikiScore). However, since `wikiScore.mjs` has no imports from `xfReservoirFilter.mjs` or `wikiRetrieval.mjs`, a direct import `import { scoreEntry } from './wikiScore.mjs'` inside `xfReservoirFilter.mjs` would be clean and would eliminate the parameter-passing coupling. Purely cosmetic — the current pattern works and is tested.

**N-3 — `cmd-retrieve.mjs:124` — `queryLabel` fallback string `'(keywords)'` when both `query` and `keywords` are null is unreachable**
The multi-input gate (line 94) guarantees at least one of `query`, `keywords`, or `hasUniversalOnlyMode` is truthy by the time line 124 is reached. When `hasUniversalOnlyMode` is the gate-passer (no query, no keywords), `queryLabel` falls to `'(keywords)'`, which is slightly misleading (no keywords were given). Minor clarity issue; no functional impact.

---

## Spot-checks

### 1. Tokenizer purity and edge cases
- `tokenize(null)` / `tokenize(undefined)`: line 24 — `if (input == null) return new Set()`. No throw. ✓
- `tokenize('')`: `'' .toLowerCase().split(...)` produces `['']`; the `if (tok)` filter drops the empty string. Returns empty Set. ✓
- Non-ASCII: regex `/[^a-z0-9]+/` is ASCII-only by design. `café` → `caf` (é is stripped via the regex). No crash. ✓
- Pure: `out` is constructed and returned new every call; input is never mutated. ✓

### 2. `overlapCount` — set-intersection cardinality
Mental test with `left = Set(['a','b'])`, `right = Set(['a','b','c'])`:
- smaller = `left` (size 2 ≤ size 3), larger = `right`
- loop: `'a'` in right → n++; `'b'` in right → n++
- returns `2` ✓ (set-intersection cardinality, not multiset)

### 3. `xfReservoirFilter` — universal-tier bypass and fallback
- Universal path (`isUniversal=true`): line 75–79 — only pushed when `includeUniversal` is true, otherwise skipped via `continue`. Correctly bypasses `--min-overlap`. ✓
- When `--include-universal` is NOT set and entry is universal: `includeUniversal=false` → not pushed → dropped. ✓
- Domain article with no `applies_to_keywords` field (`!hasKwField`): line 84 — `continue` (dropped). ✓
- Empty `keywords` Set (universal-only mode): line 88 — `if (keywords.size === 0) continue` drops all domain-tagged entries. ✓

### 4. `cmd-retrieve` multi-input gate fires before reading knowledge directory
Code flow: arg parsing → `--type` validation (line 62) → `--exclude-type` validation (line 68) → `--min-overlap` parsing (line 79) → multi-input gate (line 94) → THEN `await retrieve(...)` (line 101). The multi-input gate exits at step 5, before any I/O. ✓

### 5. `catalogBuilder` content_hash invariant
The XF field addition pattern (lines 86–101) uses `entry.key = value` conditional assignment AFTER the base `entry = { ...10 fields... }` object is constructed. Fields are only added when source frontmatter has them — absent fields are not present-with-null. For a domain+operational-only tree, no XF keys are ever set on any entry → `JSON.stringify(entries)` is byte-identical to the pre-002 baseline → `content_hash` is preserved. ✓

Entry field order is stable: base 10 fields first (slug, title, type, tags, status, search_text, body_path, created_at, updated_at, source), then the three XF fields appended in order (applies_to_keywords, tier, minimum_keyword_overlap) only when present. V8/Node preserves insertion order for string-keyed properties. ✓

Test `catalogBuilder.xfFields.test.mjs:53` explicitly asserts `'applies_to_keywords' in e === false` for domain+operational trees. ✓

### 6. The one test edit (`run-sh.test.mjs:140`, commit `66b3886`)
Spec AC-CR-9 requires exit code `2` (not `1`) and the error message `at least one of --query or --keywords`. The old test asserted exit code `1` and `--query is required`. The new assertion precisely matches the spec AC-CR-2/9 behavior change. The description is clear and cites the spec ACs. This is a legitimate spec-driven update. ✓

### 7. FP-style compliance
- All pure helpers (`tokenize`, `countOverlap`, `scoreEntry`, `filterByTokenBag`, `buildScoredEntries`) return new values; no caller-owned data is mutated.
- `let` usages: three instances, all for loop accumulators or conditional multi-branch assignment — all permitted under CLAUDE.md.
- No module-level mutable state in any new file. ✓

### 8. No LLM in retrieval (ADR-0002)
`grep -rn "spawn|SPAWN_BRIDGE|runSubagent|llm|embedding"` over all four new/modified lib files returns zero matches. ✓

### 9. Module line counts
- `wikiRetrieval.mjs`: 192 lines (under 200-line soft target)
- `xfReservoirFilter.mjs`: 110 lines ✓
- `wikiScore.mjs`: 44 lines ✓
- `tokenBagOverlap.mjs`: 64 lines ✓
- `catalogBuilder.mjs`: 152 lines ✓
- `cmd-retrieve.mjs`: 132 lines ✓

All under 200-line soft target. `wikiRetrieval.mjs` at 192 is within the target — the extraction to `xfReservoirFilter.mjs` and `wikiScore.mjs` kept it compliant.

### 10. No feature coupling / forbidden strings
Grep over all new source files for forbidden tokens (`personal view`, `dark mode`, `ios`, `image`, `dossier`, `shortcut`, `library mobile`, `selkey`): only match is `// images` in an inline regex comment in `catalogBuilder.mjs:147` (unrelated to the XF changes, pre-existing). Domain strings (`cross_functional`, `applies_to_keywords`, `tier`, `universal`) are acceptable domain language. ✓

### 11. Imports from item 001 — no redeclarations
`ARTICLE_TYPES` and `isValidArticleType` are imported from `./articleFrontmatter.mjs` in both `catalogBuilder.mjs:10` and `cmd-retrieve.mjs:6`. Neither file redeclares them. ✓

### 12. Scope creep check
All diff paths are in the spec §3 "Files in scope" list. `xfReservoirFilter.mjs` is explicitly listed as an optional extraction module per AC-X-3. Doc files (`002-plan.md`, `002-spec.md`, `PROGRESS.md`) are autodev scaffolding, not functional scope. No out-of-scope files touched. ✓

---

## Reasoning

The two most-likely latent bugs were the content_hash invariant (absent fields must be truly absent, not null) and the universal-tier bypass correctness. Both verified clean. The conditional field-assignment pattern in `catalogBuilder.mjs` correctly produces field-absent entries for non-XF trees. The `filterByTokenBag` universal logic correctly uses `continue` semantics so the universal path exits the entry's processing before any overlap logic runs.

The `let` in CLAUDE.md is the only FP-style concern, and all three instances meet the "accumulator where reduce would be awkward" exemption. No shared mutable state anywhere.

The single test edit is spec-driven and correct. The description comment is adequate.

PASS-WITH-NITS: nits N-1 and N-3 are one-liner fixes if desired; N-2 is a refactor option that could be addressed in a follow-up. None block merge.

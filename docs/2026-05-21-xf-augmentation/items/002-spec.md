# Item 002 spec — strategy-knowledge XF retrieval flags

**Date:** 2026-05-21
**Backlog item:** 002 of 5 (see [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md))
**Source spec:** [§6.2 Phase 4.5 retrieval call shape](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#62-inputs-built-by-runphasemjs), [§6.7 "Empty reservoir (day 0)"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#67-failure-modes-and-guards), [§7.1 Stage A row "strategy-knowledge new flags"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#71-stage-a--build-the-tools), [§8.1 "Retrieval contract"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#81-decisions-made-during-grilling-beyond-the-original-five-open-questions)
**ADRs:** [ADR-0001](../../adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md), [ADR-0002](../../adr/0002-deterministic-token-bag-retrieval-for-xf-patterns.md)
**Status:** spec — ready for plan authoring
**Predecessor / successor:** depends on item 001 (which added `ARTICLE_TYPES`, `isValidArticleType`, the `knowledge/cross_functional/` subdir scan, and the `_` prefix exclusion). Unblocks item 004 (QPO Phase 4.5 calls these flags).

---

## 1. Goal

Add the deterministic retrieval surface that QPO Phase 4.5 needs to fetch the XF reservoir without an LLM: five new flags on the existing `retrieve` command — `--type`, `--exclude-type`, `--keywords`, `--min-overlap`, `--include-universal` — plus the token-bag overlap engine they drive, exactly as specified in ADR-0002. The contract: lowercased non-alphanumeric tokenization, distinct-set intersection cardinality (not multiset), universal-tier bypass for `applies_to_keywords: []`, no LLM anywhere in the path. Existing `--query` flag and every existing retrieve consumer (Phase 0 wiki-context retrieval, ad-hoc `run.sh retrieve --query`) continue to behave identically — every new behavior is opt-in via flag. An empty reservoir is a valid first-class outcome: zero matching articles returns `{ articles: [], warnings: [] }` deterministically with no LLM fallback, satisfying source spec §6.7 "Empty reservoir (day 0)".

## 2. Acceptance criteria

Each criterion is testable by a unit test, an integration test using `mkdtempSync` real temp dirs, or a subprocess-smoke test via `spawnSync(process.execPath, ...)`. Source spec / ADR citation parenthesized.

### Token-bag overlap helper (`tokenBagOverlap.mjs` — new sibling module)

1. **AC-TB-1:** A new pure module `skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` exports two pure functions: `tokenize(input)` and `countOverlap(leftTokens, rightTokens)`. Both are deterministic, side-effect-free, and have no imports outside `node:` builtins (none needed). (CLAUDE.md FP-style, ADR-0002 "deterministic only".)
2. **AC-TB-2:** `tokenize(input)` accepts a string OR an array of strings. For an array, it joins on whitespace before splitting. The function: (a) lowercases the joined string, (b) splits on the regex `/[^a-z0-9]+/` (matches any run of non-alphanumeric ASCII), (c) filters out empty tokens, (d) returns a `Set<string>` of distinct tokens. Example: `tokenize("Personal-View, dark_mode iOS!")` returns `Set(['personal', 'view', 'dark', 'mode', 'ios'])`. (ADR-0002 step 1+2+3 — "lowercased, alphanumeric-split tokens".)
3. **AC-TB-3:** `tokenize(undefined)`, `tokenize(null)`, `tokenize('')`, and `tokenize([])` each return an empty `Set`. No throw. (Defensive: callers may pass `entry.applies_to_keywords` which can be `undefined` for non-XF articles, `[]` for universal-tier articles, or absent altogether on a typo'd article.)
4. **AC-TB-4:** `countOverlap(leftTokens, rightTokens)` accepts two `Set<string>` inputs and returns an integer ≥ 0 — the cardinality of the set-intersection (NOT bag intersection: if `left = Set(['a', 'b'])` and `right = Set(['a', 'a', 'b'])` — note that `right` is a Set so it really only has two members — the result is `2`). (ADR-0002 step 3 — "Count distinct shared tokens".)
5. **AC-TB-5:** `countOverlap` accepts the two operands in either order and returns the same value (commutative). Empty input on either side returns `0`. The function does not mutate either input (verifiable by capturing `Array.from(set)` before/after and asserting equality).
6. **AC-TB-6:** Deterministic across runs and platforms: calling `tokenize` and `countOverlap` with identical inputs produces byte-identical output (same Set membership). Verified in tests by running the same fixture twice and asserting `Array.from(set).sort()` equality. (ADR-0002 consequence "Retrieval is debuggable, fast, and identical across runs.")

### Catalog-entry shape extension (`catalogBuilder.mjs`)

Source spec §6.2 calls for filtering articles whose **frontmatter** `applies_to_keywords` overlaps with a feature keyword bag at ≥ `minimum_keyword_overlap`. The current catalog entry (per `catalogBuilder.mjs` lines 71–82, examined for this spec) does not surface those fields. Item 001 added the third-type scan but kept the entry shape unchanged. Item 002 must extend the entry shape so retrieval can filter without re-reading every article file off disk.

7. **AC-CB-1 (002):** `buildCatalog` writes three new fields onto every entry when the source frontmatter has them, copying them verbatim:
   - `applies_to_keywords` — kept as an array of strings. Absent / non-array frontmatter value → field omitted from the entry (NOT serialized as `null` or `[]`, to preserve byte-identical `content_hash` on trees that contain only `domain` + `operational` articles per the item-001 invariant AC-CB-4).
   - `tier` — kept as a string. Absent → field omitted.
   - `minimum_keyword_overlap` — kept as a number. Frontmatter scalars currently parse as strings (per `articleFrontmatter.mjs:parseValue`); the catalog builder coerces this single field via `Number()` and emits the result only if it is a finite positive integer. Absent / non-numeric / ≤ 0 → field omitted; one warning per offending file added to `warnings` (`<body_path>: minimum_keyword_overlap is not a positive integer — falling back to per-call --min-overlap`).
8. **AC-CB-2 (002):** Backward compatibility from item-001 AC-CB-4 is preserved. A knowledge tree containing only `domain/` + `operational/` articles (no XF frontmatter keys) produces a catalog whose entry-array JSON byte-stringifies identically to the post-001 baseline — the three new fields are *omitted* (not present-with-null) when their source frontmatter is missing. Verifiable by capturing `content_hash` of the same fixture before and after item 002 lands and asserting equality. (MASTER-SPEC Acceptance criterion #3.)
9. **AC-CB-3 (002):** Entry-field order remains stable: existing fields come first in their established order, then the three new optional fields appended only when present, in this order: `applies_to_keywords`, `tier`, `minimum_keyword_overlap`. Order matters because `JSON.stringify(entries)` drives `content_hash`. (ADR-0002 "identical across runs".)

### `cmd-retrieve.mjs` flag surface

10. **AC-CR-1:** Five new long flags are accepted by `cmd-retrieve.mjs`:
    - `--type <article-type>` (was previously a hint with no enum check; now enum-validated)
    - `--exclude-type <article-type>` (new)
    - `--keywords "<bag>"` (new; may take quoted whitespace-separated terms or comma-separated terms — tokenizer normalises both)
    - `--min-overlap <N>` (new; integer ≥ 0)
    - `--include-universal` (new; boolean)
    - Each flag is parsed with the same `args[i] === '--flag' && args[i + 1]` pattern already in `cmd-retrieve.mjs` (lines 34–39). Order of flags on the command line is irrelevant. (§6.2 example invocation.)
11. **AC-CR-2 (`--query` becomes optional):** `--query` is no longer mandatory; either `--query` OR `--keywords` (or both, or neither — see AC-CR-9 for the "neither" case) is accepted. The current `Error: --query is required` exit path is replaced. When `--keywords` is provided without `--query`, retrieval runs the token-bag pipeline only and the legacy `scoreEntry` keyword-search path is bypassed. When `--query` is provided without `--keywords`, behavior is byte-identical to today (legacy path, no token-bag work). When both are provided, token-bag filtering runs first, then `scoreEntry` ranks the survivors by query terms; the union of matched terms surfaces in `matchedTerms`. (Backward compatibility for non-XF consumers; QPO Phase 0 uses `--query` only.)
12. **AC-CR-3 (`--type` enum validation):** `--type <v>` where `v` is not in the exported `ARTICLE_TYPES` (added in item 001) exits with code `2` and stderr `Error: --type must be one of domain, operational, cross_functional`. Today `--type` accepts any string silently — this tightening is permissible because no existing consumer in the repo passes an invalid value (verified by grep). Backward-compatible callers passing `--type domain` / `--type operational` are unaffected. (Validation hygiene; reuses item-001 `isValidArticleType`.)
13. **AC-CR-4 (`--exclude-type` enum validation):** `--exclude-type <v>` where `v` is not in `ARTICLE_TYPES` exits with code `2` and stderr `Error: --exclude-type must be one of domain, operational, cross_functional`. Passing both `--type X --exclude-type X` exits with code `2` and stderr `Error: --type and --exclude-type cannot both be '<X>'` (defensive — would otherwise silently return zero results). Passing `--exclude-type Y --type X` where `X ≠ Y` proceeds normally.
14. **AC-CR-5 (`--min-overlap` parsing):** `--min-overlap <N>` parses to an integer via `parseInt(arg, 10)`; non-numeric or negative values exit with code `2` and stderr `Error: --min-overlap must be a non-negative integer`. `0` is accepted (means "no overlap floor — any domain-tagged article matches if it has any overlap; used in conjunction with `--include-universal` to retrieve absolutely everything cross_functional").
15. **AC-CR-6 (`--min-overlap` default rule — see OQ 1):** Default value is `1` for the general case. Default is `2` ONLY when `--type cross_functional` AND `--keywords` are both passed without an explicit `--min-overlap`. The "2 for XF" default mirrors the source spec §6.2 example (`--min-overlap 2 --include-universal` is the QPO Phase 4.5 call). Documented in `--help` output and the inline help comment. The plan author may flip this to "always 1 by default; callers explicitly pass 2" — both routes are AC-equivalent so long as the source spec §6.2 example produces the same reservoir.
16. **AC-CR-7 (`--include-universal` semantics):** `--include-universal` is meaningful only in combination with `--type cross_functional`. Passing it with any other `--type` value (or without `--type`) is silently a no-op (no error — keeps the flag composable). When `--type cross_functional --include-universal` is passed, any entry whose `applies_to_keywords` is missing OR an empty array is added to the result regardless of `--min-overlap` or `--keywords`. (ADR-0002 "Universal-tier articles (`applies_to_keywords: []`) bypass the check.")
17. **AC-CR-8 (`--keywords` tokenization):** `--keywords "<bag>"` is tokenized via the same `tokenize(...)` helper as `applies_to_keywords` (AC-TB-2). Therefore `--keywords "Personal-View, dark_mode iOS!"` produces the same Set as `--keywords "personal view dark mode ios"`. No special-casing; the tokenizer is the single source of truth. (ADR-0002.)
18. **AC-CR-9 (no-keyword, no-query call):** Calling `cmd-retrieve.mjs <dir>` with no `--query`, no `--keywords`, but with `--type cross_functional --include-universal` returns ONLY universal-tier articles (because the token-bag filter degenerates to "overlap ≥ 0" but `--include-universal` is the universal-pass criterion). Calling with no `--query`, no `--keywords`, and no flags exits with code `2` and stderr `Error: at least one of --query or --keywords (or --include-universal with --type) is required`. (Defensive; the current code's `Error: --query is required` is replaced with this clearer multi-input gate.)

### `wikiRetrieval.mjs` engine additions

19. **AC-WR-1:** A new `opts` field `keywords` (type: `Set<string>` OR `string`) is accepted by `retrieve(knowledgeDir, query, opts)`. When passed as a string, the function internally calls `tokenize(opts.keywords)` to coerce to a Set. When passed as a Set, it's used directly. (Convenience for both CLI and programmatic consumers.)
20. **AC-WR-2:** A new `opts.excludeType` field accepts a single string. Eligibility filter (today `e => { if (...status...) return false; if (type && e.type !== type) return false; return true }`) is extended with `if (excludeType && e.type === excludeType) return false`. Order of filters is: status → type → excludeType. (Source spec §6.2 Phase 0 retrieval scoping.)
21. **AC-WR-3:** A new `opts.minOverlap` field accepts a non-negative integer (default `0` from the engine's perspective — the CLI is responsible for applying the `1` / `2` defaults from AC-CR-6). When `opts.keywords` is a non-empty Set, the engine filters eligible entries:
    - If entry has no `applies_to_keywords` and `includeUniversal` is `false`: dropped.
    - If entry has `applies_to_keywords: []` (universal tier) and `includeUniversal` is `true`: retained, bypasses min-overlap.
    - If entry has `applies_to_keywords: [...]` (domain-tagged): `tokenize(entry.applies_to_keywords)` produces the right side; the per-entry threshold is `Math.max(opts.minOverlap, entry.minimum_keyword_overlap ?? 0)` (the article may set a stricter minimum in its frontmatter, per ADR-0002 "default 2" being a per-article tunable). Retained iff `countOverlap(opts.keywords, tokenize(entry.applies_to_keywords)) >= threshold`.
    - When `opts.keywords` is empty (or absent) and `opts.type === 'cross_functional'` with `opts.includeUniversal === true`: only universal-tier entries are retained; domain-tagged entries drop because there's nothing to overlap.
22. **AC-WR-4:** A new `opts.includeUniversal` field (boolean, default `false`) drives the universal-tier bypass per AC-WR-3.
23. **AC-WR-5:** Scoring interaction with token-bag filtering:
    - When `opts.keywords` is set and `query` is empty: surviving entries score `1` each (same convention as the current "empty query" branch at `wikiRetrieval.mjs:118-120`), and the top-`limit` are returned. `matchedTerms` is populated with the actual overlapping tokens (so consumers can show *why* an article matched).
    - When both `opts.keywords` and `query` are set: token-bag filter runs first, then `scoreEntry(entry, queryTerms)` ranks survivors. `matchedTerms` is the union (set) of overlap tokens and scored-query terms.
    - When only `query` is set (no `opts.keywords`): byte-identical behavior to today.
24. **AC-WR-6:** Telemetry write (`writeTelemetry` at `wikiRetrieval.mjs:219-231`) is extended to record one additional field: `mode` ∈ `{'query', 'keywords', 'query+keywords'}`. The `type` field continues to record `opts.type`. No new top-level file; same `_retrieval.log.jsonl`. (Failure remains silent per existing pattern.)
25. **AC-WR-7 (empty-reservoir determinism):** When token-bag filtering produces zero survivors (e.g., the catalog has no `cross_functional` articles, OR none of their `applies_to_keywords` overlaps with `opts.keywords` at ≥ threshold AND `opts.includeUniversal` is `false` OR there are no universal-tier entries to bypass), `retrieve` returns `{ articles: [], rejectedArticles: [], warnings: [...existing warnings...], stale }` — no throw, no LLM call, no "fallback to ranked match" branch. (Source spec §6.7 "Empty reservoir (day 0)" — "audit section renders literal 'Patterns evaluated: 0'; plan otherwise unchanged. No special-case code.")

### `run.sh` wiring

26. **AC-SH-1:** `run.sh` retrieve sub-command forwards `$@` to `cmd-retrieve.mjs` unchanged. The new flags need zero `run.sh` edits, because `case "retrieve") node "$SCRIPT_DIR/lib/cmd-retrieve.mjs" "$KNOWLEDGE_DIR" "$@"` already passes everything through. Verified by reading `skills/strategy-knowledge/scripts/run.sh:54-56` for this spec. This AC exists as an explicit non-change to prevent the impl agent from "improving" `run.sh`.

### Help / docs

27. **AC-H-1:** `cmd-retrieve.mjs:usage()` is updated to document all five new flags (with one-line description each) plus the new "either `--query` or `--keywords` required" rule. Examples block adds one line: `run.sh retrieve --type cross_functional --keywords "personal-view dark-mode" --min-overlap 2 --include-universal --json`. The new help is exercised by a `--help` subprocess test (exit code 0; stderr empty; stdout contains each new flag literal).

### Test coverage (TDD-ordered)

28. **AC-T-1:** New unit test file `skills/strategy-knowledge/scripts/test/tokenBagOverlap.test.mjs` covers AC-TB-1..6 with pure inputs (no fs, no spawn). Cases include the ADR-0002 worked example (`"Personal-View dark_mode iOS!"` → 5 tokens), commutativity, immutability (assert input Sets unchanged after `countOverlap`), and ASCII-fold edge cases (mixed case, punctuation, digits, multi-byte chars round-tripping to empty tokens — the regex `/[^a-z0-9]+/` is ASCII-only by design).
29. **AC-T-2:** New unit/integration test file `skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs` covers AC-WR-1..7. Uses `mkdtempSync` to seed a synthetic `knowledge/cross_functional/` tree (3 articles: 1 universal with `applies_to_keywords: []`, 1 domain-tagged matching at overlap 3, 1 domain-tagged matching at overlap 1) plus the adversarial-check setup from MASTER-PLAN row 002 (the QA phase will exercise this exact fixture). Tests assert: (a) `--type cross_functional --keywords "X Y" --min-overlap 2 --include-universal` returns universal + the overlap-3 article; (b) the overlap-1 article is filtered out; (c) zero universal articles + zero matches returns `articles: []` with no error; (d) the per-article `minimum_keyword_overlap` taking precedence when stricter than `--min-overlap`.
30. **AC-T-3:** New subprocess-smoke test file `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs` (file does not exist today — confirmed; this is a fresh test surface) covers AC-CR-1..9 + AC-H-1 via `spawnSync(process.execPath, [CMD, ...args])`. Each test asserts (i) exit codes, (ii) stderr contents for rejection paths, (iii) stdout JSON shape for the `--json` path. Subprocess-driven so the main guard at the bottom of `cmd-retrieve.mjs` is exercised, per CLAUDE.md "subprocess smoke tests for CLI entry points".
31. **AC-T-4:** New integration test file `skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs` covers AC-CB-1..3 (002): seed a temp tree with one XF article carrying `applies_to_keywords`, `tier`, `minimum_keyword_overlap`; assert the resulting catalog entry has those three fields; assert backward compat by also seeding a tree with no XF fields and verifying byte-equal entries with the item-001 catalog snapshot. May extend the existing `catalogBuilder.test.mjs` instead — plan author's call; the spec accepts either route.
32. **AC-T-5:** All new tests pass under `npm test` from `skills/strategy-knowledge/`. Existing vitest suite remains green — no assertion in any pre-002 test file is modified (only additions allowed). Verifiable by `git diff --stat skills/strategy-knowledge/scripts/test/` showing no modifications to pre-002 test files, only additions.

### Cross-cutting

33. **AC-X-1:** No new top-level npm dependency is added. `tokenBagOverlap.mjs` is zero-dependency. (CLAUDE.md "no new top-level dependencies".)
34. **AC-X-2:** No LLM call, no embeddings, no model dispatch anywhere on the retrieval path. Verifiable by grep: `grep -rE "(SPAWN_BRIDGE|runSubagent|spawn_manifest)" skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` returns zero matches after the change. (ADR-0002 "no LLM at retrieval layer; deterministic only".)
35. **AC-X-3:** Every changed `.mjs` file stays under the CLAUDE.md soft target of < 200 lines after the change. `tokenBagOverlap.mjs` is new and tiny (≤ 40 lines). `cmd-retrieve.mjs` grows from ~72 lines to ~140 lines (still under). `wikiRetrieval.mjs` grows from ~232 to ~280 lines — over the soft target. **Mitigation:** the plan author extracts the token-bag filter branch into a small sibling helper module (`xfReservoirFilter.mjs` or similar), keeping `wikiRetrieval.mjs` under 200 lines. The exact split is the plan author's call; the spec only requires that no file in scope cross 200 lines after this item lands.
36. **AC-X-4:** No code in `skills/strategy-knowledge/scripts/lib/` contains any feature-name string, domain keyword, or hardcoded pattern name. The string `cross_functional` is domain-language (an article-type enum value, not a feature name) and is allowed. The strings in MASTER-SPEC's forbidden-tokens seed list (`personal view`, `dark mode`, `ios`, `image`, `dossier`, `shortcut`, `library mobile`, `selkey`) MUST NOT appear in source or in `_template*.md` files added by item 001. (MASTER-SPEC Acceptance criterion #2; the `noFeatureCoupling.test.mjs` guard ships in items 003 and 005 against gap-miner and QPO — not against strategy-knowledge — but the discipline applies.)

## 3. Files in scope

Exactly these paths may be touched. Anything not on the list is out of scope; if the plan author finds they need to touch something else, that signals a re-scope, not silent inclusion.

**Modified:**
- `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` — add the five flags, the enum validations, the multi-input gate, the help update. Backward-compatible: `--query` continues to work as a single-input mode.
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — accept `keywords`, `excludeType`, `minOverlap`, `includeUniversal` in `opts`. Add the token-bag filter branch (likely extracted to a sibling per AC-X-3). Extend telemetry record with `mode`.
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` — surface `applies_to_keywords`, `tier`, `minimum_keyword_overlap` on entries when present in frontmatter. Maintain field-order discipline (AC-CB-3 (002)).

**Added:**
- `skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` — pure helper: `tokenize(input)` + `countOverlap(left, right)`. ADR-0002 token-bag contract.
- `skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs` *(if the plan author extracts the filter from `wikiRetrieval.mjs` to keep that file under 200 lines; otherwise inlined into `wikiRetrieval.mjs` — plan author's call per AC-X-3)*.
- `skills/strategy-knowledge/scripts/test/tokenBagOverlap.test.mjs` — AC-TB-1..6.
- `skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs` — AC-WR-1..7.
- `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs` — AC-CR-1..9, AC-H-1.
- `skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs` *(or extension of `catalogBuilder.test.mjs` — plan author's call per AC-T-4)*.

**Read-only (referenced for context, not modified):**
- `skills/strategy-knowledge/scripts/run.sh` (AC-SH-1 — explicit no-change).
- `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` (consume `ARTICLE_TYPES`, `isValidArticleType`; do NOT modify — item 001 owns it).
- `skills/strategy-knowledge/scripts/lib/catalogWriter.mjs` (rides through the new fields transparently).
- `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs`, `cmd-init.mjs`, `cmd-list.mjs`, `cmd-reindex.mjs`, `cmd-scan.mjs`, `cmd-collect.mjs`, `cmd-fuse.mjs` — out of scope (item 001 owned `cmd-compile`; the rest are unrelated).

## 4. Constraints

- **FP-style (CLAUDE.md).** All new helpers (`tokenize`, `countOverlap`, and any extracted filter) are pure functions returning new values. No mutation of caller-owned data. No module-level mutable state. Set is constructed-and-returned, never modified post-construction by another function.
- **Immutability.** Token-bag operands are `Set<string>` instances; the helpers do not mutate them. Verified in tests by snapshotting `Array.from(set).sort()` before and after each call (AC-TB-5).
- **TDD red-green-refactor (CLAUDE.md).** Write all four new test files in `skills/strategy-knowledge/scripts/test/` first; confirm they fail on the post-001 baseline; then implement red→green per file. Each `.mjs` change lands together with the test that exercises it.
- **Test location (CLAUDE.md).** Tests go under `skills/strategy-knowledge/scripts/test/` — flat, filename-mirrored to the lib they exercise (`tokenBagOverlap.mjs` → `tokenBagOverlap.test.mjs`).
- **Mocking discipline (CLAUDE.md).** No mocks for `fs` — use `mkdtempSync` and real files. Subprocess CLI assertions use `spawnSync(process.execPath, [CMD, ...args])` per the existing `cmd-compile.test.mjs` and `wikiRetrieval.minScore.test.mjs` patterns; no module-level mocking of `cmd-retrieve.mjs` or `wikiRetrieval.mjs`.
- **No new top-level dependencies.** Helpers are hand-rolled. `node:fs`, `node:path`, `node:crypto` are the only `node:` imports allowed (`node:fs` and `node:path` only on the catalog-builder and wikiRetrieval sides — `tokenBagOverlap.mjs` has no imports at all).
- **No LLM in retrieval (ADR-0002 hard rule).** No `SPAWN_BRIDGE`, no `runSubagent`, no `spawn_manifest_*.json`, no model dispatch on the retrieval path. Verified by AC-X-2 grep test (the impl agent runs this check as a final pre-commit step).
- **Backward compatibility — explicit invariant.**
  - Every existing retrieve invocation (`run.sh retrieve --query "..."`, with or without `--type`, with or without `--limit`, with or without `--json`) returns byte-identical output before and after this item, given identical knowledge content. Verifiable by snapshotting an existing fixture run from `main`, then re-running on the 002 branch and `diff`-ing the JSON output.
  - The `content_hash` of a catalog built from a tree containing only `domain/` + `operational/` articles is byte-identical to the post-001 value (AC-CB-2 (002)).
  - The token-bag fields on the catalog entry are *additive*: present only when the source frontmatter has them; absent (not present-with-null) otherwise.
- **CLI surface changes are additive.** All five new flags are optional. `--query` is now optional too, but only if `--keywords` or the explicit-universal-only branch is used; the "neither" case still exits non-zero with a clear message (AC-CR-9).
- **File-size soft target.** No `.mjs` in scope crosses 200 lines after this change (AC-X-3). If `wikiRetrieval.mjs` would cross 200 lines, the plan author extracts the new filter branch into a sibling module.
- **Telemetry.** No new telemetry file. The existing `_retrieval.log.jsonl` gains one additional field (`mode`). No PII added; the same string values that callers pass on the CLI are recorded.

## 5. Out of scope

The following are explicitly *not* part of item 002. If during implementation the team feels pulled toward any of these, that signals the orchestrator should re-scope, not silent inclusion.

- **`compile`-side changes** — item 001 owns `cmd-compile.mjs` and the `--target` write-boundary gate. Item 002 does not touch `cmd-compile.mjs`.
- **The `qa-plan-gap-miner` skill** (Phase 0 / Phase 2 / `qa-gap-analyzer` subagent / forbidden-tokens guard / benchmarks fixtures) — **item 003.**
- **The `qa-xf-auditor` subagent, QPO Phase 4.5 wiring**, Phase 0 `--exclude-type cross_functional` integration into QPO, `FQPO_XF_AUDIT_ENABLED` env flag, `--no-xf-audit` CLI flag, `xf_audit_summary` in `run.json` — **item 004.** Item 002 ships the retrieve flags; item 004 calls them.
- **Post-Phase-5b reconciliation, `xf_audit_feedback.jsonl` emission, QPO `noFeatureCoupling.test.mjs`** — **item 005.**
- **LLM-driven retrieval, embeddings, semantic search, ranking-by-meaning** — explicitly forbidden by ADR-0002. The retrieval path is deterministic token-bag overlap, full stop. If a future item argues for embedding-augmented retrieval, it must first amend ADR-0002.
- **Strict frontmatter validation** (enforcing `tier` ∈ `{universal, domain_tagged}`, validating `applies_to_keywords[]` shape beyond "is-array-of-strings", validating `minimum_keyword_overlap` ≥ 1 at parse time). That validation belongs at promotion-time (item 004 Phase 4.5 ingestion validator). Item 002 is defensive — bad data produces warnings and falls back, never throws.
- **Touching `tagRegistry.mjs`, `wikilinkResolver.mjs`, `articleCompiler.mjs`, `compilePromptBuilder.mjs`, `fuse*.mjs`, `mergeDetector.mjs`, `advisory.mjs`, `knowledgeInjector.mjs`, `rawCollector.mjs`, `indexRenderer.mjs`** — none of these are on the retrieval path. They pick up the new catalog-entry fields transparently if at all.
- **Renaming or repackaging the existing `retrieve` API** — additive only. The exported signature `retrieve(knowledgeDir, query, opts)` keeps the same positional shape. New behavior is reached via `opts.keywords`, `opts.excludeType`, `opts.minOverlap`, `opts.includeUniversal`.
- **Migrating any existing article** — no article on disk has XF frontmatter today (post-001 `knowledge/cross_functional/` contains only `_template.md` and `_template_cross_cut_ac.md`, both `_`-prefixed and excluded by the catalog scan per AC-FS-3 of item 001). The retrieval engine will simply not see any entries on day 0 and will return an empty reservoir deterministically (AC-WR-7).
- **A `--status` flag** — the source spec §6.2 example shows `--status published` but Phase 4.5 always wants published articles. The current code's `includeDeprecated` opt already keeps `status: deprecated` out by default and there is no `status: draft` cross_functional article in scope for item 002 (drafts arrive in item 003 from gap-miner). Adding `--status` is a possible follow-up; the spec does NOT require it. Plan author may add it if the impl is trivial — but ACs do NOT require it.

## 6. Open questions

1. **`--min-overlap` default rule.** Source spec §6.2 shows the QPO Phase 4.5 call as `--keywords "<bag>" --min-overlap 2 --include-universal` — i.e., the caller (QPO, item 004) passes `--min-overlap 2` explicitly. ADR-0002 says "default 2" but in the context of the per-article `minimum_keyword_overlap` frontmatter field, not the CLI flag.
   - **Recommendation:** default to `1` at the CLI for the general case (permissive — useful for ad-hoc operator queries), let `--type cross_functional --keywords` callers (item 004) pass `--min-overlap 2` explicitly. The engine still respects per-article `minimum_keyword_overlap` as a stricter floor (AC-WR-3 `Math.max(...)`).
   - **Alternative:** default to `2` when `--type cross_functional --keywords` is set without an explicit `--min-overlap`; default to `1` otherwise. AC-CR-6 records both routes as acceptable; the plan author picks one and documents the choice in the impl plan.
   - **Why this matters:** if the engine default is `2` and item 004 omits the flag, all overlap-1 articles silently drop — the audit reservoir shrinks. If the engine default is `1` and item 004 omits the flag, overlap-1 articles get included and the auditor's reasoning load grows. Both are recoverable; the engine's per-article floor (AC-WR-3) gives article authors the ultimate knob.
   - **No new questions** are added by item 002's source spec read; ADR-0002, the source spec §6.2/§6.7, and item 001's exported `ARTICLE_TYPES` are self-consistent on every other point.

2. **`--keywords` array-vs-string surface in `opts` for programmatic callers.** Today's `opts` accepts only scalars and `string`. Should the programmatic API accept `opts.keywords: string[]` (an already-tokenized list)? AC-WR-1 covers `string` and `Set<string>` but is silent on `string[]`.
   - **Recommendation:** accept `string[]` too — just pass through the same `tokenize` helper, which already handles arrays (AC-TB-2). Trivial extension, removes a footgun where item 004 passes `[...labels, ...components]` and gets surprising behavior. The plan author may include this as part of the `tokenize` contract or leave it out — the source spec does not constrain.

3. **Wiki-context retrieval in QPO Phase 0 — does it pass `--exclude-type` or call the JS engine directly?** Item 002 ships `--exclude-type` on the CLI per AC-CR-1. Item 004 wires QPO Phase 0 to use it (per source spec §6.2 "Phase 0 retrieval scoping"). The exact wiring (shell out vs direct import of `retrieve()`) is item 004's call; item 002 must provide both surfaces (CLI flag + `opts.excludeType`) so item 004 has the choice.
   - **Not blocking.** AC-CR-4 and AC-WR-2 already require both surfaces.

No other open questions surfaced during spec authoring.

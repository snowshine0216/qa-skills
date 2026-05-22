# Item 001 review verdict

**PR:** https://github.com/xuyin_mstr/qa-skills/pull/206
**Date:** 2026-05-21
**Verdict:** PASS-WITH-NITS
**Reviewer:** Sonnet subagent via superpowers:requesting-code-review

## Summary

Reviewed item 001 (Wiki catalog + `type: cross_functional` schema) across all 8 in-scope code files plus 2 on-disk templates. The implementation cleanly satisfies all 26 AC IDs with no latent bugs, no FP violations, and no scope drift into items 002–005. All 148 tests pass (including 16 new tests across 3 new files). Two nits surfaced — both stylistic — neither blocks merge.

## Findings

### Blockers (must fix before merge)

None.

### Latent bugs (must fix before merge)

None.

### Nits (do not block merge)

1. **`catalogBuilder.test.mjs` AC-CB-4 — test proves self-consistency, not cross-version identity**
   - File: `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs:60-74`
   - The test asserts `run1.content_hash === run2.content_hash` on the same tree (correct determinism proof), but does not formally compare against a hash captured from the pre-item-001 code. The backward-compat invariant holds by inspection (the `existsSync` short-circuit at `catalogBuilder.mjs:26` ensures no entries are added for missing `cross_functional/` dirs, and the slug-collision loop is entries-read-only), so this is not a correctness gap — only a test-documentation gap. If this test fails in future, the description "produces catalog byte-equivalent to catalog produced before this item" would mislead investigators.
   - Suggestion: add a comment above the test explaining *why* self-consistency is a sufficient proxy: `// Cross-version identity holds because existsSync(cross_functional/) returns false here, // so entries is identical to what the old ['domain','operational']-only iteration produced.`

2. **`cmd-compile.mjs:46` — outer `target` variable is `let` but could be `const` after a small restructure**
   - File: `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs:46`
   - `let source = null, runKey = null, llmOutputFile = null, fuseOutputFile = null, target = null` uses `let` for the entire arg-parse tuple because the loop mutates them. This is the existing pattern inherited by the new `target` addition, so it is not a new violation — just inherits an existing style that CLAUDE.md would prefer away from (`const` by default). Fixing it would require restructuring the entire arg-parse loop (e.g., using `reduce`), which is out of scope for item 001 and was the pre-existing style.
   - Suggestion: leave as-is for this item; a future tech-debt pass could convert the arg-parse loop to a reduce-based pattern, at which point `target` would become a `const` binding naturally.

## Spot-checks performed

- **Did the underscore-prefix filter behave correctly on `_template.md`?** YES. Filter at `catalogBuilder.mjs:30` (`!f.startsWith('_')`) runs inside the `try` block from `readdirSync`, before `readFileSync` at line 43. Confirmed live: `xf_entries=0, warnings=0` against the real on-disk tree.
- **Does `--target cross_functional` exit before `runOrchestratorEmit()`?** YES. Gate block at `cmd-compile.mjs:67–77` calls `process.exit(2)` at line 74. `runOrchestratorEmit()` is first reachable at line 196, 122 lines later. No I/O (`mkdirSync`, `writeFileSync`) runs between lines 77 and the gate exits. Test `cmd-compile.target.test.mjs:25–43` asserts both exit code 2 and absence of `spawn_manifest_compile.json`.
- **Is `ARTICLE_TYPES` immutable from consumer code?** YES. `Object.freeze(['domain', 'operational', 'cross_functional'])` at `articleFrontmatter.mjs:156`. Live verification: attempted `.push()` throws `Cannot add property 3, object is not extensible`. `Object.isFrozen()` returns `true`.
- **Are all 8 file paths in the diff within spec §3 scope?** YES. `git diff --name-only` shows only `skills/strategy-knowledge/{scripts/lib/,scripts/test/,knowledge/cross_functional/}` files and autodev tracking files (`docs/2026-05-21-xf-augmentation/`). No `cmd-retrieve.mjs`, no QPO files, no gap-miner files. The `PROGRESS.md` change is an autodev orchestrator tracking update (not a code file) and not subject to spec §3's restriction.
- **Does any file in the diff cross 200 LOC?** `articleFrontmatter.mjs` = 167 lines; `catalogBuilder.mjs` = 133 lines; `cmd-compile.mjs` = 200 lines exactly (at the soft target, not over). All within the AC-X-3 soft target.

## Reasoning

The verdict is PASS-WITH-NITS rather than PASS because the AC-CB-4 test description overpromises (it says "byte-equivalent to before" but only proves "self-consistent"), and `let target` inherits an existing non-`const` pattern. Neither is a correctness failure — the backward-compat invariant holds by structural argument (missing-dir short-circuit + entries-read-only slug-collision loop), and the variable mutability is confined to the arg-parse loop initialization that predates this item. The implementation is clean: all 26 ACs are satisfied, the `--target` gate provably fires before any side effect, the underscore filter provably runs before any file read, and `ARTICLE_TYPES` is immutable at the call site. Tests use real temp dirs (`mkdtempSync`), subprocess smoke tests use `spawnSync(process.execPath, ...)`, and no existing test file was modified.

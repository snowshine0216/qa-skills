# Item 001 spec — Wiki catalog + `type: cross_functional` schema

**Date:** 2026-05-21
**Backlog item:** 001 of 5 (see [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md))
**Source spec:** [§4](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#4-component-a--wiki-schema-for-xf-pattern-articles), [§7.1 Stage A row "Wiki schema extension"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#71-stage-a--build-the-tools), [§8.1 "Write-boundary"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#81-decisions-made-during-grilling-beyond-the-original-five-open-questions)
**ADRs:** [ADR-0001](../../adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md), [ADR-0003](../../adr/0003-xf-article-authoring-contract.md)
**Status:** spec — ready for plan authoring
**Predecessor / successor:** no predecessor; unblocks item 002 (retrieve flags)

---

## 1. Goal

Open `strategy-knowledge` to a third article kind, `type: cross_functional`, so the downstream items in the XF-augmentation backlog have a place to put articles, retrieve from, and index. Concretely: the frontmatter validator must accept the new `type`, the catalog builder must scan a new on-disk subdirectory and index entries under that type, the on-disk template that gap-miner (item 003) will fill must exist, and the `compile` command must refuse to write into the new namespace so the write-boundary documented in §8.1 / ADR-0001 ("only `qa-plan-gap-miner` writes to `knowledge/cross_functional/`") is enforced at the API surface — not as a convention. This is the foundational item: every later item in the backlog imports either the new type value, the new subdirectory, or the `_template.md` shape. It ships without changing the behavior of any existing article — backward compatibility for `type: domain` and `type: operational` is the central invariant.

## 2. Acceptance criteria

Each criterion is testable by a grep, a unit test, or a subprocess smoke test. Source spec / ADR citation is parenthesized.

### Frontmatter validator (`articleFrontmatter.mjs`)

1. **AC-FM-1:** Parsing a frontmatter block containing `type: cross_functional` returns an object with `frontmatter.type === 'cross_functional'`. No warning, no error. (§4.1, ADR-0001)
2. **AC-FM-2:** Serializing an object whose `type` is `cross_functional` round-trips to the same string after `parse(serialize(...))`. (§4.1)
3. **AC-FM-3:** Existing articles whose frontmatter has `type: domain` or `type: operational` parse and serialize identically to today, byte-for-byte for any fixture we round-trip. (Backward-compat invariant, MASTER-SPEC Acceptance criterion #3.)
4. **AC-FM-4:** A new exported constant `ARTICLE_TYPES` (frozen array `['domain', 'operational', 'cross_functional']`) and a pure helper `isValidArticleType(value)` are added to `articleFrontmatter.mjs`. `isValidArticleType('cross_functional') === true`; `isValidArticleType('foo') === false`; `isValidArticleType(undefined) === false`. The constant is the single source of truth used by the catalog builder (AC-CB-2) and `cmd-compile` (AC-CC-1). (§4.3 "`target_category` is an enum" — same enum-anchoring discipline applied to `type`.)

> Note: the current `parse` is permissive (no schema). AC-FM-4 introduces a *helper*, not a validator that throws — keeping parse permissive preserves backward compatibility for any in-flight hand-edited file. Strict validation happens only at the two policy boundaries below (catalog builder warning + compile rejection).

### Catalog builder (`catalogBuilder.mjs`)

5. **AC-CB-1:** `buildCatalog(knowledgeDir)` scans `knowledge/cross_functional/` in addition to `knowledge/domain/` and `knowledge/operational/`. Missing directory is tolerated silently exactly as today (no warning). (§4, source spec Component A; mirrors current `existsSync(dir)` behavior in `catalogBuilder.mjs:25–27`.)
6. **AC-CB-2:** Each entry in the returned catalog has `entry.type === 'cross_functional'` for files found under `knowledge/cross_functional/`. The type used for `entry.type` comes from frontmatter `type:` when present, falling back to the subdirectory name (same precedence as today). (§4.1, ADR-0001)
7. **AC-CB-3:** A `cross_functional` article whose frontmatter `type` is set to an unrecognized value (i.e., `!isValidArticleType(frontmatter.type)`) is added to `warnings` with a clear message identifying the file, and the entry is still emitted with `type` falling back to the subdirectory name. (Defensive surface; prevents silent indexing under a typo'd type.)
8. **AC-CB-4:** Calling `buildCatalog` on a directory tree with only `domain/` and `operational/` populated produces a catalog byte-equivalent to the catalog produced before this item — same `entries` array, same `content_hash`. Backward compatibility verified by a fixture-based round-trip test. (MASTER-SPEC Acceptance criterion #3.)
9. **AC-CB-5:** Slug collisions across subdirectories (e.g., `domain/foo.md` and `cross_functional/foo.md`) produce a deterministic ordering (subdir scan order: `domain`, `operational`, `cross_functional`) and a warning naming both `body_path` values. The catalog still includes both entries — each has a distinct `body_path` so retrieval can disambiguate. (§4.2/§4.3 do not specify; treating as a defensive guard matching the existing "warnings array" convention.)

### On-disk layout

10. **AC-FS-1:** `knowledge/cross_functional/` exists as a tracked directory in the repo (committed via the `_template.md` file below). (§7.1 Stage A row, ADR-0001 "schema split is visible on disk".)
11. **AC-FS-2:** `knowledge/cross_functional/_template.md` exists with:
    - Frontmatter matching the §4.1 shape (every documented key present), with placeholder values (no live `pattern_id`, no real `defect_keys`). Required keys per §4.1: `type` (literal `cross_functional`), `pattern_id`, `title`, `status` (literal `draft`), `version` (literal `1`), `created_at`, `created_by`, `source_evidence`, `tier`, `applies_to_keywords`, `minimum_keyword_overlap`, `applies_when`, `applies_when_logic`, `skip_if`, `target_category`, `placeholders`, `scenario_template`, `acceptance_invariants`, `priority_hint`, `supersedes`, `related`. Each placeholder value is human-recognizable as a placeholder (e.g., `<pattern_id_slug>`).
    - The placeholder document parses successfully under the existing `articleFrontmatter.parse` (i.e., it does not crash the catalog builder if accidentally indexed). Because the current `parse` is a simple line-based YAML subset, all multi-line / nested-key fields (`source_evidence`, `placeholders`, `scenario_template`, etc.) MUST be authored using the inline-array / single-line shape the parser already supports — OR the template must mark itself as un-indexable (see AC-FS-3). The plan must decide one of those two routes; the spec accepts either.
    - Body has two H2 sections matching §4.2 — `## Why this pattern matters` and `## Worked example` — with one-paragraph placeholders. No more.
12. **AC-FS-3:** The catalog builder MUST NOT emit `_template.md` as a catalog entry. Files whose name begins with `_` are excluded from the scan (matches today's de-facto convention for `_catalog.json` / `_index.md`). Test: drop `_template.md` into a temp `cross_functional/` dir; assert `catalog.entries` has zero entries.
13. **AC-FS-4:** A second template file `knowledge/cross_functional/_template_cross_cut_ac.md` exists, carrying the §4.1.1 cross-cut AC variant (`target_category: "cross-cut AC"` plus `applies_to_scenarios:` block; no `placeholders:`). Same `_` prefix exclusion applies. (§4.1.1, ADR-0003 Rule 2.) Two templates is a small cost compared to documenting "fork these keys, drop these keys" in prose, and the gap-miner subagent reads the template by reference (item 003).

### `compile` command write-boundary (`cmd-compile.mjs`)

14. **AC-CC-1:** `cmd-compile.mjs` accepts a new optional flag `--target <domain|operational|cross_functional>`. When absent, behavior is unchanged from today. (§7.1 Stage A row "strategy-knowledge new flags".)
15. **AC-CC-2:** When `--target` is provided with value `cross_functional`, the command exits non-zero before any LLM dispatch or file write, with a stderr message of the form: `Error: --target cross_functional is not writable via compile. The cross_functional namespace is owned by qa-plan-gap-miner (see ADR-0001).` and exit code `2`. (§8.1 Write-boundary, ADR-0001.)
16. **AC-CC-3:** When `--target domain` or `--target operational` is provided, the command proceeds exactly as today — no behavior change. The flag is a *gate*, not a routing input, for this item. (Article-type targeting routing of *where* the compile result is written is item 002+; here we only enforce the rejection.)
17. **AC-CC-4:** `--target` with any value not in `ARTICLE_TYPES` (e.g., `--target foo`) exits non-zero with stderr `Error: --target must be one of domain, operational, cross_functional` and exit code `2`. (Validation hygiene; reuses AC-FM-4 helper.)
18. **AC-CC-5:** The rejection in AC-CC-2 fires at argument-parse time — before `runOrchestratorEmit()` is called, before any raw-content read, before any prompt build. Verifiable by setting `SPAWN_BRIDGE=orchestrator` plus `--target cross_functional` in a subprocess test and asserting (a) exit code 2, (b) stderr contains the expected message, (c) no `spawn_manifest_compile.json` file is created in the raw run dir. (Source spec §8.1 phrasing "Enforced at API: `strategy-knowledge compile --target` rejects `cross_functional`" — "at API" interpreted as "at the CLI boundary, before side effects".)
19. **AC-CC-6:** `--help` / `-h` output is updated to document the `--target` flag with its accepted values and the rejection rule for `cross_functional`. (Operator-actionable docs requirement; mirrors existing usage discipline in `cmd-compile.mjs:24–31`.)

### Test coverage (TDD-ordered)

20. **AC-T-1:** New unit test file `skills/strategy-knowledge/scripts/test/articleFrontmatter.test.mjs` covers AC-FM-1..4. Tests are pure (no fs, no spawn). One test asserts `ARTICLE_TYPES` is frozen (`Object.isFrozen(ARTICLE_TYPES) === true`) so consumers cannot mutate the shared enum.
21. **AC-T-2:** New unit test file `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs` covers AC-CB-1..5 using `mkdtempSync` real temp dirs (per CLAUDE.md "integration tests at I/O boundaries may use real temp dirs"). Existing two-type catalog behavior assertion uses one fixture article per type, with hand-written expected `entries[]` shape — guards backward compatibility.
22. **AC-T-3:** A new subprocess-smoke test extends `cmd-compile.test.mjs` (or sits next to it as `cmd-compile.target.test.mjs`) covering AC-CC-1..6. Uses `spawnSync(process.execPath, [CMD, ...args])` per CLAUDE.md subprocess-smoke pattern. Asserts (i) exit codes, (ii) stderr substrings, (iii) absence of side-effect files for the rejection cases.
23. **AC-T-4:** All new tests pass under `npm test` from `skills/strategy-knowledge/`. Existing vitest suite in that package remains green — no test in the suite changes its assertion (only additions). Verifiable by `git diff --stat skills/strategy-knowledge/scripts/test/` showing no modifications to existing test files, only additions. (Optional: a single one-line addition to `integration.test.mjs` if needed to scan the new subdir; the plan author decides during impl.)

### Cross-cutting

24. **AC-X-1:** No existing article on disk needs migration. The `knowledge/` tree in this repo currently has no `cross_functional/` content; this item only *opens the door*.
25. **AC-X-2:** No new top-level npm dependency is added. The frontmatter parser remains zero-dependency. (CLAUDE.md "no new top-level dependencies" + existing module docstring "No external dependencies".)
26. **AC-X-3:** Every changed `.mjs` file stays under the CLAUDE.md soft target of < 200 lines after the change. `articleFrontmatter.mjs` adds ~10 lines (`ARTICLE_TYPES` + helper); `catalogBuilder.mjs` adds ~10 lines (third iteration + slug-collision warning); `cmd-compile.mjs` adds ~25 lines (`--target` parsing + rejection branch + usage line).

## 3. Files in scope

Exactly these paths may be touched. Anything not on the list is out of scope; if the plan author finds they need to touch something else, that signals a re-scope, not silent inclusion.

**Modified:**
- `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` — add `ARTICLE_TYPES`, add `isValidArticleType`.
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` — extend the `for (const type of [...])` iteration to include `cross_functional`; add the unrecognized-type warning; add the underscore-prefix file exclusion (AC-FS-3) if not already implicit; add slug-collision warning.
- `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` — add `--target` parsing, validation, and the early-exit rejection for `cross_functional`; update `usage()`.

**Added:**
- `skills/strategy-knowledge/knowledge/cross_functional/_template.md`
- `skills/strategy-knowledge/knowledge/cross_functional/_template_cross_cut_ac.md`
- `skills/strategy-knowledge/scripts/test/articleFrontmatter.test.mjs`
- `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs`
- `skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs` (or extend `cmd-compile.test.mjs` — plan author's call; the spec accepts either)

**Read-only (referenced for context, not modified):**
- `skills/strategy-knowledge/scripts/lib/catalogWriter.mjs` (no changes; it serializes whatever `buildCatalog` returns — the new type rides through transparently)
- `skills/strategy-knowledge/scripts/lib/indexRenderer.mjs` (no changes; it already prints `e.type` per row)
- `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` (out of scope — item 002 owns it)
- `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` (read-only — it calls `buildCatalog`; the new subdir is picked up transparently)

## 4. Constraints

- **FP-style (CLAUDE.md).** All new helpers are pure functions (`isValidArticleType`, the frozen `ARTICLE_TYPES`). The catalog-builder additions remain in the existing I/O-at-the-edges shape — directory scanning is the only side effect, kept in one helper. No new classes; no mutable module state.
- **Immutability.** `ARTICLE_TYPES` is `Object.freeze(['domain', 'operational', 'cross_functional'])` and exported as a frozen array; consumers `.includes()` against it, never `.push()`.
- **TDD red-green-refactor (CLAUDE.md).** Write the test files in §3 first (`articleFrontmatter.test.mjs`, `catalogBuilder.test.mjs`, `cmd-compile.target.test.mjs`) and confirm they fail on `main` before implementing the changes. Each `.mjs` change lands together with the test that exercises it.
- **Test location (CLAUDE.md).** Tests go under `skills/strategy-knowledge/scripts/test/` — flat, filename-mirrored to the lib they exercise (`articleFrontmatter.mjs` → `articleFrontmatter.test.mjs`). Not colocated.
- **Mocking discipline (CLAUDE.md).** No mocks for `fs` — use `mkdtempSync` and real files. Subprocess CLI assertions use `spawnSync(process.execPath, ...)` per the existing `cmd-compile.test.mjs` pattern; no module-level mocking of `cmd-compile.mjs`.
- **No new top-level dependencies.** The frontmatter parser remains hand-rolled (existing module docstring: "No external dependencies"). The catalog builder uses only `node:fs`, `node:path`, `node:crypto`, all already imported.
- **Backward compatibility — explicit invariant.** Any article whose frontmatter has `type: domain` or `type: operational` must round-trip through `parse`/`serialize` with byte-identical output, and any directory tree containing only those two types must produce a `content_hash` identical to today's. **Verification approach:** AC-CB-4 codifies a fixture-based round-trip test that loads (or builds in a temp dir) a synthetic two-article tree (1 domain + 1 operational), captures `content_hash`, then runs the same scan with the new code and asserts equality. If `content_hash` changes between branches, the test fails — the implementation diverged from the invariant and must be fixed before merge.
- **CLI surface change is additive.** `--target` is optional; absence preserves today's behavior. Existing `cmd-compile.test.mjs` must continue to pass with zero edits to its assertions (only file additions allowed for new test coverage).
- **File-size soft target.** Per AC-X-3, no `.mjs` in scope crosses 200 lines after this change. If the plan author finds a change would push a file over, they extract a helper into a sibling module rather than letting the file balloon.
- **No code references to the XF-augmentation feature.** The strings `cross_functional` and the constant `ARTICLE_TYPES` are domain-language — not feature names — and are allowed in `scripts/lib/`. The `noFeatureCoupling.test.mjs` guard from §9 of the source spec is enforced in items 003 and 005 against the *new* skills (gap-miner and QPO), not against `strategy-knowledge`; item 001 does not introduce or modify that guard.

## 5. Out of scope

The following are explicitly *not* part of item 001. If during implementation the team feels pulled toward any of these, that signals the orchestrator should re-scope, not silent inclusion.

- `cmd-retrieve.mjs` flags (`--type`, `--exclude-type`, `--min-overlap`, `--include-universal`) — **item 002.** The `--target` flag added here is a *write-side gate* in `compile` only; read-side type filtering ships in item 002.
- The `qa-plan-gap-miner` skill (`skills/qa-plan-gap-miner/`) and the `qa-gap-analyzer` subagent — **item 003.**
- The `qa-xf-auditor` subagent, QPO Phase 4.5 wiring, Phase 0 `--exclude-type` integration, `FQPO_XF_AUDIT_ENABLED` env flag, `--no-xf-audit` CLI flag, `xf_audit_summary` in `run.json` — **item 004.**
- Post-Phase-5b reconciliation, `xf_audit_feedback.jsonl` emission, QPO `noFeatureCoupling.test.mjs` — **item 005.**
- Validating frontmatter beyond accepting `type: cross_functional` (e.g., enforcing that `target_category` is one of the 10 canonical layers, enforcing that `placeholders[]` is well-shaped, enforcing `tier` ∈ {`universal`, `domain_tagged`}). That validation belongs at promotion-time and at Phase 4.5 ingestion (source spec §4.3, §6.5 step 1) — **not at parse time** in this item. The `_template.md` is illustrative; full schema enforcement comes when item 004's Phase 4.5 validator is wired up.
- Curating the body of `_template.md` beyond stub frontmatter + the two H2 sections per §4.2 — full curation is Stage B (out of scope for the whole autodev run).
- Migrating any existing article — none exists with `type: cross_functional` yet (§AC-X-1).
- Touching `catalogWriter.mjs`, `indexRenderer.mjs`, `cmd-reindex.mjs`, `cmd-retrieve.mjs`. These pick up the new type transparently or are owned by item 002.
- Adding a `--target` flag to any command other than `compile`. (`reindex` and `retrieve` are separate surfaces; `retrieve` is item 002.)

## 6. Open questions

1. **Should the `_template.md` files (`_template.md`, `_template_cross_cut_ac.md`) parse cleanly under the current line-based YAML parser, or should the catalog builder also exclude them (and only them) via the `_` prefix rule?** Both are viable. The spec accepts either route; AC-FS-2 + AC-FS-3 together cover it. The plan author picks one and documents the choice in the impl plan. Recommendation: take the `_` prefix exclusion route — it's a single line change in `catalogBuilder.mjs`, generalizes to `_catalog.json` and `_index.md` (which are already implicitly excluded because they're not `.md` in one case and not enumerable in another — verifiable on `main`), and lets the template carry the full §4.1 nested-YAML shape without having to bend it into the parser's inline-array subset. The parser stays minimal; the template stays human-readable.

2. **Should `--target` route the compile output to the chosen subdir, or only act as a gate?** Spec choice: **only act as a gate** in this item. The current `compile` flow already infers the target subdir from the article's frontmatter `type:`; adding routing-by-flag is unnecessary for items 002–005 and would expand surface area. If a later item needs flag-driven routing, it can be added then. (Source spec §7.1 Stage A row phrasing "rejects `cross_functional`" supports the gate-only reading.)

No other open questions surfaced during spec authoring. The source design spec is self-contained on the remaining points (frontmatter shape per §4.1, write-boundary phrasing per §8.1, schema visibility per ADR-0001).

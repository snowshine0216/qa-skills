# Spec — Item 004: `content_hash` invariant verification + contingent guard

**Run:** 2026-05-22-xf-stage-a-cleanup
**Skill:** `strategy-knowledge`
**Source issue:** [#212](https://github.com/xuyin_mstr/qa-skills/issues/212), priority tier 4 ("content_hash invariant — one-shot grep")
**Root-cause sites:**
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs:74` — post-PR-#211 coerces non-canonical `frontmatter.type` values to the subdir-derived type (`isValidArticleType(frontmatter.type) ? String(frontmatter.type) : type`). Pre-PR the raw value passed through. Risk: a pre-existing article with a typo in `type:` would now produce a different `content_hash` (the catalog entry's `type` field flips from the typo to the canonical subdir name) and could silently mask the typo from operators.
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs:30` — `readdirSync(dir).filter(f => f.endsWith('.md') && !f.startsWith('_'))` silently excludes any article whose filename starts with `_`. Risk: a past `_index.md` or `_draft.md` placed inside `domain/` or `operational/` would disappear from the catalog without warning, shifting `content_hash` between revisions that include vs exclude such files.

---

## Goal

**This item is primarily VERIFICATION. The structural fix is CONTINGENT on grep findings.**

Two soft-break sites in `catalogBuilder.mjs` were flagged in PR #211 as latent footguns that could change `content_hash` without operator visibility. The MASTER-SPEC characterizes the work as "one-shot grep work + minor safeguard": the bulk of the item is empirical evidence-gathering across the on-disk knowledge base and the git history to confirm whether either soft break has ever been (or is currently) triggered by a real article.

**Empirical grep results (captured in this spec; full evidence below):**
1. **Non-canonical `type:` values:** ZERO. All 10 articles in `knowledge/domain/` and `knowledge/operational/` use the canonical type value matching their subdir (4 × `domain`, 6 × `operational`). No typos, no legacy values, no mismatches.
2. **`_*.md` files in `knowledge/domain/` or `knowledge/operational/`:** ZERO currently on disk.
3. **Historical `_*.md` files in those subdirs (git log, all branches, all commits):** ZERO. No `_index.md`, `_draft.md`, `_template.md`, or any other underscore-prefixed `.md` has ever been committed under `knowledge/domain/` or `knowledge/operational/`. (The `_template.md` and `_template_cross_cut_ac.md` files that exist in `knowledge/cross_functional/` are intentional, documented in item 001 of PR #206, and excluded from the catalog by design — they are templates, not articles.)
4. **One archived file** (`status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md.archived-20260419`) was deleted in commit `733f12b` but is OUT of scope for both filters: (a) it has no leading underscore (the `_*.md` filter would not have excluded it), and (b) it does not end in `.md` (the `.md` filter would have excluded it — the `.archived-20260419` suffix made it inert by extension, not by the `_` filter).
5. **`_template.md` and `_index.md` at the `knowledge/` root** exist but are NEVER scanned — the catalog builder only descends into `domain/`, `operational/`, `cross_functional/` (per `ARTICLE_TYPES`). The root-level files are documentation scaffolding, not article candidates.

**Conclusion: zero real-world triggers found for either soft break. No code change is required to fix a bug — there is no bug.**

After this item ships:
1. The grep evidence is captured in this spec (and copied verbatim into `items/004-grep-evidence.md` as a permanent artifact) so any future re-litigation of these two sites can read the empirical "we checked and it was clean as of 2026-05-22" record.
2. Two new defensive tests pin the `content_hash` invariant on the actual on-disk catalog at commit time — if a future edit ever introduces a non-canonical `type:` or an `_*.md` inside the scanned subdirs, the test fails LOUDLY and the operator must address it deliberately rather than silently shifting the hash.
3. CONTEXT.md gains a short term entry documenting the `_`-prefix exclusion rule (operationally significant terminology that a future article author might trip over).
4. NO production code in `catalogBuilder.mjs` changes. The "minor safeguard" the MASTER-SPEC mentions as contingent is realized as test-only defensive checks; the production behavior stays exactly as it shipped in PR #211.

---

## Acceptance criteria

All criteria are independently verifiable. New tests live in `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs` (new file). One existing test file (`catalogBuilder.test.mjs`) gets a small additive assertion. No production source change is in scope; if review of the grep evidence by a future reader reveals a missed case, that's a separate item.

### Grep evidence as contract

- **AC-EV-1 (grep evidence committed as a sibling artifact).** A new file `docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md` is committed alongside this spec, containing:
  - The exact shell commands run (in a `bash` code block).
  - The exact output of each command (in a `text` code block, or "no output / empty result" when applicable).
  - A timestamp (the date the greps were run — `2026-05-22`).
  - A pointer back to this spec (`See items/004-spec.md` link).
  The grep evidence is the load-bearing artifact that justifies the no-code-change conclusion. It MUST be reproducible: a future reader can run the same commands and expect (a) the same output (modulo new articles added since 2026-05-22) and (b) the same conclusion (zero non-canonical types, zero `_*.md` in scanned subdirs).

- **AC-EV-2 (commands chosen to be re-runnable as one-liners).** Each grep command in `items/004-grep-evidence.md` is a self-contained shell one-liner (no shell-function definitions, no pipeline-into-temp-file). A future reader can copy-paste each command into their terminal and reproduce the output. The five commands captured (mirror the ones run during this spec's authoring):
  1. `find knowledge/ -name "*.md" | sort` — inventory of all `.md` files under `knowledge/`.
  2. `grep -rln "^type:" knowledge/domain/ knowledge/operational/` — files with `type:` frontmatter.
  3. For each match, a one-line extraction of the `type:` value (the loop in the evidence file is documented but execution is per-file).
  4. `find knowledge/domain knowledge/operational -name "_*.md"` — underscore-prefixed `.md` files in scanned subdirs.
  5. `git log --all --diff-filter=A --name-only --format= -- 'knowledge/domain/_*.md' 'knowledge/operational/_*.md' | sort -u` — historical adds of such files.

- **AC-EV-3 (evidence file is human-readable, not a script artifact).** No JSON, no terse dump. Each section has a one-line "what this grep is checking" header and a "result interpretation" trailer. A reader who is not familiar with `catalogBuilder.mjs` can read the evidence top-to-bottom and understand WHY each grep matters.

- **AC-EV-4 (evidence file references the source-code line numbers).** The evidence file cites `catalogBuilder.mjs:30` and `catalogBuilder.mjs:74` explicitly, so a future grep over the spec-and-evidence pair can trace from "the bug we worried about" → "the line that implements the soft break" → "the evidence we ran to confirm zero impact."

### Defensive tests (production code unchanged)

- **AC-T-1 (no test or production source change to PRODUCTION code in `catalogBuilder.mjs`).** The file's bytes are unchanged at the end of this item. The diff against `main` (or whatever the feature branch's pre-004 state is) shows ZERO lines added/removed/modified in `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`. The defensive work is entirely additive test-side. Verified by `git diff main -- skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` returning empty.

- **AC-T-2 (real-catalog invariant test — non-canonical type detection).** New file `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs`. The test (a) resolves the absolute path of the repo's `knowledge/` directory using `fileURLToPath(import.meta.url)` and walking up to the repo root, (b) calls `buildCatalog(knowledgeDir)` against the REAL on-disk knowledge dir (not a temp dir), (c) asserts `warnings` is an empty array (i.e. zero unrecognized-type warnings, zero unreadable-dir warnings), (d) asserts every entry's `type` field equals one of `ARTICLE_TYPES` (`['domain', 'operational', 'cross_functional']`). If a future edit introduces a non-canonical `type:` value in an article, the warning array becomes non-empty and the test fails with a clear message naming the offending file (the warning string already includes the `body_path`).

- **AC-T-3 (real-catalog invariant test — no `_*.md` in scanned subdirs).** Same file as AC-T-2. The test (a) reads `readdirSync(knowledgeDir/domain)` and `readdirSync(knowledgeDir/operational)` (skipping `cross_functional/` because it intentionally holds templates), (b) asserts no entry starts with `_` AND ends with `.md`. If a future edit introduces a `_draft.md` or `_index.md` inside the scanned subdirs, the test fails with a message listing the offending filenames. The check explicitly EXCLUDES `cross_functional/` — that subdir holds intentional templates and falls under the silent-filter contract by design (item 001 of PR #206 established this).

- **AC-T-4 (real-catalog invariant test — catalog count sanity).** Same file as AC-T-2. The test asserts `catalog.entries.length >= 1` (i.e. the catalog is not empty when the real knowledge base has at least one article). Today the count is 10 (4 domain + 6 operational). The test does NOT pin the exact count (that would force a churning test every time someone adds an article), but it does pin "the catalog builder produced SOME entries" so a future bug that empties the catalog (e.g. a typo in `ARTICLE_TYPES`) fails loudly.

- **AC-T-5 (real-catalog invariant test — content_hash is a 32-char hex md5).** Same file as AC-T-2. The test asserts `/^[a-f0-9]{32}$/.test(catalog.content_hash)`. This is the explicit operator-visible invariant — if a future refactor switches the hash algorithm or accidentally inserts a salt, the test fails. Determinism is already covered by the existing `catalogBuilder.test.mjs:60-74` test on a temp dir; this assertion adds the real-catalog shape check.

- **AC-T-6 (existing test still passes — small additive assertion).** Extend `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs:39-53` (the existing "warns on an unrecognized frontmatter type" test) with ONE additional assertion: the catalog entry's `type` field equals the SUBDIR-DERIVED type (`'cross_functional'`), NOT the raw typo'd value (`'not_a_real_type'`). The existing test currently asserts only the `warnings` array; the new assertion pins the coercion behavior so a future "preserve the raw value" refactor (which was considered and rejected in this item — see RD-3) cannot land without updating the test deliberately. Net delta: one `expect(...).toBe(...)` line.

- **AC-T-7 (test naming convention follows the file pattern).** New test file is named `catalogBuilder.invariant.test.mjs`, matching the existing naming pattern (`catalogBuilder.test.mjs`, `catalogBuilder.xfFields.test.mjs`). The `.invariant.` infix signals "tests that pin invariants against the real on-disk state," distinguishing them from temp-dir tests in the sibling files.

### Documentation

- **AC-DOC-1 (CONTEXT.md gains the `_`-prefix-exclusion glossary entry).** A new entry under the `strategy-knowledge` section of `CONTEXT.md` documents: "Files whose names begin with `_` (e.g. `_template.md`, `_template_cross_cut_ac.md`) inside `knowledge/{domain,operational,cross_functional}/` are intentionally excluded from the catalog by `catalogBuilder.mjs:30`. Such files are templates or scaffolding, not articles. To add an article, do NOT use a leading underscore." The entry passes the three-of-three CONTEXT.md filter: (a) project-specific terminology — YES, the `_`-prefix exclusion is a project convention not present in standard fs operations; (b) collides with general meaning — YES, a Unix reader expects `_*` to be a glob/private-name marker, not a per-tool catalog-exclusion rule; (c) future reader misunderstanding likely — YES, an article author who names a file `_my_draft.md` will see it silently vanish from search results with no warning.

- **AC-DOC-2 (no ADR for this item).** ADR three-of-three filter: (a) hard to reverse? **NO** — the soft-break behaviors are one-line edits to revert; there is no architectural commitment being made. (b) surprising without context? **NO** — "we ran greps and confirmed no bug" is documentation, not a decision worth pinning to an ADR. (c) real trade-off? **NO** — the alternatives (fail-loud on non-canonical type, preserve raw value) were considered and rejected with one-line rationales (see RDs); no trade-off needs ADR-level deliberation. Result: 0/3. No ADR.

- **AC-DOC-3 (release notes one-liner).** The eventual PR description includes a one-line "what changed" entry: "Adds defensive invariant tests for `catalogBuilder.mjs` and commits the empirical grep evidence justifying no production change." No user-visible behavior change, no schema change, no env-var change.

### Cross-cutting

- **AC-X-1 (no production source change anywhere).** Across `skills/strategy-knowledge/scripts/lib/`, ZERO files are modified. The `git diff main -- skills/strategy-knowledge/scripts/lib/` output is empty at the end of this item. Only `scripts/test/` and `docs/` files change.

- **AC-X-2 (no schema change).** `_catalog.json` shape is unchanged. `content_hash` algorithm is unchanged. The on-disk catalog produced by this item is byte-identical to the catalog produced by the pre-004 state of the codebase against the same `knowledge/` tree.

- **AC-X-3 (no env-var change).** No new env vars, no changes to existing env-var semantics. The `strategy-knowledge` skill's CLI surface is unchanged.

- **AC-X-4 (no dependency on items 001-003).** Item 004 touches a different skill (`strategy-knowledge`) than items 001-003 (`qa-plan-gap-miner` and `qa-plan-orchestrator`). It can land in any order vs. those items; the only ordering constraint is that all four items merge into `autodev/xf-stage-a-cleanup-feature` before item 005.

- **AC-X-5 (telemetry epilogue unaffected).** Per repo CLAUDE.md, the post-skill telemetry hook is independent of any in-skill behavior. No change here.

---

## Grep evidence (inline; also committed as `items/004-grep-evidence.md`)

Run on `2026-05-22` against the `autodev/xf-stage-a-cleanup-feature` branch (post-item-003 state).

### Check 1: inventory of all `.md` files under `knowledge/`

```bash
find knowledge/ -name "*.md" | sort
```

Result (filtered to the scanned subdirs and the root scaffolding files; raw output is in the evidence file):

```text
knowledge/_index.md                              # root scaffold, NOT scanned
knowledge/_template.md                           # root scaffold, NOT scanned
knowledge/domain/browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624.md
knowledge/domain/copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819.md
knowledge/domain/import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945.md
knowledge/domain/import-prompt-progress.md
knowledge/operational/admin-modeling-application-url.md
knowledge/operational/language-preference-requires-relogin.md
knowledge/operational/prompt-file-import-datatransfer.md
knowledge/operational/report-editor-selectors.md
knowledge/operational/session-timeout-handling.md
knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md
# (raw/, planner/ subdirs omitted — not scanned by catalogBuilder)
```

Interpretation: 4 domain articles + 6 operational articles = 10 articles in scope. No `_*.md` inside `domain/` or `operational/`. Two `_*.md` at `knowledge/` root level (template + index), which are NOT scanned because the builder only enumerates `ARTICLE_TYPES` subdirs.

### Check 2: every `type:` frontmatter value across scanned subdirs

```bash
grep -rln "^type:" knowledge/domain/ knowledge/operational/
```

Match count: 10 (every article has `type:`).

```bash
for f in knowledge/domain/*.md knowledge/operational/*.md; do
  val=$(grep -m1 "^type:" "$f" | sed 's/^type:[[:space:]]*//')
  echo "$(basename "$f"): type=[$val]"
done
```

Result:

```text
browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624.md: type=[domain]
copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819.md: type=[domain]
import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945.md: type=[domain]
import-prompt-progress.md: type=[domain]
admin-modeling-application-url.md: type=[operational]
language-preference-requires-relogin.md: type=[operational]
prompt-file-import-datatransfer.md: type=[operational]
report-editor-selectors.md: type=[operational]
session-timeout-handling.md: type=[operational]
system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md: type=[operational]
```

Interpretation: every article's `type:` value matches the subdir it lives in. No typos (`domian`, `Doman`, `domain `, `operations`), no legacy values, no empty strings. The `catalogBuilder.mjs:74` coercion path is provably never hit by the real on-disk catalog.

### Check 3: `_*.md` files currently in `knowledge/domain/` or `knowledge/operational/`

```bash
find knowledge/domain knowledge/operational -name "_*.md"
```

Result: (empty — no output)

Interpretation: zero `_*.md` files in either scanned subdir today. The `catalogBuilder.mjs:30` underscore-filter is provably never hit by the real on-disk catalog.

### Check 4: historical `_*.md` adds in those subdirs (git log across all branches)

```bash
git log --all --diff-filter=A --name-only --format= -- 'knowledge/domain/_*.md' 'knowledge/operational/_*.md' | sort -u
```

Result: (empty — no output)

Interpretation: no `_*.md` has ever been committed under `knowledge/domain/` or `knowledge/operational/` in the entire git history of this repo. The soft-break filter has NEVER been triggered, including by accident.

### Check 5: historical deletions in scanned subdirs (cross-check)

```bash
git log --all --diff-filter=D --name-only --format= -- 'knowledge/domain/' 'knowledge/operational/' | sort -u
```

Result:

```text
knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md.archived-20260419
```

Interpretation: one file was historically deleted, but it (a) does not match `_*.md` (no leading underscore — the `_` filter is unrelated) and (b) does not end in `.md` (the `.md.archived-20260419` suffix means the `.endsWith('.md')` filter would have excluded it from the catalog anyway). Out of scope for both soft breaks. The deletion is unrelated to the invariants this item is verifying.

---

## Non-goals

- **NOT changing the production behavior of `catalogBuilder.mjs:30` (the `_`-prefix filter).** The filter is intentional — it excludes templates and scaffolding from the catalog without polluting `warnings`. Templates exist (in `cross_functional/`), and a warning every time one is skipped would be noise. The filter stays silent.

- **NOT changing the production behavior of `catalogBuilder.mjs:74` (the non-canonical-type coercion).** The coercion is intentional — it emits a `warnings` entry (line 57-59) AND falls back to the subdir-derived type. An alternative "preserve the raw value" or "fail-loud-and-throw" was considered (see RD-3 / RD-4) and rejected: the warning is the right level of visibility for a future typo, and silently failing the catalog build because one article has a malformed frontmatter would block all retrievals — too aggressive for a Stage A pre-flight item.

- **NOT changing `articleFrontmatter.mjs` or `ARTICLE_TYPES`.** Those modules define the canonical contract; this item just verifies the catalog builder honors it on the current corpus.

- **NOT touching `knowledge/cross_functional/_template.md` or `_template_cross_cut_ac.md`.** Those are intentional templates established in PR #206 (item 001). They live in the same `_`-prefix-filter scope but their exclusion from the catalog is by design.

- **NOT writing an ADR.** Per AC-DOC-2, the three-of-three filter scores 0/3. The work is verification + defensive tests, not an architectural decision.

- **NOT bumping `_catalog.json` schema_version.** Per AC-X-2, the schema is unchanged.

- **NOT introducing a "strict mode" flag (`SK_STRICT_TYPES=1`, `SK_NO_UNDERSCORE_FILTER=1`).** The current behavior is correct for the current corpus; a new flag would invent operational complexity for a problem that doesn't exist. If a future item proves a real need (e.g. the corpus grows past 100 articles and operator confidence requires fail-loud), it's a follow-up item.

- **NOT fixing the filter to warn instead of silently excluding `_*.md`.** That would change PR #211's shipped behavior and force the templates in `cross_functional/` to emit warnings on every catalog build — noise without operator value.

- **NOT scanning `knowledge/raw/` or `knowledge/planner/` subdirs.** `catalogBuilder.mjs` only descends into `ARTICLE_TYPES` (= `['domain', 'operational', 'cross_functional']`). Other subdirs are out of scope by design; this item does not extend the scan surface.

- **NOT making the new tests "data-driven" against the live `knowledge/` tree.** The defensive tests are intentionally simple sanity checks. A future operator who adds a new article does NOT need to update the test (the test asserts shape, not content). If they introduce a non-canonical `type:`, the test fails with a clear name-the-offender message — that's the operator's signal to fix the frontmatter, not the test's signal to expand.

- **NOT capturing the full file inventory in the test fixtures.** AC-T-2/3/4 read the live `knowledge/` dir at test time. No fixture file mirrors the corpus. Rationale: a fixture would drift on every article add; the live read is self-maintaining.

---

## Constraints

- **Tests read the REAL on-disk `knowledge/` tree.** Unlike all other `catalogBuilder.*.test.mjs` files (which use `mkdtempSync` and synthetic fixtures), `catalogBuilder.invariant.test.mjs` resolves the absolute path of the repo-root `knowledge/` dir via `fileURLToPath(import.meta.url)` + path traversal. This is the load-bearing distinction: temp-dir tests pin behavior on synthetic inputs; the invariant tests pin behavior on the REAL inputs that ship in the repo.

- **Path resolution uses `import.meta.url`, not `process.cwd()`.** Vitest's `process.cwd()` is the repo root when running `npm test` from the repo root, but it shifts under per-skill `cd skills/strategy-knowledge && npm test` or when a test runner is invoked with `--cwd` elsewhere. Using `import.meta.url` makes the test robust to invocation context — it always finds the `knowledge/` dir relative to its own file location.

- **Repo-root resolution.** The test file is at `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs`; the repo root is four directories up. Use `path.resolve(fileURLToPath(import.meta.url), '../../../../..')` (or equivalent). Hard-coded but stable — the test path doesn't move.

- **No mocking.** Pure invariant tests against the real filesystem. No `vi.mock`, no fixture seeding, no env-var injection. If the live `knowledge/` dir has a bug, the test fails — that IS the desired contract.

- **Tests are fast.** Reading 10 small markdown files + building the catalog takes < 100 ms on a warm filesystem. No worry about test-runtime budget.

- **Tests are deterministic.** Same `knowledge/` tree always produces same catalog → same hash → same pass/fail outcome. No flakiness budget needed.

- **Grep evidence is captured at the spec-authoring date, not at test-runtime.** AC-EV-1's `items/004-grep-evidence.md` is a SNAPSHOT (with a date stamp). The invariant tests (AC-T-2..5) are the dynamic check that catches drift after the snapshot date. A future reader sees both: the historical evidence and the still-passing tests.

- **Functional-programming discipline preserved.** New test file uses const-only, no fluent builders, no mutated globals. Matches the existing patterns in `catalogBuilder.test.mjs`.

- **Telemetry epilogue unaffected.** Per repo CLAUDE.md, the post-skill telemetry hook is independent of any per-item behavior.

---

## Open questions resolved during brainstorming

(No live operator in the loop. Recommendations auto-accepted, consistent with item 001/002/003 style.)

- **OQ-1: Is this item really pure verification, or is there a hidden code change?** → **Pure verification.** Five-step grep confirmed zero real-world triggers (current OR historical) for either soft break. No production source change. The "minor safeguard" the MASTER-SPEC mentions is realized as defensive tests + CONTEXT.md docs; the production behavior of `catalogBuilder.mjs` is untouched.

- **OQ-2: Should the defensive tests live in a new file or extend the existing `catalogBuilder.test.mjs`?** → **New file (`catalogBuilder.invariant.test.mjs`).** Reasons: (a) the new tests read the REAL on-disk `knowledge/` dir, whereas every other test in `catalogBuilder.test.mjs` uses `mkdtempSync` — mixing the two paradigms in one file confuses the reader's expectations about what's mocked vs real. (b) The `.invariant.` infix is operationally meaningful — it signals "this test fails if the live corpus drifts," which is different from "this test fails if the code drifts." (c) File-size discipline: `catalogBuilder.test.mjs` is already ~115 LOC; adding 4 more tests would push it past 200 LOC. Separate file keeps the line counts under the soft target.

- **OQ-3: Should the coercion at line 74 be changed to PRESERVE the raw value instead of falling back to the subdir name?** → **No.** Considered: change `type: isValidArticleType(frontmatter.type) ? String(frontmatter.type) : type` to `type: String(frontmatter.type || type)`. That would let a typo'd `type: domian` pass through into the catalog entry, preserving the typo for retrieval queries that filter by type. Rejected because: (a) it makes `type:` consumers (any future query filter) have to do their own validation — pushing the canonical-set check downstream, which is the wrong direction; (b) the existing behavior already emits a warning to surface the typo (line 58); (c) zero current articles trigger this path, so the question is moot for the current corpus. The MASTER-SPEC's "contingent fix only if grep finds anything" rule applies: grep found nothing, no fix.

- **OQ-4: Should the coercion at line 74 be changed to FAIL LOUD (throw) on non-canonical type?** → **No.** Considered: replace the coercion with `if (!isValidArticleType(frontmatter.type)) throw new Error(...)`. Rejected because: (a) the catalog builder is called by `cmd-reindex`, `cmd-retrieve`, `cmd-list`, `cmd-compile`, `cmd-fuse` — every read path. A throw means every retrieval fails until a typo is fixed, which is a heavy operational cost for a typo that emits a warning today and falls back gracefully. (b) Zero current articles trigger this path. (c) The PR #211 design explicitly chose warn-and-fallback over throw — reversing that choice mid-Stage-A would require a separate item with its own ADR. Out of scope for verification work.

- **OQ-5: Should the `_`-prefix filter at line 30 be changed to emit a warning instead of silently excluding?** → **No.** Considered: `files.filter(f => f.endsWith('.md') && (!f.startsWith('_') || warnings.push(...)`. Rejected because: (a) the templates in `cross_functional/` (`_template.md`, `_template_cross_cut_ac.md`) are INTENTIONALLY excluded — they would generate two warnings on every catalog build, polluting the `warnings` array consumers iterate over. (b) Zero `_*.md` files in `domain/` or `operational/` historically, so there's no real-world trigger that would benefit from the warning. (c) The defensive test (AC-T-3) catches the case at test time — operator gets the signal in CI, not in the live `warnings` array. Test-side detection is cleaner than runtime warnings here.

- **OQ-6: Should the test for AC-T-2/3/4 use `process.cwd()` or `import.meta.url` to find `knowledge/`?** → **`import.meta.url`.** Vitest's `process.cwd()` is repo-root for `npm test` from the repo root but shifts under per-skill or alternate-invocation contexts. `import.meta.url` is stable relative to the test file's own location. Aligns with the constraint listed in Constraints.

- **OQ-7: Should the grep evidence file be Markdown (`items/004-grep-evidence.md`) or plain text?** → **Markdown.** Reasons: (a) consistent with other `items/*.md` artifacts (drift, fix, plan, etc.); (b) Markdown allows the structured "header / command / output / interpretation" pattern in AC-EV-3 to render cleanly in GitHub PR review; (c) future cross-spec greps can use `find docs/2026-05-22-xf-stage-a-cleanup/items/ -name "*.md"` and pick up the evidence.

- **OQ-8: Should the invariant test pin the EXACT catalog count (e.g. `expect(entries).toHaveLength(10)`)?** → **No, pin >= 1.** Pinning to 10 would force a test update every time an article is added. The intent of AC-T-4 is "the catalog isn't empty," not "the catalog has exactly N entries." Future article adds should NOT churn this test.

- **OQ-9: Should AC-T-6 (the additive assertion to the existing test) be deferred to item 005 as part of the bundled tightening?** → **No.** Reasons: (a) it's a one-line test assertion that documents the coercion contract — natural fit for this item, not for a bundled cleanup; (b) item 005 deliberately bundles SMALL, DISTRIBUTED fixes across 3 skills; a coercion-contract pin in `strategy-knowledge` already has its conceptual home here; (c) it serves AC-T-1 ("no production code change") — pinning the test means a future "preserve raw value" or "throw on bad type" refactor cannot ship without deliberately updating the test, which is the right gate.

- **OQ-10: Does `cross_functional/` need its own invariant test?** → **No, scope is `domain/` and `operational/` only.** Reasons: (a) `cross_functional/` legitimately holds underscore-prefixed templates by design (item 001 of PR #206), so testing for "no `_*.md` in cross_functional" would fail trivially; (b) the article-type check (AC-T-2) already covers cross_functional articles via the `ARTICLE_TYPES` enumeration in `buildCatalog`; (c) the underscore-filter risk specifically applies to subdirs where the filter could MASK a load-bearing article — `cross_functional/` is the one subdir where the filter is operating AS DESIGNED.

- **OQ-11: Should CONTEXT.md gain a new "Catalog soft-break sites" section, or just a glossary entry?** → **Glossary entry only.** Reasons: (a) the three-of-three filter (AC-DOC-1) gates on terminology, not on architectural commitment; (b) the soft-break sites are documented IN this spec, which any future re-litigation will reference; (c) a CONTEXT.md section would imply "these are conceptual ideas operators care about," which they aren't (operators just want the catalog to work). A glossary entry for the `_`-prefix-exclusion convention covers the realistic onboarding gap.

- **OQ-12: Should `items/004-grep-evidence.md` reproduce the file path in the repo verbatim, or be a fresh file?** → **Fresh file.** It's an artifact created by this spec. The inline "Grep evidence" section of this spec is the canonical version; `004-grep-evidence.md` is a verbatim copy + format-friendly rendering. Cross-link both ways.

- **OQ-13: Does the test file need a `describe` block hierarchy matching the AC numbering (AC-T-2 through AC-T-5)?** → **Yes — group by intent.** Use one outer `describe('catalogBuilder — real-corpus invariants (AC-T-2..5)')` block with 4 `it(...)` cases inside, one per AC. Mirrors the existing per-AC grouping in `catalogBuilder.test.mjs` (`describe('catalogBuilder — cross_functional scan (AC-CB-1, AC-CB-2)')`).

- **OQ-14: Should the spec explicitly say "no PR is opened for this item alone"?** → **No, follow the run-level convention.** Per MASTER-SPEC's "Acceptance for the whole run" section, all 5 items merge into `autodev/xf-stage-a-cleanup-feature` and the feature branch is the single PR surface. Each item still ships through the per-item flow (spec → plan → branch → implement → ship → QA → review → fix → merge), but the merge target is the feature branch, not main. This item does NOT need a special "PR-less" note.

- **OQ-15: Are there any downstream consumers of `_catalog.json` outside `strategy-knowledge` that could regress on a content-hash change?** → **No.** The only readers of `_catalog.json` are `strategy-knowledge/scripts/lib/wikiRetrieval.*.mjs` (catalog rebuild + retrieve), which read `entries[]` and `content_hash` for change detection. Other skills (`qa-plan-orchestrator`, `qa-plan-gap-miner`) read articles via the `loadRelevantKnowledge` facade, which delegates to `wikiRetrieval` — they never read `_catalog.json` directly. No external consumer to worry about.

- **OQ-16: Does the `content_hash` invariant work need a CHANGELOG entry?** → **No.** The repo doesn't ship a user-facing CHANGELOG for per-item work; the PR description is the operator-visible artifact. AC-DOC-3's release-notes one-liner is the equivalent.

- **OQ-17: Should the spec include "Sites in scope" table like item 003?** → **Yes, but simplified.** This item touches only test + docs files, so the table is short. See "Sites in scope" section below.

- **OQ-18: Are there any third-party-import / dependency hooks the new test file introduces?** → **No.** Uses only `vitest` (already in `devDependencies`) and the existing `buildCatalog` import from `lib/catalogBuilder.mjs`. No new npm dependency.

- **OQ-19: Should the invariant test handle the case where `knowledge/` is absent (e.g. running on a stripped-down CI image)?** → **Yes — `it.skip` with reason.** If `existsSync(knowledgeDir) === false` at test-resolve time, the entire suite skips with a SKIP message naming the missing path. This handles the edge case where someone clones the repo and runs tests without populating the wiki — the invariant tests should not break that flow. Implementation: a top-level `if (!existsSync(knowledgeDir)) describe.skip(...) else describe(...)` guard, OR a `beforeAll` that calls `ctx.skip()` on missing-dir. Either is acceptable.

- **OQ-20: Does the `items/004-grep-evidence.md` file get committed even though its contents are duplicated in the inline "Grep evidence" section of this spec?** → **Yes.** Reasons: (a) the inline version lives inside `004-spec.md` which is dense — a separate evidence file is easier to link to from issue comments / external context; (b) AC-EV-1 commits the evidence file as the load-bearing artifact; (c) the inline version is the canonical version (spec authoritative), the file is a render-friendly copy. Cross-reference both ways.

---

## Sites in scope (exact paths)

| File | Type | Change |
|------|------|--------|
| `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs` | new (test) | 4 `it(...)` cases per AC-T-2..5; reads real on-disk `knowledge/` via `import.meta.url`. |
| `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs` | edit (test) | One additional `expect(...)` line in the existing "warns on an unrecognized frontmatter type" test (AC-T-6). |
| `docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md` | new (doc) | Reproducible grep commands + their output as of 2026-05-22 (AC-EV-1..4). |
| `CONTEXT.md` | edit (doc) | One glossary entry for the `_`-prefix exclusion convention (AC-DOC-1). |
| `docs/2026-05-22-xf-stage-a-cleanup/items/004-spec.md` | new (doc) | This file. |

**Out of scope (explicitly NOT touched):**
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` — production source unchanged (per AC-T-1, AC-X-1).
- `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` — `ARTICLE_TYPES` and `isValidArticleType` unchanged.
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — catalog consumer unchanged.
- `skills/strategy-knowledge/scripts/lib/tagRegistry.mjs` — unrelated.
- All `cmd-*.mjs` CLI entry points — unchanged.
- `knowledge/` content — no article additions, deletions, or edits.
- `docs/adr/*` — no new ADR (per AC-DOC-2).
- All other skills (`qa-plan-orchestrator`, `qa-plan-gap-miner`) — different skills, different invariants.

---

## Test plan (summary)

Each AC maps to at least one test assertion or doc artifact:

- **AC-EV-1..4 (grep evidence):** Verified by committing `items/004-grep-evidence.md` with the captured outputs. Reviewer reads the file and confirms the commands are reproducible.
- **AC-T-1 (no production source change):** Verified via `git diff main -- skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` (must be empty).
- **AC-T-2 (real-corpus non-canonical type detection):** `catalogBuilder.invariant.test.mjs` — `it('emits zero warnings against the live knowledge corpus', ...)`. Asserts `warnings === []` and every `entry.type ∈ ARTICLE_TYPES`.
- **AC-T-3 (real-corpus no `_*.md` in scanned subdirs):** Same file — `it('has no _-prefixed .md files in knowledge/domain or knowledge/operational', ...)`. Asserts `readdirSync(...).filter(f => f.startsWith('_') && f.endsWith('.md'))` is empty for both subdirs.
- **AC-T-4 (catalog count sanity):** Same file — `it('produces at least one catalog entry from the live knowledge corpus', ...)`. Asserts `catalog.entries.length >= 1`.
- **AC-T-5 (content_hash shape):** Same file — `it('produces a valid 32-char hex md5 content_hash', ...)`. Asserts `/^[a-f0-9]{32}$/.test(catalog.content_hash)`.
- **AC-T-6 (existing test additive assertion):** `catalogBuilder.test.mjs` — one line added inside the existing AC-CB-3 test asserting the coerced type equals the subdir name.
- **AC-T-7 (test naming convention):** Verified by file name.
- **AC-DOC-1 (CONTEXT.md glossary entry):** Verified by `git diff main -- CONTEXT.md` showing the new entry.
- **AC-DOC-2 (no ADR):** Verified by absence — `docs/adr/` is unchanged.
- **AC-X-1..5 (cross-cutting):** Verified via `git diff main` showing only the files in the "Sites in scope" table change.

Full run: `cd skills/strategy-knowledge && npm test`. Expected: all existing tests pass (including the lightly-extended AC-CB-3 test) + 4 new tests pass.

---

## Release notes (for the eventual PR)

> `strategy-knowledge` gains defensive invariant tests for the catalog builder: the live `knowledge/domain/` and `knowledge/operational/` corpora are now checked at test time for zero non-canonical `type:` frontmatter values and zero `_*.md` files inside the scanned subdirs. Empirical grep evidence (captured at 2026-05-22) confirms both soft-break sites in `catalogBuilder.mjs` (the type-coercion fallback at line 74 and the underscore-prefix filter at line 30) have never been triggered by a real or historical article. No production source change; tests + a small CONTEXT.md glossary entry only.

---

## Resolved decisions (autonomy override, no live operator)

Auto-resolved per the autodev grill directive. Each RD records a question raised during the grill pass and the auto-accepted answer.

- **RD-1 (pure verification posture confirmed by 5-grep evidence).** The MASTER-SPEC framed this item as "primarily verification, contingent fix." Five greps later (commands captured in AC-EV-2), the evidence is unambiguous: zero non-canonical `type:` values, zero `_*.md` files in scanned subdirs, zero such files in git history. The item ships as pure verification + defensive tests; production code is untouched. If a future operator adds an article with a typo'd `type:`, the new invariant test (AC-T-2) catches it BEFORE the article ships, which is the right gate.

- **RD-2 (test reads REAL on-disk corpus, not fixtures).** Considered: write a synthetic fixture mirroring the 10 current articles. Rejected: a fixture drifts every time an article is added, forcing the test to update for unrelated reasons. The live read self-maintains and is the correct shape for an invariant pin.

- **RD-3 (production behavior of line 74 unchanged — warn-and-fallback stays).** Rejected alternatives:
  - "Preserve raw value" — pushes canonical-set validation downstream to query consumers; wrong direction.
  - "Fail loud (throw)" — breaks every catalog read for one bad article; too aggressive for a non-blocking issue.
  - The existing warn-and-fallback emits the right signal (warnings array → ops dashboard) and falls back gracefully (catalog still builds).

- **RD-4 (production behavior of line 30 unchanged — silent filter stays).** Rejected alternatives:
  - "Warn on `_`-prefix exclude" — would generate two warnings on every catalog build (for the cross_functional templates), polluting the warnings array.
  - "Fail loud" — same heavy-cost problem as RD-3.
  - The defensive test (AC-T-3) catches the case at test time; runtime warnings would be noisier than the test signal.

- **RD-5 (no env var for `strict mode`).** Considered: introduce `SK_STRICT_TYPES=1` to flip the line-74 behavior from coerce-with-warn to throw. Rejected: invents operational complexity for a problem that doesn't exist (zero triggers in corpus + history). If a future item proves a need, add the flag then.

- **RD-6 (no ADR — three-of-three score 0/3).** Re-checked the ADR filter explicitly:
  - (a) hard to reverse? **NO** — adding/removing a test is trivial.
  - (b) surprising without context? **NO** — "we ran greps and confirmed clean" is documentation, not a decision.
  - (c) real trade-off? **NO** — alternatives (RD-3 / RD-4) were rejected with one-line rationales, no architectural commitment made.
  - Result: 0/3. No ADR. The spec + grep evidence file are the durable record.

- **RD-7 (CONTEXT.md term IS added — three-of-three score 3/3).** Re-checked the CONTEXT.md filter explicitly:
  - (a) project-specific terminology? **YES** — the `_`-prefix exclusion is a per-tool convention that does not exist in standard fs operations or in `find` semantics.
  - (b) collides with general meaning? **YES** — a Unix reader expects `_*` to be a glob/private-name marker (filesystem level), not a per-tool catalog-exclusion rule.
  - (c) future reader misunderstanding likely? **YES** — an article author who names a file `_my_draft.md` will see it silently vanish from search results with no warning at runtime.
  - Result: 3/3. Add the entry (AC-DOC-1).

- **RD-8 (defensive test file separate from existing `catalogBuilder.test.mjs`).** OQ-2 captures the rationale. The `.invariant.` infix is operationally meaningful — it tells a reader "this fails if the live corpus drifts," distinct from temp-dir tests.

- **RD-9 (real-corpus test handles missing `knowledge/` gracefully).** OQ-19 captures the `it.skip` pattern. A stripped-down CI image (no wiki populated) does not have to break this test suite; the skip path is the right escape hatch.

- **RD-10 (count assertion is `>= 1`, not exact).** OQ-8 captures the rationale. Pinning to 10 would churn the test; pinning to "non-empty" catches the real failure mode (catalog builder regression) without coupling to corpus growth.

- **RD-11 (additive assertion to existing test is the smallest possible contract pin).** AC-T-6 adds ONE line. It pins the coercion behavior so a future "preserve raw" refactor cannot land without deliberate test update. Smallest possible defensive footprint while still being load-bearing.

- **RD-12 (path resolution uses `import.meta.url`).** Constraint section + OQ-6 capture the rationale. Stable across invocation contexts.

- **RD-13 (grep evidence file is permanent — committed, not gitignored).** AC-EV-1 commits the file. Reasons: (a) durable record beyond the autodev run; (b) future reader can re-run the commands and diff against the snapshot; (c) the file is small (~50 lines), no storage concern.

- **RD-14 (no plan / no implementation work beyond test + docs).** The "plan" phase of the autodev cycle for this item should be brief — the work is enumerating the 3 test cases (AC-T-2/3/4/5 each is one `it(...)` block), the existing-test extension (AC-T-6 is one `expect(...)` line), the grep-evidence file (AC-EV-1 is a doc copy), and the CONTEXT.md edit (AC-DOC-1 is a glossary entry). Total LOC delta < 100 lines. Single commit on the per-item branch is realistic.

- **RD-15 (no downstream consumer drift).** OQ-15 confirms no consumer outside `strategy-knowledge` reads `_catalog.json`. The invariant tests catch internal regressions; external consumers are unaffected.

### Cross-references back to the spec

- AC-T-1 affirmed via RD-1 (verification posture) + RD-3/RD-4 (rejected production changes).
- AC-DOC-1 affirmed via RD-7 (CONTEXT.md filter passes).
- AC-DOC-2 affirmed via RD-6 (ADR filter fails).
- AC-EV-1..4 affirmed via RD-13 (durable artifact).
- AC-T-2..5 affirmed via RD-2 (real-corpus over fixtures) + RD-12 (path resolution) + RD-9 (missing-dir skip).

---

## Resolved decisions (item-004 grill pass)

Grilled on 2026-05-22 under autonomy override. Three new questions raised; all auto-resolved. Two prior OQ answers reinforced. No spec lines struck.

| RD | Question | Resolution |
|----|----------|------------|
| RD-16 | Is the `_`-prefix convention LOAD-BEARING (i.e. depended on by more than one site)? | **YES — two sites.** `catalogBuilder.mjs:30` AND `skills/qa-plan-gap-miner/scripts/lib/loadExistingPatterns.mjs:13` both apply the identical `.filter(f => f.endsWith('.md') && !f.startsWith('_'))`. The second site explicitly comments "Excludes _-prefixed files per item 001's underscore-prefix exclusion convention." Two-site dependency confirms the convention is a project-wide rule, not a one-off filter. Strengthens AC-DOC-1: the CONTEXT.md entry MUST name both sites so future readers tracing the convention find both. (Implemented in the CONTEXT.md edit — both sites named.) |
| RD-17 | Real-corpus tests vs synthetic fixtures — which is the right shape for the invariant? | **REAL-CORPUS WINS.** Considered: write a synthetic fixture mirroring the 10 current articles into a `mkdtempSync` dir. Rejected for three reasons: (a) fixture drift — every new article would require a fixture update for unrelated reasons; (b) loses the load-bearing signal — the entire point of an "invariant" test is to fail when the LIVE corpus deviates, which a synthetic copy cannot catch; (c) the missing-dir skip path (RD-9 / OQ-19) handles the CI-without-corpus edge case cleanly. Affirms RD-2. The fragility critique ("any new article could break the test") is real but mis-aimed: the test asserts SHAPE, not content. New articles only break the test if they violate the invariant — which is exactly the desired signal. |
| RD-18 | Corner case: is there a `_template.md` or `_*.md` file in the SCANNED subdirs (`domain/`, `operational/`) under any nested skill-local `knowledge/` path that could confuse a reader of the spec? | **NO — but worth noting.** Grep shows `_template.md` files exist ONLY at: (a) `knowledge/_template.md` (repo-root scaffolding, NOT scanned because builder enumerates `ARTICLE_TYPES` subdirs); (b) `skills/strategy-knowledge/knowledge/cross_functional/_template.md` and `_template_cross_cut_ac.md` (skill-local, NOT the repo-root path the catalog builder scans when invoked from QPO Phase 0). The repo-root `knowledge/cross_functional/` directory **does not exist** as of 2026-05-22 — `catalogBuilder.mjs:26` skips it silently via the `if (!existsSync(dir)) continue` guard. AC-T-3 correctly limits the scan to `domain/` and `operational/`; `cross_functional/` exemption is documented in OQ-10. No spec correction needed. |

### Additions to AC text

- **AC-DOC-1 (CONTEXT.md entry)** — clarified scope. The entry MUST cite BOTH sites where the convention is enforced (`catalogBuilder.mjs:30` AND `loadExistingPatterns.mjs:13`), not just the one in `catalogBuilder.mjs`. Per RD-16, the convention is project-wide. The CONTEXT.md edit committed in the grill commit now reflects this — both file paths are named in the new term entry.

### Reinforced (no changes to spec text)

- **OQ-2 / RD-8**: New file (`catalogBuilder.invariant.test.mjs`), not extension to existing `catalogBuilder.test.mjs`. The `.invariant.` infix is operationally meaningful — readers know what shifts when the test fails. Grill confirms.
- **OQ-19 / RD-9**: Missing-`knowledge/`-dir skip path stays. Stripped-down CI images don't have to populate the wiki to run unit tests.
- **OQ-3 / OQ-4 / RD-3 / RD-4**: Production code unchanged. Empirical grep evidence (5 commands, zero hits in current corpus and full git history) is the load-bearing justification.

### ADR check (re-run for item-004 grill pass)

- (a) hard to reverse? **NO** — adding/removing a test or a glossary entry is trivial.
- (b) surprising without context? **NO** — "we ran 5 greps, found zero triggers, added defensive tests" is documentation, not a decision worth preserving as an ADR.
- (c) real trade-off? **NO** — alternatives (RD-3 / RD-4 / RD-5 / RD-17) all rejected with one-line rationales; no architectural commitment made.
- Result: **0/3. No ADR.** Affirms RD-6 / AC-DOC-2.

### Cross-references (item-004 grill pass additions)

- AC-DOC-1 affirmed by RD-16 (two-site dependency) → CONTEXT.md entry names both sites.
- AC-T-2..5 affirmed by RD-17 (real-corpus over fixtures, drift critique is mis-aimed) → no change to AC text.
- AC-T-3 affirmed by RD-18 (no `_*.md` in scanned subdirs anywhere on disk; `cross_functional/` exempt is correctly documented).

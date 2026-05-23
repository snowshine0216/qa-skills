# `content_hash` invariant verification + contingent guard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship defensive invariant tests for `catalogBuilder.mjs` against the real on-disk `knowledge/` corpus + commit the empirical grep evidence justifying ZERO production source change. Pin the project-wide `_`-prefix exclusion convention in CONTEXT.md. Verify the production source file's bytes are unchanged at the end.

**Architecture:** Pure-verification + defensive-test item. No new production module, no new env var, no new CLI flag, no new package. Two new files (one test, one evidence doc), three edits (one existing test +1 line, one CONTEXT.md edit landed in the grill pass, one spec edit if any drift). Reads the REAL `knowledge/` tree via `import.meta.url` path resolution.

**Tech Stack:** Node 22 (ESM), vitest, `node:fs` (`readdirSync`, `existsSync`), `node:path`, `node:url` (`fileURLToPath`). No new packages.

---

## File Structure

**Files created:**
- `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs` — 4 `it(...)` cases (AC-T-2..5) reading the real repo-root `knowledge/` dir. ~80 LOC. Missing-dir skip path (RD-9 / OQ-19).
- `docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md` — reproducible grep commands + outputs as of 2026-05-22. ~80 lines markdown.

**Files modified:**
- `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs` — ONE additional `expect(...)` line inside the existing AC-CB-3 test (line ~51, the "warns on an unrecognized frontmatter type" case). Pins the coercion behavior (AC-T-6).

**Files already modified by the grill pass (no further edit needed in implementation):**
- `CONTEXT.md` — `_`-prefix exclusion term entry already landed in commit `210595b`. Implementation should `git diff` only to confirm the grill commit covered AC-DOC-1.

**Files NOT touched (explicit non-goals per AC-T-1, AC-X-1):**
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` — production source unchanged.
- `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` — `ARTICLE_TYPES` and `isValidArticleType` unchanged.
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — catalog consumer unchanged.
- All `cmd-*.mjs` CLI entry points — unchanged.
- `knowledge/` content — no article additions, deletions, or edits.
- `docs/adr/*` — no new ADR (per AC-DOC-2 / RD-6).

---

## Task 1: Create the grep evidence file

**Files:**
- Create: `docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md`

Covers **AC-EV-1**, **AC-EV-2**, **AC-EV-3**, **AC-EV-4**.

- [ ] **Step 1: Re-run the five grep commands from the repo root**

Run each command in turn from `/Users/xuyin/Documents/Repository/qa-skills/` (repo root). Capture each command's stdout verbatim. Order MUST match AC-EV-2's enumeration.

```bash
# Check 1
find knowledge/ -name "*.md" | sort

# Check 2a
grep -rln "^type:" knowledge/domain/ knowledge/operational/

# Check 2b
for f in knowledge/domain/*.md knowledge/operational/*.md; do
  val=$(grep -m1 "^type:" "$f" | sed 's/^type:[[:space:]]*//')
  echo "$(basename "$f"): type=[$val]"
done

# Check 3
find knowledge/domain knowledge/operational -name "_*.md"

# Check 4
git log --all --diff-filter=A --name-only --format= -- 'knowledge/domain/_*.md' 'knowledge/operational/_*.md' | sort -u

# Check 5
git log --all --diff-filter=D --name-only --format= -- 'knowledge/domain/' 'knowledge/operational/' | sort -u
```

- [ ] **Step 2: Write the evidence file**

Create `docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md` with this exact content (substituting actual command outputs into the result blocks):

````markdown
# Grep evidence — Item 004: `content_hash` invariant verification

**Spec:** [`items/004-spec.md`](./004-spec.md)
**Run date:** 2026-05-22
**Branch:** `autodev/xf-stage-a-cleanup-feature` (post-grill commit `210595b`)
**Purpose:** Empirical justification for the no-production-source-change conclusion in `items/004-spec.md`. The five greps below collectively prove zero real-world triggers (current OR historical) for the two soft-break sites in `catalogBuilder.mjs:30` (the `_`-prefix filter) and `catalogBuilder.mjs:74` (the non-canonical-type coercion fallback). A future reader can re-run each command verbatim and expect (a) the same output modulo articles added after 2026-05-22 and (b) the same conclusion.

---

## Check 1: inventory of all `.md` files under `knowledge/`

**What this checks:** the full surface area of `.md` files the catalog builder COULD see, broken into scanned (`domain/`, `operational/`) and not-scanned subdirs.

```bash
find knowledge/ -name "*.md" | sort
```

```text
<paste full output of Check 1 here, verbatim>
```

**Interpretation:** 4 domain articles + 6 operational articles = 10 scanned articles. Two `_*.md` at `knowledge/` root level (`_index.md`, `_template.md`) which are NOT scanned by `catalogBuilder.mjs:20-24` (the for-loop enumerates `ARTICLE_TYPES` subdirs only). Files under `knowledge/raw/` are intentionally out of scope (raw staging area).

---

## Check 2: every `type:` frontmatter value across scanned subdirs

**What this checks:** whether any article's `type:` value is non-canonical (i.e. would trigger the soft fallback at `catalogBuilder.mjs:74`).

Step 2a — confirm every article has a `type:` line:

```bash
grep -rln "^type:" knowledge/domain/ knowledge/operational/
```

```text
<paste full output of Check 2a here, verbatim>
```

Step 2b — extract the value from each file:

```bash
for f in knowledge/domain/*.md knowledge/operational/*.md; do
  val=$(grep -m1 "^type:" "$f" | sed 's/^type:[[:space:]]*//')
  echo "$(basename "$f"): type=[$val]"
done
```

```text
<paste full output of Check 2b here, verbatim>
```

**Interpretation:** every article's `type:` value matches the subdir it lives in. No typos (`domian`, `Doman`, `domain ` with trailing space), no legacy values, no empty strings. The `catalogBuilder.mjs:74` coercion path is provably never hit by the live on-disk catalog. The invariant test `catalogBuilder.invariant.test.mjs` (AC-T-2) pins this contract going forward.

---

## Check 3: `_*.md` files currently in `knowledge/domain/` or `knowledge/operational/`

**What this checks:** whether the `_`-prefix filter at `catalogBuilder.mjs:30` is currently silently excluding any article.

```bash
find knowledge/domain knowledge/operational -name "_*.md"
```

```text
<paste full output of Check 3 here — typically empty>
```

**Interpretation:** zero `_*.md` files in either scanned subdir today. The filter is provably never hit by the current corpus. The invariant test `catalogBuilder.invariant.test.mjs` (AC-T-3) pins this going forward. Note: this check intentionally excludes `cross_functional/` — that subdir holds intentional templates by design (item 001 of PR #206) and the `_`-prefix exclusion is operating AS DESIGNED there.

---

## Check 4: historical `_*.md` adds in those subdirs (git log across all branches)

**What this checks:** whether any `_*.md` has EVER been committed under `knowledge/domain/` or `knowledge/operational/` in the repo's history, even on branches that have since been deleted.

```bash
git log --all --diff-filter=A --name-only --format= -- 'knowledge/domain/_*.md' 'knowledge/operational/_*.md' | sort -u
```

```text
<paste full output of Check 4 here — typically empty>
```

**Interpretation:** no `_*.md` has ever been committed under `knowledge/domain/` or `knowledge/operational/` in the entire git history. The soft-break filter has NEVER been triggered, including by accident. Both ACs (current + historical) confirm zero impact.

---

## Check 5: historical deletions in scanned subdirs (cross-check)

**What this checks:** whether any article that previously existed in scanned subdirs was removed in a way that might be relevant to the invariant (e.g. an `_*.md` rename or a typo'd `type:` value that got fixed by deletion).

```bash
git log --all --diff-filter=D --name-only --format= -- 'knowledge/domain/' 'knowledge/operational/' | sort -u
```

```text
<paste full output of Check 5 here>
```

**Interpretation:** one historical deletion is expected — `knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md.archived-20260419`. This file is OUT OF SCOPE for both soft breaks:
- (a) does not match `_*.md` (no leading underscore — the `_` filter is unrelated);
- (b) does not end in `.md` (the `.md.archived-20260419` suffix means the `.endsWith('.md')` filter would have excluded it from the catalog anyway, by file extension, not by the `_` filter).

The deletion is the result of an explicit archive convention (renaming archived articles with a date-stamped suffix), unrelated to the invariants this item verifies.

---

## Conclusion

Five greps across the current corpus AND the full git history of the repo confirm: ZERO non-canonical `type:` values, ZERO `_*.md` files in scanned subdirs (current or historical), ZERO ambiguous cases. Both soft-break sites in `catalogBuilder.mjs` (`:30` and `:74`) are provably never hit by the real catalog. The "minor safeguard" the MASTER-SPEC mentions is realized as defensive tests (`catalogBuilder.invariant.test.mjs`) + this evidence file + the CONTEXT.md `_`-prefix exclusion glossary entry. No production code change.

See `items/004-spec.md` for the full AC list and resolved decisions. See `catalogBuilder.invariant.test.mjs` (AC-T-2..5) for the dynamic-check counterpart to this snapshot.
````

Note: the four `<paste full output ...>` placeholders MUST be replaced with the actual stdout from each command. Do not paraphrase, do not truncate. If a command produces no output, write `(empty — no output)` in the code block.

- [ ] **Step 3: Verify the file passes AC-EV-1..4**

```bash
# AC-EV-1: file exists and is committed in same PR as spec
ls -la docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md

# AC-EV-2: all 5 grep commands are present as code blocks (count should be 6 — one bash block per Check, plus the for-loop in Check 2b)
grep -c '^```bash' docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md
# Expected: 6

# AC-EV-3: file is human-readable Markdown
file docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md

# AC-EV-4: cites both catalogBuilder.mjs:30 AND catalogBuilder.mjs:74
grep -c 'catalogBuilder.mjs:30' docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md
grep -c 'catalogBuilder.mjs:74' docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md
# Each expected: >= 1
```

**Success criteria:** Five grep commands captured with verbatim outputs and per-check interpretation. File renders cleanly in GitHub PR review.

---

## Task 2: Write the defensive invariant test file

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs`

Covers **AC-T-2**, **AC-T-3**, **AC-T-4**, **AC-T-5**, **AC-T-7** (naming), **RD-9** (missing-dir skip), **RD-12** (`import.meta.url` path resolution).

- [ ] **Step 1: Write the test file**

Create `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs` with this exact content:

```javascript
// skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs
//
// Real-corpus invariant tests for the catalog builder (AC-T-2..5 in item 004).
// Unlike the sibling catalogBuilder.{test,xfFields}.test.mjs files which use
// mkdtempSync + synthetic fixtures, these tests resolve the REAL repo-root
// knowledge/ directory via import.meta.url and run buildCatalog against it.
// They fail loudly if a future article introduces a non-canonical `type:`
// value or an `_*.md` filename in knowledge/domain/ or knowledge/operational/.
//
// Path resolution rationale (RD-12 / OQ-6): import.meta.url is stable
// regardless of vitest invocation context (repo-root npm test vs per-skill
// cd skills/strategy-knowledge && npm test). process.cwd() is not.
//
// Missing-dir skip (RD-9 / OQ-19): a stripped-down CI clone without
// knowledge/ populated should not break this suite.

import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../lib/catalogBuilder.mjs'
import { ARTICLE_TYPES } from '../lib/articleFrontmatter.mjs'

// Resolve the repo-root knowledge/ directory. This test file lives at:
//   <repo>/skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs
// so the repo root is four directories up.
const thisFile = fileURLToPath(import.meta.url)
const repoRoot = resolve(thisFile, '../../../../..')
const knowledgeDir = join(repoRoot, 'knowledge')

const corpusPresent = existsSync(knowledgeDir)
const describeOrSkip = corpusPresent ? describe : describe.skip
const skipReason = corpusPresent
  ? ''
  : ` (knowledge/ absent at ${knowledgeDir} — stripped CI clone? skipping invariant suite)`

describeOrSkip(`catalogBuilder — real-corpus invariants (AC-T-2..5)${skipReason}`, () => {
  it('emits zero warnings against the live knowledge corpus (AC-T-2)', async () => {
    const { catalog, warnings } = await buildCatalog(knowledgeDir)
    // Zero unrecognized-type warnings + zero unreadable-dir warnings means
    // every article's `type:` is canonical and every scanned subdir is readable.
    expect(warnings).toEqual([])
    // Every entry's type belongs to the closed enum ARTICLE_TYPES.
    for (const entry of catalog.entries) {
      expect(ARTICLE_TYPES).toContain(entry.type)
    }
  })

  it('has no _-prefixed .md files in knowledge/domain or knowledge/operational (AC-T-3)', () => {
    // Explicitly skip cross_functional/ — that subdir intentionally holds
    // templates (_template.md, _template_cross_cut_ac.md) by design per
    // item 001 of PR #206. The `_`-prefix filter is operating AS DESIGNED
    // there. The risk this test pins is _*.md files SLIPPING INTO domain/
    // or operational/ where they would silently vanish from search.
    const scannedSubdirs = ['domain', 'operational']
    for (const sub of scannedSubdirs) {
      const dir = join(knowledgeDir, sub)
      if (!existsSync(dir)) continue
      const offenders = readdirSync(dir)
        .filter(f => f.startsWith('_') && f.endsWith('.md'))
      expect(offenders, `unexpected _-prefixed .md in knowledge/${sub}/`).toEqual([])
    }
  })

  it('produces at least one catalog entry from the live knowledge corpus (AC-T-4)', async () => {
    const { catalog } = await buildCatalog(knowledgeDir)
    // Pin "non-empty" (NOT the exact count of 10) so future article adds
    // don't churn this test. The real failure mode this catches is a
    // catalog-builder regression that empties the catalog entirely
    // (e.g. a typo in ARTICLE_TYPES or a bad path-resolution change).
    expect(catalog.entries.length).toBeGreaterThanOrEqual(1)
  })

  it('produces a valid 32-char hex md5 content_hash (AC-T-5)', async () => {
    const { catalog } = await buildCatalog(knowledgeDir)
    // Shape check on the operator-visible invariant. Determinism is
    // already covered by catalogBuilder.test.mjs:60-74 on a temp dir.
    expect(catalog.content_hash).toMatch(/^[a-f0-9]{32}$/)
  })
})
```

- [ ] **Step 2: Verify the test runs and passes**

```bash
cd skills/strategy-knowledge && npm test -- catalogBuilder.invariant.test.mjs
```

Expected: 4 passing tests under `catalogBuilder — real-corpus invariants (AC-T-2..5)`. If the repo-root `knowledge/` directory is absent (stripped CI clone), the whole describe block skips with the reason string in its label.

- [ ] **Step 3: Confirm naming convention (AC-T-7)**

```bash
ls skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs
# Expected: file exists. The `.invariant.` infix matches the existing
# pattern catalogBuilder.{test,xfFields}.test.mjs.
```

**Success criteria:** All 4 invariant tests pass against the live `knowledge/` corpus. File naming follows the `catalogBuilder.<intent>.test.mjs` pattern.

---

## Task 3: Extend the existing AC-CB-3 test with the coercion-contract assertion

**Files:**
- Modify: `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs`

Covers **AC-T-6**, **RD-11** (smallest possible contract pin).

The existing test at lines 44-52 already asserts:
1. `catalog.entries[0].type` is `'cross_functional'` (already at line 50).
2. The warning array contains a message naming both the file path AND the typo'd value (line 51).

Reading the existing assertion at line 50 more carefully:

```javascript
expect(catalog.entries[0].type).toBe('cross_functional') // fell back to subdir
```

This ALREADY pins the coercion contract — the entry's `type` field is the subdir name, not the typo'd value. **Therefore AC-T-6 is effectively already covered by the existing test.**

However, AC-T-6 prescribes ONE additional `expect(...).toBe(...)` line that pins the SAME contract more explicitly with an inline comment naming the AC. Per RD-11, the smallest defensive pin is the right footprint. The added line documents intent for future readers.

- [ ] **Step 1: Add the AC-T-6 assertion below the existing fallback check**

Edit `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs`, line 50.

Before (lines 49-52):
```javascript
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].type).toBe('cross_functional') // fell back to subdir
    expect(warnings.some(w => w.includes('cross_functional/x.md') && w.includes('not_a_real_type'))).toBe(true)
  })
```

After (lines 49-53 — insert one new line between the existing fallback check and the warnings check):
```javascript
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].type).toBe('cross_functional') // fell back to subdir
    expect(catalog.entries[0].type).not.toBe('not_a_real_type') // AC-T-6 (004): coercion contract pinned — raw typo MUST NOT pass through to catalog entry
    expect(warnings.some(w => w.includes('cross_functional/x.md') && w.includes('not_a_real_type'))).toBe(true)
  })
```

The new line is the explicit AC-T-6 contract pin: a future refactor that changes line 74 of `catalogBuilder.mjs` to preserve the raw value (instead of falling back to the subdir name) cannot land without deliberately updating this test. Without the pin, only the existing fallback check would fail — and a careless reader might assume the existing line is asserting a different invariant.

- [ ] **Step 2: Verify the existing test still passes with the new line**

```bash
cd skills/strategy-knowledge && npm test -- catalogBuilder.test.mjs
```

Expected: all existing tests pass, including the lightly-extended AC-CB-3 case.

**Success criteria:** One line added at line 51 of `catalogBuilder.test.mjs`. Existing test suite stays green.

---

## Task 4: Verify CONTEXT.md `_`-prefix entry (landed in grill commit)

**Files:**
- Verify only: `CONTEXT.md` — no further edit expected.

Covers **AC-DOC-1** (already implemented in grill commit `210595b`).

- [ ] **Step 1: Confirm the `_`-prefix exclusion term is present**

```bash
grep -A 3 "_-prefix exclusion" CONTEXT.md
```

Expected output: a 4-line preview starting with the term definition heading and listing both enforcement sites (`catalogBuilder.mjs:30` AND `loadExistingPatterns.mjs:13`). Per RD-16, the entry MUST name both sites.

- [ ] **Step 2: If the entry is missing or incomplete, add it**

Only do this if Step 1 grep returns no result. Add the following block to `CONTEXT.md` under the "Wiki" section, after the `Stage B byproduct fixtures` entry:

```markdown
**`_`-prefix exclusion**:
A project-specific filter convention applied to `.md` files inside `knowledge/{domain,operational,cross_functional}/` (and `knowledge/cross_functional/` again when scanned by gap-miner): any file whose name begins with `_` is intentionally excluded from the catalog and from pattern-id scans. Implemented in two places — `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs:30` (`.filter(f => f.endsWith('.md') && !f.startsWith('_'))`) and `skills/qa-plan-gap-miner/scripts/lib/loadExistingPatterns.mjs:13` (same filter). Such files are templates or scaffolding (`_template.md`, `_template_cross_cut_ac.md`, `_index.md`), not articles. The exclusion is **silent** — no warning is emitted when a file is filtered, because the templates in `cross_functional/` are intentionally excluded by this rule and a per-build warning per template would pollute the `warnings` array. To add an article, do NOT use a leading underscore; a leading `_` causes the file to vanish from search results without any operator-visible signal at runtime. The convention is project-specific (does not exist in standard `find`/`readdir` semantics) and collides with the Unix expectation that `_*` is a private-name or glob marker rather than a per-tool catalog-exclusion rule. The invariant is pinned at test time by `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs` (no `_*.md` in `domain/` or `operational/`) — `cross_functional/` is exempt from that test because it is the one subdir where the filter is operating as designed.
_Avoid_: Hidden-file convention (collides with dot-file Unix semantics), private files (overloaded), draft files (overloaded with `status: draft`).
```

**Success criteria:** `grep "_-prefix exclusion" CONTEXT.md` returns ≥1 line; the entry names both enforcement sites.

---

## Task 5: Run the full repo test suite + verify zero production diff

**Files:**
- No file changes — verification only.

Covers **AC-T-1**, **AC-X-1**, **AC-X-2**, **AC-X-3**.

- [ ] **Step 1: Run the full strategy-knowledge test suite**

```bash
cd skills/strategy-knowledge && npm test
```

Expected: ALL tests pass, including:
- The new `catalogBuilder.invariant.test.mjs` (4 tests).
- The lightly-extended `catalogBuilder.test.mjs` (existing tests + the one new AC-T-6 assertion).
- All other strategy-knowledge tests (unchanged).

- [ ] **Step 2: Verify production source is byte-identical to the pre-item-004 state**

The pre-item-004 state is the grill commit `210595b` (which touched no production code) — earlier still is `b634ba6` (spec landing, no production code). Pre-PR-#211 the file was different, but for THIS item the relevant baseline is the post-PR-#211 state, which any commit on `autodev/xf-stage-a-cleanup-feature` after `b634ba6` reflects.

```bash
# AC-T-1: no diff vs baseline (grill commit before implementation starts)
git diff 210595b -- skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs
# Expected: empty output

# AC-X-1: no production source change anywhere in strategy-knowledge/scripts/lib/
git diff 210595b -- skills/strategy-knowledge/scripts/lib/
# Expected: empty output

# AC-X-2: no schema change — _catalog.json schema_version + content_hash algorithm unchanged.
# Verified transitively by AC-T-1 (production code unchanged → schema and hash algorithm unchanged).

# AC-X-3: no env var change. Verified by inspection — no new process.env reads or writes anywhere in this item.
git diff 210595b -- skills/strategy-knowledge/ | grep -c 'process.env'
# Expected: 0 (no env-var touches anywhere in the strategy-knowledge changes)
```

- [ ] **Step 3: Run the broader repo test suite to confirm no cross-skill regression**

```bash
# From repo root
npm test
```

Expected: all tests pass repo-wide. This item touches only test files + docs, so no other skill should regress.

- [ ] **Step 4: Verify the file-change surface matches the spec's "Sites in scope" table**

```bash
git diff --name-only 210595b
```

Expected files (in some order):
- `docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md` (new)
- `docs/2026-05-22-xf-stage-a-cleanup/items/004-plan.md` (new — this file, landed in plan commit)
- `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs` (new)
- `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs` (one-line edit)

NOT expected (would indicate scope violation):
- Any file under `skills/strategy-knowledge/scripts/lib/` (production code untouched).
- Any other skill's files.
- Any `docs/adr/` file (no ADR per AC-DOC-2 / RD-6).
- Any change to `knowledge/` contents.

**Success criteria:** All AC-T-* tests pass; production source bytes unchanged; file-change surface matches the spec exactly.

---

## Task 6 (optional): Commit the implementation

**Files:**
- All files above, staged together.

- [ ] **Step 1: Stage the implementation files**

```bash
git add \
  docs/2026-05-22-xf-stage-a-cleanup/items/004-grep-evidence.md \
  skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs \
  skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs
```

- [ ] **Step 2: Commit with a clear message**

```bash
git commit -m "$(cat <<'EOF'
feat(004): invariant tests + grep evidence for catalogBuilder soft-break sites

- New catalogBuilder.invariant.test.mjs: 4 real-corpus tests (AC-T-2..5) pinning
  no non-canonical type:, no _*.md in domain/operational/, content_hash shape,
  non-empty catalog. Resolves repo-root knowledge/ via import.meta.url (RD-12)
  with describe.skip fallback for stripped CI clones (RD-9).
- catalogBuilder.test.mjs (+1 line, AC-T-6): pin the coercion contract — a
  future "preserve raw value" refactor cannot land without deliberate test update.
- 004-grep-evidence.md: five reproducible grep commands + verbatim outputs as of
  2026-05-22 (AC-EV-1..4). Proves zero real-world triggers (current + historical)
  for either soft-break site in catalogBuilder.mjs (lines 30 + 74).

Production source bytes UNCHANGED in skills/strategy-knowledge/scripts/lib/.
EOF
)"
```

Pre-commit hook (if any) should pass — no formatter changes expected on test files.

---

## Verification checklist (mirrors spec § Test plan)

- [ ] **AC-EV-1..4** verified by `items/004-grep-evidence.md` content + cross-references.
- [ ] **AC-T-1** verified by `git diff 210595b -- skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` returning empty.
- [ ] **AC-T-2** verified by the first `it(...)` in `catalogBuilder.invariant.test.mjs` passing.
- [ ] **AC-T-3** verified by the second `it(...)` in `catalogBuilder.invariant.test.mjs` passing.
- [ ] **AC-T-4** verified by the third `it(...)` in `catalogBuilder.invariant.test.mjs` passing.
- [ ] **AC-T-5** verified by the fourth `it(...)` in `catalogBuilder.invariant.test.mjs` passing.
- [ ] **AC-T-6** verified by the new `expect(...).not.toBe('not_a_real_type')` line in `catalogBuilder.test.mjs:51`.
- [ ] **AC-T-7** verified by file naming `catalogBuilder.invariant.test.mjs`.
- [ ] **AC-DOC-1** verified by `grep "_-prefix exclusion" CONTEXT.md` (landed in grill commit `210595b`).
- [ ] **AC-DOC-2** verified by no new `docs/adr/*.md` file in the diff.
- [ ] **AC-DOC-3** PR-time: include the release-notes one-liner in the eventual PR description.
- [ ] **AC-X-1..5** verified by `git diff --name-only 210595b` matching the Sites in scope table.

---

## Risk surface

- **Repo-root path resolution** — if a future restructure moves `skills/strategy-knowledge/scripts/test/` deeper or shallower, the `resolve(thisFile, '../../../../..')` calculation breaks. Mitigation: the test runs in CI on every PR; a wrong path produces a missing-dir skip with a visible label (no silent passing). RD-9 / OQ-19 handles the corollary cleanly.
- **New article with a `type:` typo** — would fail AC-T-2 loudly with the offending file named in the warning. Operator's signal to fix the frontmatter. Working as designed.
- **`cross_functional/` dir created with `_template.md`** — would NOT fail AC-T-3 (scope is `domain/` + `operational/` only). Correct behavior per OQ-10 / RD-18.

---

## Out of scope (deliberately)

Restated from spec, for executor clarity:

- No production code change in `catalogBuilder.mjs` (AC-T-1).
- No new ADR (AC-DOC-2 / RD-6 — 0/3 ADR filter score).
- No `_catalog.json` schema bump (AC-X-2).
- No env-var change (AC-X-3).
- No strict-mode flag (RD-5).
- No fail-loud behavior change (RD-3 / RD-4).
- No fixture file mirroring the live corpus (RD-2 / RD-17 — synthetic loses the load-bearing signal).

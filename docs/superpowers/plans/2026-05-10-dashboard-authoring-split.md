# Dashboard-Authoring Skill Split + Cross-Surface Rules — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` (498 lines) into three focused files, promote four cross-surface rules into a new `domain-skills/_shared/` directory, and update `library/dashboard-authoring.md` so an agent landing on either surface sees the same shared rules.

**Architecture:** Three changes applied in a link-safe order: (1) carve `bi-web/dashboard-authoring.md` into three files (`dashboard-authoring.md` slimmed to lifecycle, plus new `filter-panel.md` and `object-browser.md`); (2) promote four shared rules to `domain-skills/_shared/{dashboard-preflight,selector-recipe,drag-drop-failure,prompt-on-first-run}.md`; (3) update Library files with link blocks + two new sections. One small classifier extension to `lib/strategy-test/topicMap.mjs` handles the new section type. Wording is preserved verbatim except where shared examples need surface-tagging.

**Tech Stack:** Markdown content (no runtime), Node 22 + vitest for the topicMap classifier change, plain bash for verification greps.

**Reference spec:** [docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md](../specs/2026-05-10-dashboard-authoring-split-design.md). Read it before starting.

---

## File Structure

**Files created:**
- `skills/strategy-test/domain-skills/_shared/README.md`
- `skills/strategy-test/domain-skills/_shared/dashboard-preflight.md`
- `skills/strategy-test/domain-skills/_shared/selector-recipe.md`
- `skills/strategy-test/domain-skills/_shared/drag-drop-failure.md`
- `skills/strategy-test/domain-skills/_shared/prompt-on-first-run.md`
- `skills/strategy-test/domain-skills/bi-web/filter-panel.md`
- `skills/strategy-test/domain-skills/bi-web/object-browser.md`

**Files modified:**
- `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` — slimmed to lifecycle only
- `skills/strategy-test/domain-skills/bi-web/README.md` — topic list update
- `skills/strategy-test/domain-skills/library/dashboard-authoring.md` — header block, two new sections, pre-flight removed
- `skills/strategy-test/domain-skills/library/filter-panel.md` — header link block
- `skills/strategy-test/domain-skills/library/search-box-selector.md` — drag-drop section stubbed
- `skills/strategy-test/domain-skills/library/README.md` — link to `_shared/`
- `skills/strategy-test/SKILL.md` — topic map + routing table
- `skills/strategy-test/workflows/report-based-authoring.md` — fix `§ 50-item pagination` link
- `lib/strategy-test/topicMap.mjs` — classifier extension
- `lib/strategy-test/tests/topicMap.test.mjs` — coverage for new section

**Single responsibility per file** (after this plan completes):

| File | Responsibility |
|---|---|
| `_shared/dashboard-preflight.md` | The 3-branch dataset-decision rule (cross-surface) |
| `_shared/selector-recipe.md` | The 4-step selector recipe + verify-via-API rule (cross-surface) |
| `_shared/drag-drop-failure.md` | The drag-drop fallback protocol (cross-surface) |
| `_shared/prompt-on-first-run.md` | Prompted dataset re-presents on first run after Save As (cross-surface) |
| `bi-web/dashboard-authoring.md` | BI Web dashboard *lifecycle* only (create / add second / remove / viz / bind / save) |
| `bi-web/filter-panel.md` | BI Web selector creation Steps 1–4 (insert / pick subtype / bind / link target) |
| `bi-web/object-browser.md` | BI Web ObjectBrowser widget (widget map, search vs browse, 50-item pagination) |
| `library/dashboard-authoring.md` | Library dashboard *lifecycle* only (with shared-rule links) |

---

## Pre-implementation context

Run these reads ONCE before starting any task — they answer "where exactly does the content live today" so each move task can cite line ranges with confidence.

```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md \
       skills/strategy-test/domain-skills/library/dashboard-authoring.md \
       skills/strategy-test/domain-skills/library/search-box-selector.md
# Expected: 498  201  206
```

**Authoritative line ranges (from the spec):**
- `bi-web/dashboard-authoring.md`:
  - Pre-flight: dataset selection — lines 4–17
  - Create dashboard / add dataset / second dataset / remove / viz / bind / save dialog / Save As 26.06 — lines 18–218 (KEEP)
  - ObjectBrowser widget map — lines 220–235
  - Search vs browse mode — lines 237–258
  - 50-item pagination — lines 260–282
  - Insert Selector / Filter widget (full Step 1–4 + Repeating + Drag-drop failure protocol + 4-step recipe + Evidence) — lines 285–479
  - Attribute prompt panel on first run — lines 481–497
- `library/dashboard-authoring.md`:
  - Pre-flight: dataset selection — lines 4–16
  - Everything else — lines 18–201 (mostly KEEP)
- `library/search-box-selector.md`:
  - Drag-and-drop failure protocol — lines 57–65 (REPLACE-WITH-STUB)

---

## Task 1: Pre-flight audit

**Goal:** Confirm no existing tooling will trip over `_shared/` and find any external references to anchors that are about to move.

**Files:**
- Read-only: greps across `skills/`, `lib/`, `docs/`

- [ ] **Step 1: Confirm no tooling filters underscore-prefixed dirs**

```bash
grep -rnE "(_[a-z]|domain-skills.*\\*)" lib/strategy-test skills/strategy-test/scripts 2>/dev/null | grep -v "tests/"
```

Expected: no hits referring to underscore-prefix exclusion. (May see unrelated underscore patterns; visually inspect — none should be `dir.startsWith('_')` or glob excludes like `'!_*'`.)

If any tooling DOES exclude underscore-prefixed dirs, stop and switch the directory name from `_shared/` to `cross-surface/` in every subsequent task. Update the spec § 12 with the resolution.

- [ ] **Step 2: Find any callers of about-to-move anchors**

```bash
grep -rn "dashboard-authoring.md#" skills docs 2>/dev/null | grep -v docs/superpowers/specs/
```

Expected: zero hits (the spec itself is excluded; no other callers expected).

If hits exist, capture them in a note for Task 11 (workflow updates may need to grow).

- [ ] **Step 3: Find plain (anchor-less) callers of `bi-web/dashboard-authoring.md`**

```bash
grep -rn "bi-web/dashboard-authoring.md" skills docs 2>/dev/null | grep -v docs/superpowers/
```

Expected hits: `skills/strategy-test/SKILL.md`, `skills/strategy-test/workflows/report-based-authoring.md` (2 references), `skills/strategy-test/domain-skills/bi-web/README.md`, `skills/strategy-test/domain-skills/bi-web/personal-views.md`. These are the files that already link to the file by path; their links remain valid (file still exists, just slimmed). Note them for Task 11 verification.

- [ ] **Step 4: No commit (read-only audit).**

---

## Task 2: Update topicMap.mjs classifier (TDD)

**Goal:** Add a new `By cross-surface rule` classification for `domain-skills/_shared/*` paths so future captures route correctly via consolidation.

**Files:**
- Modify: `lib/strategy-test/tests/topicMap.test.mjs`
- Modify: `lib/strategy-test/topicMap.mjs`

- [ ] **Step 1: Write the failing test cases**

Open `lib/strategy-test/tests/topicMap.test.mjs`. In the `classifyTopicMapSection` describe block, add three new cases to the `it.each` table:

```javascript
describe('classifyTopicMapSection', () => {
  it.each([
    ['workflows/x.md', 'By workflow'],
    ['domain-skills/bi-web/README.md', 'By surface'],
    ['domain-skills/bi-web/prompt-editor.md', 'By UI mechanic'],
    ['interaction-skills/x.md', 'By UI mechanic'],
    ['benchmarks/x.md', 'Benchmarks'],
    ['domain-skills/_shared/dashboard-preflight.md', 'By cross-surface rule'],
    ['domain-skills/_shared/selector-recipe.md', 'By cross-surface rule'],
    ['domain-skills/_shared/README.md', 'By cross-surface rule'],
    ['other/x.md', null],
  ])('%s -> %s', (frag, expected) => {
    expect(classifyTopicMapSection(frag)).toBe(expected)
  })
})
```

Also extend the `skeleton` constant at the top of the file to include the new section, so `upsertTopicMapEntry` tests can be added next:

```javascript
const skeleton = `# strategy-test

## Topic map

### By workflow

- \`workflows/cost-recording.md\` — Cost recording workflow

### By surface

- \`domain-skills/bi-web/README.md\` — BI Web surface

### By cross-surface rule

- \`domain-skills/_shared/dashboard-preflight.md\` — Pre-flight dataset selection

### By UI mechanic

- \`interaction-skills/dropdowns.md\` — Dropdowns

### Benchmarks

`
```

Add an upsert test that exercises the new section:

```javascript
describe('upsertTopicMapEntry', () => {
  // ... existing tests stay ...

  it('inserts a cross-surface entry under the new section', () => {
    const out = upsertTopicMapEntry(skeleton, {
      fragment: 'domain-skills/_shared/selector-recipe.md',
      summary: 'Selector 4-step recipe',
    })
    expect(out).toContain('- `domain-skills/_shared/selector-recipe.md` — Selector 4-step recipe')
    const sectionIdx = out.indexOf('### By cross-surface rule')
    const nextSectionIdx = out.indexOf('### By UI mechanic')
    const entryIdx = out.indexOf('selector-recipe.md` — Selector 4-step recipe')
    expect(entryIdx).toBeGreaterThan(sectionIdx)
    expect(entryIdx).toBeLessThan(nextSectionIdx)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test -- lib/strategy-test/tests/topicMap.test.mjs
```

Expected: 3 failures in `classifyTopicMapSection` (for the new `_shared/*` cases — they currently classify as `'By UI mechanic'` or `'By surface'`), 1 failure in `upsertTopicMapEntry` (`TOPIC_MAP_UNKNOWN_SECTION` thrown because the new section name isn't in `SECTION_HEADERS` yet).

- [ ] **Step 3: Update `lib/strategy-test/topicMap.mjs` with the new section**

Replace the top of the file (the `SECTION_HEADERS` constant and the `classifyTopicMapSection` function):

```javascript
// lib/strategy-test/topicMap.mjs
const SECTION_HEADERS = {
  'By workflow': '### By workflow',
  'By surface': '### By surface',
  'By cross-surface rule': '### By cross-surface rule',
  'By UI mechanic': '### By UI mechanic',
  'Benchmarks': '### Benchmarks',
}

function topicError(code, extra = {}) {
  const err = new Error(code)
  err.code = code
  Object.assign(err, extra)
  return err
}

export function classifyTopicMapSection(fragment) {
  if (fragment.startsWith('workflows/')) return 'By workflow'
  if (fragment.startsWith('domain-skills/_shared/')) return 'By cross-surface rule'
  if (/^domain-skills\/[^/]+\/README\.md$/.test(fragment)) return 'By surface'
  if (fragment.startsWith('domain-skills/')) return 'By UI mechanic'
  if (fragment.startsWith('interaction-skills/')) return 'By UI mechanic'
  if (fragment.startsWith('benchmarks/')) return 'Benchmarks'
  return null
}
```

The `_shared/` rule must come BEFORE the README regex — otherwise `domain-skills/_shared/README.md` would be misclassified as "By surface".

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- lib/strategy-test/tests/topicMap.test.mjs
```

Expected: all tests pass (existing + 3 new classifier cases + 1 new upsert case).

- [ ] **Step 5: Run the broader strategy-test test suite to confirm no regressions**

```bash
npm test -- lib/strategy-test/tests/
```

Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add lib/strategy-test/topicMap.mjs lib/strategy-test/tests/topicMap.test.mjs
git commit -m "feat(strategy-test): topicMap classifies domain-skills/_shared as cross-surface

New 'By cross-surface rule' section in SKILL.md is required for the
upcoming dashboard-authoring split (see docs/superpowers/specs/
2026-05-10-dashboard-authoring-split-design.md). Classifier rule comes
before the README check so _shared/README.md routes correctly."
```

---

## Task 3: Create `domain-skills/_shared/` directory + 5 files

**Goal:** Create the four shared-rule files plus an index README. No surface files are touched yet, so no inbound links break.

**Files:**
- Create: `skills/strategy-test/domain-skills/_shared/README.md`
- Create: `skills/strategy-test/domain-skills/_shared/dashboard-preflight.md`
- Create: `skills/strategy-test/domain-skills/_shared/selector-recipe.md`
- Create: `skills/strategy-test/domain-skills/_shared/drag-drop-failure.md`
- Create: `skills/strategy-test/domain-skills/_shared/prompt-on-first-run.md`

- [ ] **Step 1: Create the directory**

```bash
mkdir -p skills/strategy-test/domain-skills/_shared
```

- [ ] **Step 2: Write `_shared/README.md`**

```markdown
**Purpose:** Cross-surface domain rules for authoring (dashboards, documents, reports). These rules apply to BOTH BI Web (`/MicroStrategy`) and Library (`/MicroStrategyLibrary/app`) — surface-specific mechanics live in `../bi-web/*` and `../library/*`.
**Related:** [../bi-web/README.md](../bi-web/README.md), [../library/README.md](../library/README.md)

## Files

- [dashboard-preflight.md](./dashboard-preflight.md) — required dataset decision before any "Create Dashboard" click (3-branch decision tree)
- [selector-recipe.md](./selector-recipe.md) — selector creation is a 4-step recipe (insert → bind → link → verify); verify via API never button visibility
- [drag-drop-failure.md](./drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [prompt-on-first-run.md](./prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As

## When to read

- Always read all four when starting any dashboard / document / report creation scenario.
- The per-surface authoring files link back here at decision points.
```

- [ ] **Step 3: Write `_shared/dashboard-preflight.md`**

Source: port content of `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` lines 4–17 verbatim. Library lines 4–16 are a near-duplicate; merge in the one extra clause "The 'Blank Dashboard' path also forces a dataset choice on first save anyway." from the library version's "Why" paragraph.

Final structure:

```markdown
**Purpose:** The required pre-flight check before ANY "Create Dashboard" / "New Dashboard" click. Cross-surface rule — applies to both BI Web and Library.
**Related:** [./README.md](./README.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../library/dashboard-authoring.md](../library/dashboard-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md)

## Pre-flight: dataset selection (REQUIRED before any dashboard create)

[port bi-web lines 4–17 verbatim, then append the merged "Why" clause]

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../library/dashboard-authoring.md](../library/dashboard-authoring.md)
```

When porting, replace any link references like `[../../workflows/report-based-authoring.md]` with the same relative path resolved from the new location (one level deeper, so `../../workflows/...` becomes `../../workflows/...` — no change required since `_shared/` is at the same depth as `bi-web/`).

- [ ] **Step 4: Write `_shared/selector-recipe.md`**

Source: port content from `bi-web/dashboard-authoring.md` lines 467–469 (the "Selector creation is a 4-step recipe" paragraph) AND lines 386–391 (the "Verify after every attempt with `getTargetKeys()`" callout, generalized).

Final structure:

```markdown
**Purpose:** Selector / Filter / Selector-Widget creation is a 4-step recipe — none of the steps is optional. Cross-surface rule.
**Related:** [./README.md](./README.md), [./drag-drop-failure.md](./drag-drop-failure.md), [../bi-web/filter-panel.md](../bi-web/filter-panel.md), [../library/filter-panel.md](../library/filter-panel.md), [../library/search-box-selector.md](../library/search-box-selector.md)

## The 4 steps

1. **Insert** — open the canvas Insert toolbar's filter dropdown, pick the subtype (Element/Value Filter is the default for "ChangeFilter" / consumer-side filtering).
2. **Bind** — drag an attribute (or metric) from the Datasets panel onto the widget's drop zone. The widget stays inert until something is bound.
3. **Link** — link the bound widget to one or more visualizations. The widget will not actually filter anything until this step is committed.
4. **Verify** — read the link state via the per-surface API, NOT via button visibility.

## Verify via API — never trust button visibility

The "Select Target" button (or its surface-specific equivalent) is hidden the moment you enter target-selection mode — *before* the target is committed. Using button visibility as a "linked" check is a false positive.

The only authoritative verification is the per-surface API call:

- BI Web: `fb.getTargetKeys()` on the FilterBox widget; expect non-empty array.
- Library: see `../library/filter-panel.md` § "Confirm search box filter is ready".

## Why this is the most-skipped step

A selector that's been inserted (Step 1) and bound (Step 2) but never linked (Step 3) renders correctly in design mode and silently passes any "selectors exist" check, but does nothing in run mode. If the spec asks for N selectors, "N widgets with linked === true" is the only acceptable end state.

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../bi-web/filter-panel.md](../bi-web/filter-panel.md)
- [../library/dashboard-authoring.md](../library/dashboard-authoring.md)
- [../library/filter-panel.md](../library/filter-panel.md)
- [../library/search-box-selector.md](../library/search-box-selector.md)
```

- [ ] **Step 5: Write `_shared/drag-drop-failure.md`**

Source: port `library/search-box-selector.md` lines 57–65 verbatim. This is the canonical existing version of the protocol.

Final structure:

```markdown
**Purpose:** Drag-and-drop fallback protocol for binding attributes to filter / selector widgets. Cross-surface rule.
**Related:** [./README.md](./README.md), [./selector-recipe.md](./selector-recipe.md), [../bi-web/filter-panel.md](../bi-web/filter-panel.md), [../library/search-box-selector.md](../library/search-box-selector.md)

## Drag-and-drop failure protocol

[port library/search-box-selector.md lines 57–65 verbatim]

## Used by
- [../bi-web/filter-panel.md](../bi-web/filter-panel.md)
- [../library/search-box-selector.md](../library/search-box-selector.md)
```

- [ ] **Step 6: Write `_shared/prompt-on-first-run.md`**

Source: port `bi-web/dashboard-authoring.md` lines 481–497. Generalize wording: replace "BI Web" with "the editor" or "the surface" where appropriate, but keep the per-surface code block under a "BI Web example" subheading so it doesn't read as Library-confirmed.

Final structure:

```markdown
**Purpose:** When a newly-saved dashboard was built from a prompted report, the editor re-presents the prompt panel on first run. Cross-surface rule.
**Related:** [./README.md](./README.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../library/dashboard-authoring.md](../library/dashboard-authoring.md)

## Attribute prompt panel on first run after Save As

[port bi-web lines 481–483 — the "When a newly-saved dashboard..." opening paragraph]

### BI Web example

[port bi-web lines 484–495 — the bash code block + adjacent prose, retained verbatim under this subheading]

## Why

[port bi-web lines 496–497 — the "Why: File > Save As preserves..." paragraph]

<!-- TODO: re-verify the Library equivalent on Library 26.06. The behavior is server-side (Save As preserves prompt configuration), so the rule is expected to apply, but the Library-specific mechanics (selector ref naming, "Run Dashboard" surface) have not been captured in a session yet. -->

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../library/dashboard-authoring.md](../library/dashboard-authoring.md)
```

- [ ] **Step 7: Verify each file ends with a "Used by" footer**

```bash
for f in skills/strategy-test/domain-skills/_shared/*.md; do
  if [ "$(basename "$f")" = "README.md" ]; then continue; fi
  if ! grep -q "^## Used by" "$f"; then
    echo "MISSING Used-by footer: $f"; fi
done
```

Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add skills/strategy-test/domain-skills/_shared/
git commit -m "feat(strategy-test): create domain-skills/_shared/ for cross-surface rules

Five new files — README + four rules promoted from bi-web/library
authoring files: dataset preflight, 4-step selector recipe, drag-drop
failure protocol, prompt-on-first-run. Spec:
docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md.

Source files not yet updated; no inbound links exist yet."
```

---

## Task 4: Create `bi-web/filter-panel.md`

**Goal:** Carve the entire selector / filter widget creation flow (lines 285–479 of bi-web/dashboard-authoring.md) into its own focused file. Source file is NOT touched yet — links from elsewhere still resolve.

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/filter-panel.md`

- [ ] **Step 1: Copy the selector content into a new file**

The new file's body is `bi-web/dashboard-authoring.md` lines 285–479 — copy verbatim. Then prepend a header and append cleanups as below.

Header (replaces the section heading on line 285):

```markdown
**Purpose:** BI Web canvas Insert-toolbar filter widgets — the 4-step Insert / Bind / Link-Target / Verify flow for Element/Value Filter, Attribute/Metric Selector, and Panel Selector widgets.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./object-browser.md](./object-browser.md), [../_shared/selector-recipe.md](../_shared/selector-recipe.md), [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md), [../library/filter-panel.md](../library/filter-panel.md), [../library/search-box-selector.md](../library/search-box-selector.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)
**Cross-surface rules (read FIRST):**
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API never button visibility
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop

## Insert a Selector / Filter widget on the canvas (use the canvas Insert toolbar)

> **Anti-pattern — do NOT right-click an attribute in the dataset panel and pick "Add to Filter".** [continues with the existing line 287–290 content...]
```

- [ ] **Step 2: Replace inline content that has been promoted to `_shared/`**

In the copied content, find the "Selector creation is a 4-step recipe — none of them is optional" subsection (originally bi-web lines 467–469) and replace its body with:

```markdown
### Selector creation is a 4-step recipe — none of them is optional

> See [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface recipe and the verify-via-API rule. Step 4 (Link to viz) is the most-skipped step on BI Web — verify via `fb.getTargetKeys()`, not button visibility.
```

In the copied content, find the "Drag-drop failure protocol" subsection (originally bi-web lines 463–464) and replace its body with:

```markdown
### Drag-drop failure protocol

> See [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md). Apply the same protocol on BI Web: pixel-coord mouse sequence first, then ask user.
```

- [ ] **Step 3: Add the inline §7.2 callout at the start of "Step 4 — Link the selector to a visualization"**

Insert this line right after the "### Step 4 — Link the selector to a visualization (REQUIRED — selector creation is NOT done until this step)" heading:

```markdown
> This is the **Link** step of the [4-step selector recipe](../_shared/selector-recipe.md). Step 4 is the most-skipped step — a selector that's bound but never linked silently no-ops in run mode.
```

- [ ] **Step 4: Replace the "(Library uses a different protocol — see [...](...))" line**

The original line 456 reads:

```markdown
(Library uses a different protocol — see [`../library/search-box-selector.md`](../library/search-box-selector.md) § Click "Select Target". Do not transplant the Apply-button step into BI Web.)
```

Keep this line verbatim — it's still the right cross-link.

- [ ] **Step 5: Verify the file's line count is in range**

```bash
wc -l skills/strategy-test/domain-skills/bi-web/filter-panel.md
```

Expected: 195–215 lines.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/filter-panel.md
git commit -m "feat(strategy-test): add bi-web/filter-panel.md (carve from dashboard-authoring)

Source bi-web/dashboard-authoring.md lines 285–479 — all selector /
filter widget creation content (Steps 1–4 + Repeating + 4-step recipe +
Evidence). Replaces inline 4-step recipe and drag-drop protocol with
links to _shared/.

bi-web/dashboard-authoring.md still contains the original sections —
they are removed in a later commit so links remain resolvable mid-build.
Spec: docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 5: Create `bi-web/object-browser.md`

**Goal:** Carve the ObjectBrowser-related content (widget map + search vs browse + 50-item pagination) into its own file. Source file still untouched.

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/object-browser.md`

- [ ] **Step 1: Copy the three sections into a new file**

The new file's body is `bi-web/dashboard-authoring.md` lines 220–282 — copy verbatim (covers ObjectBrowser widget map, search vs browse mode, 50-item pagination).

Prepend the header (replaces the line-220 section heading):

```markdown
**Purpose:** BI Web ObjectBrowser dialog (`mstr583` family) — widget map, search vs browse mode, 50-item pagination. Used by every BI Web flow that picks a dataset, a destination folder, or any saved object via this dialog.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./filter-panel.md](./filter-panel.md), [./report-authoring.md](./report-authoring.md), [./document-authoring.md](./document-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## ObjectBrowser widget map (mstr583)

[continues with the existing line 222–235 content — the table...]
```

- [ ] **Step 2: Verify the file's line count is in range**

```bash
wc -l skills/strategy-test/domain-skills/bi-web/object-browser.md
```

Expected: 75–90 lines.

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/object-browser.md
git commit -m "feat(strategy-test): add bi-web/object-browser.md (carve from dashboard-authoring)

Source bi-web/dashboard-authoring.md lines 220–282 — ObjectBrowser
widget map (mstr583/mstr604/mstr607/...), search vs browse mode
distinction, 50-item alphabetical pagination on Shared Reports.

Source file unchanged — slimmed in a later commit. Spec:
docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 6: Slim `bi-web/dashboard-authoring.md`

**Goal:** Delete every section that has been MOVEd out, replace with the §7.1 header block + §7.2 inline callouts, end up at ~220 lines covering only the dashboard *lifecycle*.

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md`

- [ ] **Step 1: Replace the file header block (lines 1–2)**

Current:

```markdown
**Purpose:** BI Web dashboard authoring — create a new dashboard, add an existing report as a dataset via the ObjectBrowser dialog, handle the auto-opened modal, navigate folders with pagination.
**Related:** [./README.md](./README.md), [./report-authoring.md](./report-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)
```

Replace with:

```markdown
**Purpose:** BI Web dashboard *lifecycle* — create a dashboard, add / remove datasets, add visualizations, bind data, save (incl. 26.06 HTML Save As page).
**Related:** [./README.md](./README.md), [./filter-panel.md](./filter-panel.md), [./object-browser.md](./object-browser.md), [./report-authoring.md](./report-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)
**Cross-surface rules (read FIRST):**
- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before any "Create Dashboard" click
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
```

- [ ] **Step 2: Delete lines 4–17 (Pre-flight section). Add an inline callout at the start of "Create dashboard and add dataset"**

Delete the entire `## Pre-flight: dataset selection (REQUIRED before any dashboard create)` section (current lines 4–17, from heading through to the "How to apply" paragraph end).

Right after the new header block from Step 1, before the existing `## Create dashboard and add dataset — full workflow` line, insert:

```markdown
> **Pre-flight required:** see [`../_shared/dashboard-preflight.md`](../_shared/dashboard-preflight.md) before any "Create Dashboard" / "New Dashboard" click. Wrong-dataset rebuilds are expensive.
```

- [ ] **Step 3: Delete lines 220–282 (ObjectBrowser widget map + search vs browse + 50-item pagination)**

Delete entire blocks:
- `## ObjectBrowser widget map (mstr583)` and its table
- `## Search mode vs browse mode` and all its sub-content
- `## 50-item pagination` and its content

These now live in `bi-web/object-browser.md`. Add a one-line cross-link at the end of the "Save As page on 26.06" section (right before what was line 220):

```markdown
> **ObjectBrowser dialog reference:** widget map, search vs browse, pagination → see [`./object-browser.md`](./object-browser.md).
```

- [ ] **Step 4: Delete lines 285–479 (Insert Selector / Filter widget + all sub-sections + Evidence)**

Delete the entire block from `## Insert a Selector / Filter widget on the canvas` heading through and including the trailing "Evidence" subsection (BCDA-9155 fixture creation, ...).

Replace with a one-line cross-link:

```markdown
> **Selector / Filter widget creation:** see [`./filter-panel.md`](./filter-panel.md) for the full Insert / Bind / Link / Verify recipe (BI Web specifics) and [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface 4-step rule.
```

- [ ] **Step 5: Delete lines 481–497 (Attribute prompt panel section)**

Delete the entire `## Attribute prompt panel when running a saved dashboard` section (heading through the "Why" paragraph end).

Replace with a one-line cross-link in the same position:

```markdown
> **Prompt panel re-presents on first run after Save As:** see [`../_shared/prompt-on-first-run.md`](../_shared/prompt-on-first-run.md). Includes the BI Web example.
```

- [ ] **Step 6: Verify line count and content boundaries**

```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```

Expected: 215–230 lines.

```bash
grep -nE "^## " skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```

Expected sections (in order): Create dashboard and add dataset — full workflow / Add a SECOND or subsequent dataset / Remove a bound dataset / Add visualizations to the canvas / Bind data to the active viz / Save dialog — clear the VIDND mask first / (sub: Save As page on 26.06). No `## Pre-flight`, no `## ObjectBrowser`, no `## Insert a Selector`, no `## Attribute prompt panel`.

- [ ] **Step 7: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
git commit -m "refactor(strategy-test): slim bi-web/dashboard-authoring to lifecycle only

Removed sections — already ported in earlier commits:
- Pre-flight dataset selection -> _shared/dashboard-preflight.md
- ObjectBrowser widget map + pagination -> bi-web/object-browser.md
- Insert Selector/Filter (Steps 1-4 + Evidence) -> bi-web/filter-panel.md
- Attribute prompt panel on first run -> _shared/prompt-on-first-run.md

File now ~220 lines covering only dashboard lifecycle (create, datasets,
viz, bind, save). Cross-surface rules surfaced via header block +
inline callouts at decision points. Spec:
docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 7: Update `library/dashboard-authoring.md`

**Goal:** Remove the duplicated pre-flight section, add the standardized §7.1 header block + §7.2 inline callouts, add two new sections that link to `_shared/selector-recipe.md` and `_shared/prompt-on-first-run.md`.

**Files:**
- Modify: `skills/strategy-test/domain-skills/library/dashboard-authoring.md`

- [ ] **Step 1: Replace the file header block (lines 1–2)**

Current:

```markdown
**Purpose:** End-to-end workflows for creating and configuring Dashboards (Dossiers) in Library — dataset selection, page management, visualization type changes, and Save As to a specific folder.
**Related:** [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md)
```

Replace with:

```markdown
**Purpose:** End-to-end workflows for creating and configuring Dashboards (Dossiers) in Library — dataset selection, page management, visualization type changes, and Save As to a specific folder.
**Related:** [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [./filter-panel.md](./filter-panel.md), [./search-box-selector.md](./search-box-selector.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md)
**Cross-surface rules (read FIRST):**
- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before any "Create New" → "Dashboard" click
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
```

- [ ] **Step 2: Delete lines 4–16 (Pre-flight section). Add an inline callout at the start of "Create a new dashboard"**

Delete the entire `## Pre-flight: dataset selection (REQUIRED before any dashboard create)` section.

Right before the existing `## Create a new dashboard` line, insert:

```markdown
> **Pre-flight required:** see [`../_shared/dashboard-preflight.md`](../_shared/dashboard-preflight.md) before any "Create New" → "Dashboard" click. The "Blank Dashboard" path also forces a dataset choice on first save.
```

- [ ] **Step 3: Add new section "Selector creation is a 4-step recipe" after "Add data to a visualization"**

Find the existing `## Add data to a visualization` section (current line 116). After its content but before `## Visualization-specific data slots`, insert:

```markdown
## Selector creation is a 4-step recipe

> See [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface recipe and the verify-via-API rule.

**Library mapping:**
- Step 1 (Insert) and Step 2 (Bind) → see [`./filter-panel.md`](./filter-panel.md) (canvas Insert toolbar `data-feature-id` flow + drag-and-drop binding).
- Step 3 (Link) on Library is implicit: filter widgets auto-target all on-page visualizations by default. Use the per-viz target editor only when targeting a subset.
- Step 4 (Verify) → see [`./search-box-selector.md`](./search-box-selector.md) § "Verify the widget is configured correctly" + [`./filter-panel.md`](./filter-panel.md) § "Confirm search box filter is ready".

```

- [ ] **Step 4: Add new section "Prompt panel on first run after Save As" before "Evidence"**

Before the existing `## Evidence` heading at line 199, insert:

```markdown
## Prompt panel on first run after Save As

> See [`../_shared/prompt-on-first-run.md`](../_shared/prompt-on-first-run.md) for the cross-surface rule (Save As preserves prompt configuration; the dashboard re-presents the prompt panel on first run).

<!-- TODO: re-verify Library 26.06 mechanics — selector ref naming and "Run Dashboard" button surface for Library-saved dashboards have not been captured in a session yet. Behavior is server-side, so the rule is expected to apply, but per-build evidence is missing. -->

```

- [ ] **Step 5: Verify line count and section structure**

```bash
wc -l skills/strategy-test/domain-skills/library/dashboard-authoring.md
```

Expected: 200–215 lines.

```bash
grep -nE "^## " skills/strategy-test/domain-skills/library/dashboard-authoring.md
```

Expected sections (in order): Create a new dashboard / Add a page / Change visualization type / Create a report first when you need a custom attribute set / Add data to a visualization / Selector creation is a 4-step recipe / Visualization-specific data slots / Save As to a specific folder / Prompt panel on first run after Save As / Evidence. (No `## Pre-flight`.)

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-test/domain-skills/library/dashboard-authoring.md
git commit -m "refactor(strategy-test): library/dashboard-authoring uses shared rules

- Replace duplicated Pre-flight section with link to _shared/dashboard-preflight.md
- Add 'Selector creation is a 4-step recipe' section linking _shared/selector-recipe.md
- Add 'Prompt panel on first run after Save As' section linking _shared/prompt-on-first-run.md (with TODO for Library 26.06 re-verify)
- Add 'Cross-surface rules (read FIRST)' header block, identical wording to bi-web equivalent.

Spec: docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 8: Update `library/search-box-selector.md` — REPLACE-WITH-STUB the drag-drop section

**Goal:** Replace the body of the "Drag-and-drop failure protocol" section (lines 57–65) with a one-line link to `_shared/drag-drop-failure.md`. Heading kept so external `#drag-and-drop-failure-protocol` anchors resolve.

**Files:**
- Modify: `skills/strategy-test/domain-skills/library/search-box-selector.md`

- [ ] **Step 1: Replace lines 57–65**

Find the section:

```markdown
### Drag-and-drop failure protocol

If both `playwright-cli drag` and the pixel-coordinate sequence fail (widget still shows "Drag objects here." after 1–2 attempts each), **stop and ask the user to perform the drag manually**. Do not loop or attempt DataTransfer injection — the dossier editor requires a trusted browser drag event that the automation layer cannot reliably synthesise in all builds.

Prompt the user:

> "Drag-and-drop failed to bind the attribute to the Search Box selector widget. Please drag `<attribute name>` from the Datasets panel on the left onto the 'Drag objects here.' zone in the selector widget on the canvas, then confirm when done."

After the user confirms, take a new snapshot and verify the widget shows the attribute name (not "Drag objects here.") before continuing.
```

Replace with:

```markdown
### Drag-and-drop failure protocol

> See [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md) — the canonical cross-surface protocol (drag → pixel-mouse → ask user; do not loop).
```

- [ ] **Step 2: Verify section heading still present, body shrunk**

```bash
grep -nA2 "^### Drag-and-drop failure protocol" skills/strategy-test/domain-skills/library/search-box-selector.md
```

Expected: heading line, blank line, the new `> See ...` blockquote.

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/domain-skills/library/search-box-selector.md
git commit -m "refactor(strategy-test): library/search-box-selector links to _shared/drag-drop-failure

Section heading kept so existing anchors keep resolving; body replaced
with a link to the canonical cross-surface protocol. Spec:
docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 9: Update `library/filter-panel.md` — add header link block

**Goal:** Surface the cross-surface rules at the top of `library/filter-panel.md` so an agent landing here directly (without first reading `library/dashboard-authoring.md`) sees them.

**Files:**
- Modify: `skills/strategy-test/domain-skills/library/filter-panel.md`

- [ ] **Step 1: Replace the file header (lines 1–2)**

Current:

```markdown
**Purpose:** Working with filters and the Filter Panel in the Library dossier editor — inserting in-canvas filters, enabling the Filter Panel sidebar, binding attributes, and configuring the Search Box selector style with Allow Multiple Selections / Allow Instant Search.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md)
```

Replace with:

```markdown
**Purpose:** Working with filters and the Filter Panel in the Library dossier editor — inserting in-canvas filters, enabling the Filter Panel sidebar, binding attributes, and configuring the Search Box selector style with Allow Multiple Selections / Allow Instant Search.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./search-box-selector.md](./search-box-selector.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md)
**Cross-surface rules (read FIRST):**
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
```

- [ ] **Step 2: Add inline callout at the start of "Bind an attribute to the filter widget"**

Find the existing `## Bind an attribute to the filter widget` section heading. Right after it, before the next paragraph, insert:

```markdown
> This is **Step 2 (Bind)** of the [4-step selector recipe](../_shared/selector-recipe.md). If both `playwright-cli drag` AND the pixel-coord mouse sequence fail, follow [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md) — do not loop.
```

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/domain-skills/library/filter-panel.md
git commit -m "refactor(strategy-test): library/filter-panel surfaces shared rules

Header gains 'Cross-surface rules (read FIRST)' block; bind section
gains inline callout pointing at the 4-step recipe and drag-drop
failure protocol. No content removed. Spec:
docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 10: Update topic maps and READMEs

**Goal:** Add the new files to all three index surfaces (`bi-web/README.md`, `library/README.md`, `_shared/README.md` already done in Task 3, `strategy-test/SKILL.md`) and add the new "By cross-surface rule" section + routing-table row to SKILL.md.

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/README.md`
- Modify: `skills/strategy-test/domain-skills/library/README.md`
- Modify: `skills/strategy-test/SKILL.md`

- [ ] **Step 1: Update `bi-web/README.md` topic list**

Current `## Topic files` block has 5 entries. After the entry for `dashboard-authoring.md`, insert:

```markdown
- [filter-panel.md](filter-panel.md) — canvas Insert-toolbar filter widgets; full 4-step (Insert / Bind / Link Target / Verify) flow for Element/Value Filter, Attribute/Metric Selector, Panel Selector
- [object-browser.md](object-browser.md) — `mstr583` ObjectBrowser dialog widget map, search vs browse mode, 50-item alphabetical pagination
```

Update the `dashboard-authoring.md` entry's description to:

```markdown
- [dashboard-authoring.md](dashboard-authoring.md) — dashboard *lifecycle*: create, add/remove datasets, add visualizations, bind data, save (incl. 26.06 HTML Save As page)
```

- [ ] **Step 2: Update `library/README.md` topic list**

After the existing `dashboard-authoring.md` line, insert a new "Cross-surface rules" subsection right before the existing topic list closes (or as a new H2 if appropriate). Pick the position that matches the file's existing style — either a new section or a top-of-list note:

Add (insert at the bottom of the existing `## Topic files` list, or as a new section):

```markdown
## Cross-surface rules (read FIRST for any authoring scenario)

- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before "Create New" → "Dashboard"
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
```

- [ ] **Step 3: Update `skills/strategy-test/SKILL.md` topic map — add new "By cross-surface rule" section**

Find the `### By surface` section in SKILL.md (around line 77). After all of its entries but before the next `### Benchmarks` section (around line 96), insert a brand-new section:

```markdown
### By cross-surface rule (apply to multiple surfaces — read FIRST for any authoring scenario)

- [domain-skills/_shared/README.md](domain-skills/_shared/README.md)         — index of cross-surface domain rules
- [domain-skills/_shared/dashboard-preflight.md](domain-skills/_shared/dashboard-preflight.md) — required dataset decision before any "Create Dashboard" click
- [domain-skills/_shared/selector-recipe.md](domain-skills/_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [domain-skills/_shared/drag-drop-failure.md](domain-skills/_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [domain-skills/_shared/prompt-on-first-run.md](domain-skills/_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As

```

- [ ] **Step 4: Update `skills/strategy-test/SKILL.md` topic map — add new bi-web entries**

Find the existing `[domain-skills/bi-web/dashboard-authoring.md]` entry (around line 90). Update its description to match the new lifecycle-only purpose, and add two new lines right after it:

```markdown
- [domain-skills/bi-web/dashboard-authoring.md](domain-skills/bi-web/dashboard-authoring.md) — BI Web dashboard *lifecycle*: create, add/remove datasets, add visualizations, bind data, save (incl. 26.06 HTML Save As page)
- [domain-skills/bi-web/filter-panel.md](domain-skills/bi-web/filter-panel.md) — BI Web canvas Insert-toolbar filter widgets; full 4-step Insert / Bind / Link Target / Verify flow
- [domain-skills/bi-web/object-browser.md](domain-skills/bi-web/object-browser.md) — BI Web ObjectBrowser dialog (`mstr583`): widget map, search vs browse, 50-item pagination
```

- [ ] **Step 5: Update `skills/strategy-test/SKILL.md` routing table**

Find the routing table at line 154–159 (the table starting with `| Finding type | proposed_destination prefix | Example |`). Insert a new row after the "Library domain knowledge" row:

```markdown
| Cross-surface domain rules | `domain-skills/_shared/<rule>.md` | `domain-skills/_shared/dashboard-preflight.md` |
```

- [ ] **Step 6: Verify SKILL.md sections are well-formed**

```bash
grep -nE "^### " skills/strategy-test/SKILL.md
```

Expected ordering: Default run path / By workflow / By surface / **By cross-surface rule** / Benchmarks / By UI mechanic / Entry check / Capture / Consolidate.

- [ ] **Step 7: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/README.md \
        skills/strategy-test/domain-skills/library/README.md \
        skills/strategy-test/SKILL.md
git commit -m "docs(strategy-test): topic maps + READMEs reflect new file layout

- bi-web/README.md: list filter-panel.md, object-browser.md; restate dashboard-authoring.md as lifecycle-only
- library/README.md: add 'Cross-surface rules' section pointing at _shared/
- SKILL.md: new 'By cross-surface rule' topic-map section; bi-web entries for filter-panel + object-browser; routing-table row for _shared/

Spec: docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 11: Update `workflows/report-based-authoring.md`

**Goal:** Fix the one cross-link that points at a moved anchor (`bi-web/dashboard-authoring.md § 50-item pagination` → now lives in `bi-web/object-browser.md`).

**Files:**
- Modify: `skills/strategy-test/workflows/report-based-authoring.md`

- [ ] **Step 1: Find the line to fix**

```bash
grep -n "50-item pagination" skills/strategy-test/workflows/report-based-authoring.md
```

Expected: hits at line 68 and line 120 (one fragment cross-link, one inline reference inside a paragraph).

- [ ] **Step 2: Update line 68 (and line 120) — replace `bi-web/dashboard-authoring.md` with `bi-web/object-browser.md`**

Line 68 currently reads:

```markdown
- See [../domain-skills/bi-web/dashboard-authoring.md](../domain-skills/bi-web/dashboard-authoring.md) for pagination and widget map.
```

Change to:

```markdown
- See [../domain-skills/bi-web/object-browser.md](../domain-skills/bi-web/object-browser.md) for pagination and widget map.
```

Line 120 currently reads:

```markdown
**Re-use:** If a suitable prompt already exists in `Shared Reports > _strategy-test > prompt`, note its name and ID. Navigate there via the ObjectBrowser (browse mode, page through if needed — see [../domain-skills/bi-web/dashboard-authoring.md](../domain-skills/bi-web/dashboard-authoring.md) § 50-item pagination).
```

Change to:

```markdown
**Re-use:** If a suitable prompt already exists in `Shared Reports > _strategy-test > prompt`, note its name and ID. Navigate there via the ObjectBrowser (browse mode, page through if needed — see [../domain-skills/bi-web/object-browser.md](../domain-skills/bi-web/object-browser.md) § 50-item pagination).
```

- [ ] **Step 3: Verify the fix**

```bash
grep -n "dashboard-authoring.md" skills/strategy-test/workflows/report-based-authoring.md
```

Expected: line 8 only (the original reference at the top of the file pointing at the slimmed file — that link is still correct because the file still exists).

- [ ] **Step 4: Commit**

```bash
git add skills/strategy-test/workflows/report-based-authoring.md
git commit -m "fix(strategy-test): point ObjectBrowser refs at bi-web/object-browser.md

Previously linked to bi-web/dashboard-authoring.md § 50-item pagination;
that section now lives in bi-web/object-browser.md after the split.
Spec: docs/superpowers/specs/2026-05-10-dashboard-authoring-split-design.md."
```

---

## Task 12: Final verification

**Goal:** Confirm every link resolves, no stale anchors remain, all tests pass.

**Files:**
- Read-only verification (no commits unless an issue is found that requires a fix).

- [ ] **Step 1: Markdown link audit (relative paths)**

Run a quick relative-path resolver in bash:

```bash
cd skills/strategy-test
fail=0
while IFS= read -r src; do
  # Extract markdown links of the form [text](path) where path is relative (no http/anchor-only)
  while IFS= read -r link; do
    # Resolve relative to source file's directory
    target=$(cd "$(dirname "$src")" && cd "$(dirname "$link")" 2>/dev/null && pwd)/$(basename "$link")
    if [ ! -f "$target" ] && [ ! -d "$target" ]; then
      echo "BROKEN: $src -> $link (resolved: $target)"
      fail=1
    fi
  done < <(grep -oE "\]\([^)]+\)" "$src" | sed 's/^](//;s/)$//' | grep -vE "^(http|#)" | sed 's/#.*//' | grep -v "^$")
done < <(find domain-skills _shared workflows interaction-skills SKILL.md -name '*.md' 2>/dev/null)
[ $fail -eq 0 ] && echo "OK: all relative links resolve"
cd - >/dev/null
```

Expected: `OK: all relative links resolve`. If any BROKEN line appears, fix the offending file's link, commit, and re-run.

- [ ] **Step 2: Grep audit for stale anchors**

```bash
grep -rn "dashboard-authoring.md#" skills docs 2>/dev/null | grep -v docs/superpowers/specs/
```

Expected: zero hits.

```bash
grep -rn "dashboard-authoring.md.*§ 50-item" skills 2>/dev/null
grep -rn "dashboard-authoring.md.*§ ObjectBrowser" skills 2>/dev/null
```

Expected: zero hits.

- [ ] **Step 3: Run topicMap unit tests**

```bash
npm test -- lib/strategy-test/tests/topicMap.test.mjs
```

Expected: all green.

- [ ] **Step 4: Run the full strategy-test test suite**

```bash
npm test -- lib/strategy-test/tests/
```

Expected: all green. (The other tests don't read the doc files, but a smoke run confirms no incidental breakage.)

- [ ] **Step 5: Verify file size targets met**

```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md \
       skills/strategy-test/domain-skills/bi-web/filter-panel.md \
       skills/strategy-test/domain-skills/bi-web/object-browser.md \
       skills/strategy-test/domain-skills/library/dashboard-authoring.md \
       skills/strategy-test/domain-skills/_shared/*.md
```

Expected ranges:
- `bi-web/dashboard-authoring.md`: 215–230 (down from 498)
- `bi-web/filter-panel.md`: 195–215
- `bi-web/object-browser.md`: 75–90
- `library/dashboard-authoring.md`: 200–215
- `_shared/dashboard-preflight.md`: 20–35
- `_shared/selector-recipe.md`: 35–55
- `_shared/drag-drop-failure.md`: 20–30
- `_shared/prompt-on-first-run.md`: 25–40

- [ ] **Step 6: Manual read-through of each new file**

For each of:
- `_shared/README.md`
- `_shared/dashboard-preflight.md`
- `_shared/selector-recipe.md`
- `_shared/drag-drop-failure.md`
- `_shared/prompt-on-first-run.md`
- `bi-web/filter-panel.md`
- `bi-web/object-browser.md`

Read top-to-bottom and confirm:
- Header block present and correct.
- File reads coherently as a standalone document.
- "Used by" footer (for `_shared/*` non-README files) lists every consumer.

For each of:
- `bi-web/dashboard-authoring.md`
- `library/dashboard-authoring.md`
- `library/filter-panel.md`
- `library/search-box-selector.md`

Confirm the "Cross-surface rules (read FIRST)" header block (where applicable) is identical-wording across surfaces, and that inline blockquote callouts appear at the right decision points.

- [ ] **Step 7: No commit needed if all checks pass**

If any verification step turned up a fix, commit it now with a short message. Otherwise verification complete.

---

## Done

The full migration is complete when:
- All 12 tasks committed.
- `npm test -- lib/strategy-test/tests/` green.
- Verification grep audits in Task 12 return zero hits.
- All file-size targets met.
- An agent landing on `library/dashboard-authoring.md` OR `bi-web/dashboard-authoring.md` sees the same four cross-surface rules in the header block.

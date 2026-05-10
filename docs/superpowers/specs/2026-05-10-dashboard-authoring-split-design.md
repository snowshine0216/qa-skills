# Dashboard-Authoring Skill Split + Cross-Surface Rule Sharing — Design

**Status:** Approved (brainstorm complete; pending implementation plan).
**Date:** 2026-05-10
**Owner:** strategy-test skill maintainers.

## 1. Context

`skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` is **498 lines** and growing. It packs ~15 sections into one file: pre-flight rules, dataset lifecycle (create / add / remove), visualization insertion, data binding, two save-dialog variants, ObjectBrowser internals, and the entire selector-creation 4-step flow (~190 lines on its own).

The sibling file `skills/strategy-test/domain-skills/library/dashboard-authoring.md` is **201 lines** and is missing several rules that the BI Web file documents — most notably the explicit selector 4-step recipe and the prompt-on-first-run behavior — even though those rules apply on Library too.

The strategy-test wiki has a precedent for finer-grained per-feature files on the Library side (`library/filter-panel.md`, `library/search-box-selector.md`); BI Web has no equivalent. There is no existing home for cross-surface domain rules: the directory layout offers `domain-skills/{bi-web,library,webstation}/`, plus `interaction-skills/` (UI mechanics) and `workflows/` (multi-step procedures). A rule like "always decide the dataset before clicking Create" is a domain rule that fits none of those slots cleanly and is currently duplicated almost verbatim across the two surface files.

## 2. Goals

1. **Reduce file size.** No file in `domain-skills/{bi-web,library}/dashboard-*` ends up over ~250 lines.
2. **Single source of truth for cross-surface rules.** Pre-flight dataset selection, the 4-step selector recipe, drag-drop failure protocol, and prompt-on-first-run all live in exactly one file.
3. **Discoverability from either surface.** An agent landing on `library/dashboard-authoring.md` (or the BI Web equivalent) sees the shared rules surfaced as a checklist before any surface-specific snippet.
4. **No semantic edits during the move.** Wording is preserved verbatim except where shared examples need surface-tagging.
5. **Link-safe migration.** At every commit boundary in the build sequence, every link in the touched tree resolves.

## 3. Out of Scope

- Re-verifying any rule on current builds.
- Splitting Library files further. Library is at appropriate granularity already.
- Touching `domain-skills/webstation/`. No dashboard file there.
- Adding new domain rules. New captures continue through the inbox flow.

## 4. Design Overview

Three changes, applied together:

1. **Carve `bi-web/dashboard-authoring.md`** into three files: a slimmed `dashboard-authoring.md` (lifecycle only), a new `bi-web/filter-panel.md` (selector creation), and a new `bi-web/object-browser.md` (widget map + pagination + search-vs-browse).
2. **Promote four cross-surface rules** to a new `domain-skills/_shared/` directory, each as its own small file.
3. **Update `library/dashboard-authoring.md`** to link to the shared files and add the two rules it was missing (selector 4-step recipe, prompt-on-first-run), replacing duplicated content with links.

## 5. Final File Layout

```
skills/strategy-test/domain-skills/
├── _shared/                         ← NEW directory
│   ├── README.md                    ← index of shared rules
│   ├── dashboard-preflight.md       ← rule 1
│   ├── selector-recipe.md           ← rule 2
│   ├── drag-drop-failure.md         ← rule 3
│   └── prompt-on-first-run.md       ← rule 4
├── bi-web/
│   ├── README.md                    ← updated topic list
│   ├── dashboard-authoring.md       ← slimmed, ~220 lines
│   ├── filter-panel.md              ← NEW, ~190 lines
│   ├── object-browser.md            ← NEW, ~80 lines
│   ├── personal-views.md            ← unchanged
│   ├── document-authoring.md        ← unchanged
│   ├── prompt-authoring.md          ← unchanged
│   └── report-authoring.md          ← unchanged
└── library/
    ├── README.md                    ← link to _shared/
    ├── dashboard-authoring.md       ← gains links + 2 new sections
    ├── filter-panel.md              ← gains link to _shared/selector-recipe.md
    ├── search-box-selector.md       ← drag-drop section → link to _shared
    └── (api-patterns.md, element-selector-error.md, preferences.md,
         report-authoring.md, document-authoring.md, report-editor.md,
         system-status-banner.md, filter-panel.md — unchanged)
```

### Estimated line totals

| File | Before | After |
|---|---:|---:|
| `bi-web/dashboard-authoring.md` | 498 | ~220 |
| `bi-web/filter-panel.md` | — | ~190 |
| `bi-web/object-browser.md` | — | ~80 |
| `_shared/README.md` | — | ~25 |
| `_shared/dashboard-preflight.md` | — | ~25 |
| `_shared/selector-recipe.md` | — | ~40 |
| `_shared/drag-drop-failure.md` | — | ~25 |
| `_shared/prompt-on-first-run.md` | — | ~25 |
| `library/dashboard-authoring.md` | 201 | ~210 |

## 6. Content Mapping

**Action key:**
- **MOVE** = source content fully deleted from the source file; pasted into the destination file. The §7.1 header block + the §7.2 inline callout in the *adjacent* surviving section cover visibility; no stub heading is left behind.
- **REPLACE-WITH-STUB** = source heading kept; section body replaced by a one-line `See [...](...)` link. Used when removing the heading entirely would create an awkward narrative gap or break stable section anchors that other files link to.
- **KEEP** = unchanged.
- **DELETE** = removed entirely (no destination).

### From `bi-web/dashboard-authoring.md`

| Section (current line range) | Action | Destination |
|---|---|---|
| Pre-flight: dataset selection (4–17) | MOVE | `_shared/dashboard-preflight.md` |
| Create dashboard and add dataset (18–74) | KEEP | `bi-web/dashboard-authoring.md` |
| Add SECOND dataset (76–99) | KEEP | `bi-web/dashboard-authoring.md` |
| Remove a bound dataset (101–120) | KEEP | `bi-web/dashboard-authoring.md` |
| Add visualizations to canvas (122–160) | KEEP | `bi-web/dashboard-authoring.md` |
| Bind data via dblclick (162–179) | KEEP | `bi-web/dashboard-authoring.md` |
| Save dialog — clear VIDND mask (181–194) | KEEP | `bi-web/dashboard-authoring.md` |
| Save As 26.06 HTML form (195–218) | KEEP | `bi-web/dashboard-authoring.md` |
| ObjectBrowser widget map (220–235) | MOVE | `bi-web/object-browser.md` |
| Search vs browse mode (237–258) | MOVE | `bi-web/object-browser.md` |
| 50-item pagination (260–282) | MOVE | `bi-web/object-browser.md` |
| Insert Selector / Filter widget — full Step 1–4 (285–470) | MOVE | `bi-web/filter-panel.md` |
| 4-step recipe summary paragraph (467–469) | MOVE | `_shared/selector-recipe.md` (filter-panel.md back-links) |
| Drag-drop failure protocol (463–464) | DELETE | replaced by link → `_shared/drag-drop-failure.md` |
| Selector evidence (470–479) | MOVE with section | `bi-web/filter-panel.md` |
| Attribute prompt panel on first run (481–497) | MOVE | `_shared/prompt-on-first-run.md`; one-line link in bi-web file |

### From `library/dashboard-authoring.md`

| Current section | Action |
|---|---|
| Pre-flight: dataset selection (4–16) | MOVE → `_shared/dashboard-preflight.md` (§7.1 header + §7.2 inline callout in "Create a new dashboard" cover the visibility) |
| Everything else (18–197) | unchanged |
| **NEW section** "Selector creation is a 4-step recipe" | one-line link → `_shared/selector-recipe.md` + a 1-paragraph "Library mapping" pointing at `filter-panel.md` and `search-box-selector.md` |
| **NEW section** "Prompt panel on first run after Save As" | one-line link → `_shared/prompt-on-first-run.md` with `<!-- TODO: re-verify on Library 26.06 -->` |
| Evidence (199–201) | unchanged |

### From `library/search-box-selector.md`

- "Drag-and-drop failure protocol" section: REPLACE-WITH-STUB → `_shared/drag-drop-failure.md`. (The section heading stays so the file's narrative flow remains intact and any external `#drag-and-drop-failure-protocol` anchors keep resolving.)
- No other content changes.

### `library/filter-panel.md`

- Add a one-line link to `_shared/selector-recipe.md` near the top, in the standardized header block defined in §7. No content removed.

### Source provenance for `_shared/*`

| New file | Sourced from |
|---|---|
| `_shared/README.md` | written fresh — purpose + index + "use these from any surface authoring file" |
| `_shared/dashboard-preflight.md` | bi-web pre-flight wording (more thorough than library); merge the one-sentence "Blank Dashboard also forces dataset on first save" note from library |
| `_shared/selector-recipe.md` | bi-web "Selector creation is a 4-step recipe" + the "verify via API never button visibility" paragraph; one generic example block flagged with surface-tagged comments and links to per-surface files for full mechanics |
| `_shared/drag-drop-failure.md` | library/search-box-selector.md drag-drop protocol (canonical version) |
| `_shared/prompt-on-first-run.md` | bi-web "Attribute prompt panel" section, generalized; ends with `<!-- TODO: re-verify on Library 26.06 -->` |

### Files outside `domain-skills/` to update

- `skills/strategy-test/SKILL.md` — topic map (add `_shared/` row + 3 new bi-web files), routing table (add a "Cross-surface domain rules" row pointing at `domain-skills/_shared/<rule>.md`).
- `skills/strategy-test/domain-skills/bi-web/README.md` — add `filter-panel.md`, `object-browser.md` to topic list; update `dashboard-authoring.md` summary.
- `skills/strategy-test/domain-skills/library/README.md` — add a "Cross-surface rules" cross-link section pointing at `_shared/`.
- `skills/strategy-test/workflows/report-based-authoring.md` — change `bi-web/dashboard-authoring.md § 50-item pagination` link to `bi-web/object-browser.md § 50-item pagination`.
- `lib/strategy-test/topicMap.mjs` — see §10.

## 7. Cross-Link Strategy

Three mechanisms ensure the shared rules surface no matter how an agent enters the wiki.

### 7.1 Standardized header block

Every surface dashboard-authoring file (BI Web + Library) gets the same opening block:

```markdown
**Purpose:** ...
**Related:** ...
**Cross-surface rules (read FIRST):**
- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before any "Create Dashboard" click
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
```

Identical wording on both surfaces. A single read of either file surfaces every shared rule.

### 7.2 Inline blockquote callouts at decision points

The shared rule is also linked at the exact section where it bites:

- "Create dashboard" / "Create a new dashboard" — opens with `> See [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) FIRST.`
- BI Web `filter-panel.md` § "Step 4 Link to viz" — opens with `> This is the Link step of the [4-step selector recipe](../_shared/selector-recipe.md). Step 4 is the most-skipped step.`
- Library `filter-panel.md` and `search-box-selector.md` get the same callout at the equivalent spot.

### 7.3 Reverse links — "Used by" footers

Every `_shared/*.md` ends with:

```markdown
## Used by
- [bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [bi-web/filter-panel.md](../bi-web/filter-panel.md)
- [library/dashboard-authoring.md](../library/dashboard-authoring.md)
- [library/filter-panel.md](../library/filter-panel.md)
- [library/search-box-selector.md](../library/search-box-selector.md)
```

This is a maintenance contract, not navigation aid: when a shared rule is updated, the footer tells the editor which surface examples to revisit.

### 7.4 What's deliberately NOT done

- **No conditional includes / templating.** Plain markdown links only.
- **No code-block duplication in `_shared/`.** Per-surface examples stay in per-surface files; `_shared/selector-recipe.md` shows ONE generic example with surface-flagged comments. This avoids creating a third place where mstrmojo snippets need to stay in sync.

## 8. Build Sequence (link-safe)

Execute in this order. Every step leaves the tree in a state where every link resolves.

1. Create `_shared/` directory + 5 new files (README + 4 rule files). No inbound links yet.
2. **Copy** (do not move) the relevant sections from `bi-web/dashboard-authoring.md` into the two new files (`bi-web/filter-panel.md`, `bi-web/object-browser.md`). Source file still intact; targets exist.
3. Slim `bi-web/dashboard-authoring.md` — delete the MOVEd sections entirely (no stubs), prepend the §7.1 header block, and add §7.2 inline callouts at the surviving decision points (start of "Create dashboard and add dataset", start of "Save dialog — clear VIDND mask first", etc.). Outbound links resolve because targets now exist.
4. Update `library/dashboard-authoring.md` — delete the MOVEd pre-flight section entirely, add the two new sections from §6, prepend the standardized §7.1 header block, and add §7.2 inline callouts at the equivalent decision points.
5. Update `library/search-box-selector.md` — replace drag-drop protocol section with link to `_shared/drag-drop-failure.md`.
6. Add header link block to `library/filter-panel.md`.
7. Update topic maps: `bi-web/README.md`, `library/README.md`, `_shared/README.md`, `strategy-test/SKILL.md` (topic map + routing table).
8. Update `workflows/report-based-authoring.md` — fix `§ 50-item pagination` link to point at `bi-web/object-browser.md`.
9. Verification:
   - Grep for any remaining `bi-web/dashboard-authoring.md#` anchors across `skills/strategy-test/` and `docs/`.
   - Run a markdown-link check across the touched tree (relative-path resolver, no HTTP fetch).
   - Run `npm test -- lib/strategy-test/tests/topicMap.test.mjs` to confirm topicMap classifier handles the new prefix (see §10).

## 9. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Agents land on a surface file via deep link / search and skip the "Cross-surface rules" header. | Inline blockquote callouts at decision points (§7.2). The 4-step recipe inline callout in particular guards the most-skipped step. |
| Shared rule drifts back into surface files over time. | "Used by" footers in `_shared/*` (§7.3). Routing-table row in `SKILL.md` directs new captures to `_shared/` instead of `bi-web/`/`library/`. |
| Library rule 4 ("prompt on first run") is sourced from BI Web evidence only. | File ships with `<!-- TODO: re-verify on Library 26.06 -->` comment + a header note. Marked explicitly so it doesn't read as Library-confirmed. |
| External callers reference `bi-web/dashboard-authoring.md § 50-item pagination` (a section that's moving). | Step 9 grep + fix. Currently 1 known caller (`workflows/report-based-authoring.md`); grep before step 1 to catch any others. |
| `_shared/` directory naming conflicts with future tooling that filters underscore-prefixed dirs. | Step 1 (below in §10) checks for any directory-walking script that excludes `_*`. If found, switch to `cross-surface/`. |

## 10. Code-Level Impact: `lib/strategy-test/topicMap.mjs`

`lib/strategy-test/topicMap.mjs` exports `classifyTopicMapSection(fragment)` which routes SKILL.md topic-map entries by path prefix:

```javascript
if (fragment.startsWith('workflows/')) return 'By workflow'
if (/^domain-skills\/[^/]+\/README\.md$/.test(fragment)) return 'By surface'
if (fragment.startsWith('domain-skills/')) return 'By UI mechanic'
if (fragment.startsWith('interaction-skills/')) return 'By UI mechanic'
```

Under the current rules, `domain-skills/_shared/dashboard-preflight.md` would be classified as "By UI mechanic" — semantically wrong.

**Required change (in scope of this design):**
- Add a new section name `'By cross-surface rule'` mapped to header `### By cross-surface rule`.
- Insert a classifier rule **before** the generic `domain-skills/` catch:

  ```javascript
  if (fragment.startsWith('domain-skills/_shared/')) return 'By cross-surface rule'
  ```
- Update `SECTION_HEADERS` and add the new header to `SKILL.md` between "By surface" and "Benchmarks".
- Add a unit test in `lib/strategy-test/tests/topicMap.test.mjs` covering the new classification + upsert into the new section.

This is a small, contained change (one new map entry, one new classifier rule, one new section header in the file, one new test case). No callers of `classifyTopicMapSection` need to change.

## 11. Verification Strategy

This design has no runtime behavior — it's a content reorganization plus a small classifier extension. Verification is:

1. **Unit test for `topicMap.mjs`** — confirms `_shared/` paths classify into the new section and upsert correctly. Run via `npm test`.
2. **Markdown link integrity** — relative-path resolver across `skills/strategy-test/` and `docs/`. No broken links anywhere in the touched tree.
3. **Grep audit** — no remaining references to moved anchors (`bi-web/dashboard-authoring.md#50-item-pagination`, etc.).
4. **Manual read-through** — each `_shared/*.md` reads coherently as a standalone rule. Each surface file's "Cross-surface rules" header lists all four shared files with consistent wording.

No browser tests, no QA runs. The wiki is consumed by agents via lazy reads of markdown; correctness is tested by reading.

## 12. Open Questions / Decisions Made

- **`_shared/` vs `cross-surface/` naming.** Defaulting to `_shared/`. Re-evaluate during build step 9 if any directory-walking script excludes underscore-prefixed dirs.
- **Should `_shared/README.md` be linked from `domain-skills/README.md`?** There is no `domain-skills/README.md` today; the per-surface READMEs and SKILL.md topic map suffice. Not creating a new top-level README as part of this change.

## Appendix A: Glossary

- **Surface** — one of the three top-level UI surfaces strategy-test exercises: BI Web (`/MicroStrategy`), Library (`/MicroStrategyLibrary/app`), Webstation (`/MicroStrategyLibrary/apps/admin-modeling`).
- **Cross-surface rule** — a domain rule (not a UI mechanic) that holds across multiple surfaces. Example: "decide the dataset before clicking Create Dashboard."
- **mstrmojo** — the legacy widget framework underlying BI Web. Specific gotchas (captureDomEvent bypass, VIDND mask) are surface-specific and stay in `bi-web/`.

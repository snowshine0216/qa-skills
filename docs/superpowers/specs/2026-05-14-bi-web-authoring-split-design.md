# BI Web authoring docs: split `report-authoring.md` and `dashboard-authoring.md`

**Status:** design approved 2026-05-14
**Scope:** `skills/strategy-test/domain-skills/bi-web/`
**Goal:** Both kernel files are over 200 lines (report 276, dashboard 248). Peel cohesive sub-topics into sibling files so each kernel stays under 200 lines and each sub-topic is independently referenceable. Follow the existing `dashboard-save.md` precedent.

## Outcome

After this change:

| File | Before | After | Role |
|---|---|---|---|
| `bi-web/report-authoring.md` | 276 | ~190 | Kernel: add-to-grid story + filter drag + folder IDs + title quirk |
| `bi-web/dashboard-authoring.md` | 248 | ~170 | Kernel: dataset lifecycle + canvas-level findings |
| `bi-web/report-save.md` | — | ~35 | New: force-save-as flip + Save As dialog mechanic |
| `bi-web/report-fixture-limits.md` | — | ~40 | New: what BI Web Design Mode cannot author + zero-attribute hierarchy detect |
| `bi-web/tutorial-i18n-fixtures.md` | — | ~25 | New: OOB non-ASCII Tutorial fixtures |
| `bi-web/dashboard-viz.md` | — | ~80 | New: Viz Gallery flow + dataset binding rules |
| `bi-web/derived-attribute-editor.md` | — | ~25 | New: 26.06 inline Formula Editor recipe |

Total: 5 new files; 2 kernels trimmed; both kernels under 200 lines.

## Architectural principles

- **Sibling files only.** No new subfolders. Matches the existing `dashboard-save.md` precedent and the rest of the flat folder.
- **Peel-and-link, not rewrite.** Section content moves verbatim; anchor text and code blocks are preserved so any external snippets that quote the kernels still match.
- **Single source of truth.** Each peeled file owns its topic. The kernel keeps a one-line pointer (mirroring how `dashboard-authoring.md` already points to `dashboard-save.md`).
- **Cross-surface promotions deferred.** Even `tutorial-i18n-fixtures.md` (conceptually cross-surface) lands in `bi-web/`. Promotion to `_shared/` is a separate decision for when a Library/Workstation counterpart finding actually appears.

## File-by-file plan

### 1. `bi-web/report-save.md` (NEW)

Source: `report-authoring.md` lines 148–178 (the entire "Save report (Save As) — force-save-as flip" section).

Contents:
- Why BI Web 2021 Design Mode has no File menu and why `tbSaveAs` is hidden
- `force-save-as` feature flip on the report bone + `fireCommands()` on `$obj('id_mstr66')`
- Save As dialog filling (`#saveAsReportName`, folder click, `role=button[name="OK"]`)
- The "two OK buttons collide on text matching" gotcha (`id=26003` is the real submit; `#ok` is a generic mstrMsgBox handler)
- Pointer to `./object-browser.md` § 50-item pagination

Header `**Related:**`: `./report-authoring.md`, `./object-browser.md`, `./dashboard-save.md` (parallel mechanic), `../../interaction-skills/mstrmojo-events.md`.

### 2. `bi-web/report-fixture-limits.md` (NEW)

Source: `report-authoring.md` lines 215–249 ("Fixture limitations — what BI Web Design Mode cannot author" + "Detect zero-attribute user hierarchy").

Contents:
- Three-row table: User Hierarchy authoring / locked-element-list attribute / per-user Access Control — all routed to Workstation or REST
- Zero-attribute hierarchy verification recipe (switch to All Objects → Schema Objects → Hierarchies → Data Explorer; real-mouse dblclick; read `deb_DataExplorerStyleObjectBrowser` innerText)
- "Stale Properties context menu" gotcha (folder right-click cmm populates only on first right-click)

Header `**Related:**`: `./report-authoring.md`, `./dashboard-authoring.md`, `../workstation/README.md` (cross-link to where the pre-creation actually happens), `../../interaction-skills/mstrmojo-events.md`.

### 3. `bi-web/tutorial-i18n-fixtures.md` (NEW)

Source: `report-authoring.md` lines 251–272 ("OOB non-ASCII attribute fixtures in Tutorial").

Contents:
- The German-named attributes / folders table (`SGB-Trägerschaft`, `Unterbeschäftigung_AST`, `00_Zeit`, etc.)
- SQL-error caveat for `SGB-Trägerschaft` (warehouse table missing — metadata renders, rows don't)
- Detection recipe: scan FolderObjectBrowser for non-ASCII names

Header `**Related:**`: `./report-authoring.md`, `./object-browser.md`, `../library/report-authoring.md` (Tutorial fixtures apply across surfaces — soft cross-link).

### 4. `bi-web/dashboard-viz.md` (NEW)

Source: `dashboard-authoring.md` lines 167–240 ("Add visualizations to the canvas" + "Bind data to the active viz").

Contents:
- Canvas Insert toolbar (`mstr37`) vs. top-bar File/Insert/... bar distinction
- `openVizGallery(toolbar.items[9])` call-on-widget recipe (workaround for the `this` bug)
- Real-mouse coords for category + variant tiles (captureDomEvent no-ops here)
- Known `data-vizname` classes per category (Bar / KPI variants enumerated)
- `selected` class verification on VIBox
- Double-click attributes / metrics on the active viz; non-breaking-space gotcha; VIUnitList re-find rule
- Cross-link to `../_shared/visualization-catalog.md`

Header `**Related:**`: `./dashboard-authoring.md`, `./dashboard-save.md`, `./filter-panel.md`, `../_shared/visualization-catalog.md`, `../_shared/drag-drop-failure.md`, `../../interaction-skills/mstrmojo-events.md`.

### 5. `bi-web/derived-attribute-editor.md` (NEW)

Source: `dashboard-authoring.md` lines 31–47 ("BI Web 26.06 dashboard authoring: baking a derived attribute INTO the dashboard").

Contents:
- Difference between PV-scope derived attribute (Create Personal View…) and dashboard-baked (File → Save)
- The inline Formula Editor (`mstrDAE`) layout (Attribute Name input, formula contenteditable, Validate / Save / Cancel — no Objects tree)
- The TYPE-into-formula mechanic (dblclick does NOT inject token)
- The `@` mechanic for triggering ID / DESC form-picker → `Region@ID` valid token
- File → Save lands on the 26.06 HTML Save As page (cross-link to `dashboard-save.md`)

Header `**Related:**`: `./dashboard-authoring.md`, `./personal-views.md` (PV_AddDerivedElement counterpart), `./dashboard-save.md`, `../_shared/visualization-catalog.md`, `../../interaction-skills/mstrmojo-events.md`.

### 6. `bi-web/report-authoring.md` (TRIMMED)

All pointer stubs follow the existing `dashboard-authoring.md` § Save flow pattern: keep a `## Heading` (so the kernel's TOC still flows), one lead-in sentence of context, then a `> **See …**` link.

Remove:
- Lines 148–178 → replaced with:
  ```markdown
  ## Save report (Save As)

  BI Web 2021 Design Mode has no File menu; the Save As affordance is hidden behind a `force-save-as` feature flip on the report bone.

  > **See [`./report-save.md`](./report-save.md)** — force-save-as flip, Save As dialog filling, and the two-OK-button gotcha (`id=26003` vs `#ok`).
  ```
- Lines 215–249 → replaced with:
  ```markdown
  ## Fixture limitations

  Several scenarios commonly assumed to be authorable from BI Web Design Mode actually require Workstation or REST pre-creation.

  > **See [`./report-fixture-limits.md`](./report-fixture-limits.md)** — authoring-limits table + zero-attribute hierarchy verification recipe.
  ```
- Lines 251–272 → replaced with:
  ```markdown
  ## OOB non-ASCII fixtures in Tutorial

  Tutorial ships German-named attributes and folders usable for i18n / non-ASCII tests without authoring new fixtures.

  > **See [`./tutorial-i18n-fixtures.md`](./tutorial-i18n-fixtures.md)** — fixture catalog, SQL caveat, detection recipe.
  ```

Keep inline (decisions baked in):
- Multi-hierarchy (L91–111) and duplicate-attribute (L113–136) stay inline — both share the `deb_DataExplorerStyleObjectBrowser` bone mechanic with the single-attribute recipe at L66–89. Splitting fragments the "add to grid" story.
- Prompt-grid limitation (L138–146), REPORT FILTER drag (L188–205), title quirk (L207–213), folder IDs (L180–186) stay — each is small and tightly bound to the kernel narrative.

Update `**Related:**` (line 2) to add `./report-save.md`, `./report-fixture-limits.md`, `./tutorial-i18n-fixtures.md`.

### 7. `bi-web/dashboard-authoring.md` (TRIMMED)

Same pointer-stub pattern as section 6 (heading + one-line context + `> **See …**` link).

Remove:
- Lines 31–47 → replaced with:
  ```markdown
  ## Bake a derived attribute into the dashboard (26.06)

  Dashboard-baked derived attributes use the same `Create Attribute…` entry point as Personal-View-scoped ones, but finalize via File → Save instead of File → Create Personal View. The 26.06 inline Formula Editor has no Objects tree — formula tokens are populated by typing.

  > **See [`./derived-attribute-editor.md`](./derived-attribute-editor.md)** — Formula Editor mechanics, the type-into-formula recipe, and the `@` form-picker for `Region@ID` disambiguation.
  ```
- Lines 167–240 → replaced with:
  ```markdown
  ## Add visualizations and bind data

  The canvas Insert toolbar (not the top-bar File / Insert menu) holds `insertVI`. Visualization gallery selection and active-viz binding both require real-mouse coords — captureDomEvent no-ops in several places.

  > **See [`./dashboard-viz.md`](./dashboard-viz.md)** — Viz Gallery flow, real-mouse mechanics, active-viz binding, and the VIUnitList re-find rule.
  ```

Keep inline:
- Toolbar a11y observation (L12–29) — small (~18 lines) and lonely; no natural sibling.
- Selector rename via EditableLabel (L49–61) — small (~13 lines), tied to canvas widget interactions in this kernel.
- Create + add first dataset (L63–119), add 2nd dataset (L121–144), remove dataset (L146–165) — the dataset-lifecycle core of the file.
- Save flow pointer at L242–249 — already split to `dashboard-save.md`, no change.

Update `**Related:**` (line 2) to add `./dashboard-viz.md`, `./derived-attribute-editor.md`.

## Inbound-link audit

Files that reference the kernels by section anchor (`§ ...`) or topic name:

| File | Line(s) | Action |
|---|---|---|
| `skills/strategy-test/SKILL.md` | 82, 99 | Trim topic descriptions; add the 5 new files to the topic map under bi-web |
| `bi-web/README.md` | 45–52 | Append 5 new one-line entries to the topic list |
| `bi-web/personal-views.md` | (PV_AddDerivedElement mention) | Add cross-link to `./derived-attribute-editor.md` |
| `workflows/report-based-authoring.md` | 38, 134 | Both anchors (`§ Add objects from object browser to grid`, `§ Add metric to REPORT FILTER via drag`) stay in the kernel — **verify only, no change** |
| `library/dashboard-authoring.md` | 111 | References Library report-authoring, not BI Web — **no change** |
| `interaction-skills/mstrmojo-events.md` | 2 | `Related:` line references BI Web kernels — leave unchanged (kernels still exist) |

Pre-flight verification: grep for these substrings to confirm no other dangling anchors:
- `force-save-as`
- `fixture limitations` / `Fixture limitations`
- `derived attribute` / `Derived attribute`
- `Viz Gallery`
- `VIUnitList`
- `SGB-Tr` (i18n fixture)

## New-file template

Each peeled file uses the folder's standard shape:

```markdown
**Purpose:** <one line — what this file is about>
**Related:** [./report-authoring.md](./report-authoring.md), <siblings>, <cross-surface links>

## <first section heading from the peeled content>

<verbatim content from the kernel>

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
```

No README in a subfolder; no new directories. Flat layout matches `dashboard-save.md`.

## Execution order

Each step is independently verifiable and commit-friendly:

1. **Create the 5 new files** with peeled content + Purpose/Related/footer wrapping. No kernel edits.
2. **Trim the two kernels** — replace peeled sections with one-line pointers; update each kernel's `**Related:**` line.
3. **Update inbound links** — `SKILL.md` topic map, `bi-web/README.md` topic list, `personal-views.md` cross-link.
4. **Verification pass** — `wc -l` on kernels (both <200); grep audit for stale anchors; read each new file top-to-bottom for self-containment.

## Verification commands

```bash
# Both kernels under 200 lines:
wc -l skills/strategy-test/domain-skills/bi-web/report-authoring.md \
      skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md

# No dangling anchors to peeled-out section headings:
grep -rn "force-save-as\|Fixture limitations\|derived attribute\|Viz Gallery\|VIUnitList\|SGB-Tr" \
  skills/strategy-test/ --include="*.md"

# All new files exist with the expected Purpose/Related header:
for f in report-save report-fixture-limits tutorial-i18n-fixtures dashboard-viz derived-attribute-editor; do
  head -2 "skills/strategy-test/domain-skills/bi-web/$f.md"
done
```

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| External snippet quotes a peeled section anchor by name | Anchor text preserved verbatim — only the file location changes. Inbound-link audit catches the few internal references. |
| Future i18n fixture finding for Library/Workstation forces rename of `tutorial-i18n-fixtures.md` | Acceptable: that's a single rename + promotion to `_shared/`; not worth pre-empting now. |
| Reader doesn't notice the pointer stub and looks for force-save-as mechanic in kernel | Stubs use **bold** lead-in (`**Save flow:** see …`) — matches the existing `dashboard-save.md` pointer style at the end of `dashboard-authoring.md`. |
| Trimming changes line counts so `mstrmojo-events.md` § references become stale | None of the cross-file `§` references target peeled-out sections — verified in the inbound-link audit. |

## Out of scope

- Cross-surface promotion to `_shared/` (deferred until a Library/Workstation counterpart finding appears).
- Splitting other large files in the folder (`filter-panel.md` 203 lines, `personal-views.md` 190) — separate decision when their next addition pushes them over.
- Content rewrites or copy-editing — this is a peel-and-link change only.
- Subfolder reorganization (`bi-web/report/`, `bi-web/dashboard/`) — explicitly rejected during brainstorming.

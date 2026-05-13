# Dashboard-authoring refactor — design

**Date:** 2026-05-13
**Scope:** `skills/strategy-test/domain-skills/{bi-web,library,_shared}/`
**Type:** Documentation-only refactor (no code changes)

## Problem

Both `domain-skills/library/dashboard-authoring.md` (209 lines) and `domain-skills/bi-web/dashboard-authoring.md` (254 lines) exceed the repo's "< 200 lines ideal" module guideline. They also duplicate cross-surface knowledge — specifically the visualization type catalog and the "double-click in Datasets panel; widget refs are destroyed between binds" rule — which is product/server-side truth, not surface mechanics.

## Goals

1. Both `dashboard-authoring.md` files end up < 200 lines.
2. Cross-surface dataset/viz knowledge lives in exactly one place under `_shared/`.
3. No content rewrites. Snippets relocate verbatim; only structural edits and cross-link insertions.
4. Follow the existing `_shared/` pattern (see `dashboard-preflight.md`, `control-operations.md`): cross-surface concept + "Used by" footer.

## Non-goals

- No new authoring scenarios documented; no behavior changes.
- No Library save-flow split (Library's Save As is shorter and uses different mechanics from BI Web 26.06's HTML form; not duplicated).
- No restructuring of BI Web's add-2nd-dataset / remove-dataset content — stays in `bi-web/dashboard-authoring.md`.
- No changes to `workflows/`, `interaction-skills/`, or strategy-knowledge wiki.

## Files affected

### New

1. **`skills/strategy-test/domain-skills/_shared/visualization-catalog.md`** (~45 lines)
   - Section 1: **Visualization type inventory** — Grid / KPI / Bar / Line / Pie / Map / More / Custom table with subtypes (currently in Library file only, lines 80–92).
   - Section 2: **Per-type data slots** — KPI = metric only; Time Series = `Time Attribute | Open | Close | Lowest | Highest | Volume`; Grid = rows/cols + metrics; Bar/Line/Pie = Category + Value; Map = Geography + metric.
   - Section 3: **Binding rule — double-click + re-find between binds** — abstract cross-surface rule:
     1. Make the target viz active (real-mouse click; verify by `selected` class / Editor header).
     2. Double-click attribute/metric in the Datasets panel; binds to default slot.
     3. Widget/refs are destroyed and recreated per bind; reusing throws.
     4. Re-snapshot (Library) / re-find by `cssClass.includes('VIUnitList')` (BI Web) before next bind.
     Surface-specific code stays in each `dashboard-authoring.md`.
   - "Used by" footer linking both `dashboard-authoring.md` files.

2. **`skills/strategy-test/domain-skills/bi-web/dashboard-save.md`** (~75 lines)
   - Verbatim move of current BI Web `dashboard-authoring.md` lines 197–254:
     - "Save dialog — clear the VIDND mask first"
     - "Save As page on 26.06 — full HTML form, NOT a mstrmojo dialog"
     - "Folder `<select>` duplicate-option hang" gotcha (set GUID directly via JS)
   - Top-matter Purpose/Related block, plus cross-links back to `dashboard-authoring.md`, `object-browser.md`, `filter-panel.md`, `_shared/prompt-on-first-run.md` (preserve the existing trailing reference cluster).

### Modified

3. **`skills/strategy-test/domain-skills/library/dashboard-authoring.md`** (209 → ~190 lines)
   - **Remove** § "Visualization type inventory (complete)" (lines 80–92).
   - **Remove** § "Visualization-specific data slots" (lines 136–141).
   - **Shrink** § "Add data to a visualization" — keep Library snippet (Datasets panel ref click + dblclick + fresh snapshot between adds). Replace the standalone "**Gotcha:** ... refs are regenerated. Always take a fresh snapshot before double-clicking the metric." prose with a cross-link to `_shared/visualization-catalog.md` § "Binding rule".
   - **Add** to the existing "Cross-surface rules (read FIRST)" block at the top:
     `- [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, double-click + re-find binding rule`
   - **Update** Related line: add `[../_shared/visualization-catalog.md]`.
   - Save As section stays unchanged.

4. **`skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md`** (254 → ~195 lines)
   - **Move** lines 197–254 → `bi-web/dashboard-save.md`. Replace with a brief cross-link block:
     `> **Save flow** — see [./dashboard-save.md](./dashboard-save.md) for the VIDND-mask clear, the 26.06 HTML Save As form, and the folder `<select>` duplicate-option hang.`
   - **Shrink** § "Bind data to the active viz" — keep all BI Web mechanics (NBSP normalization, VIUnitList re-find, real-`dblclick` requirement, unique-text gotcha). Replace the **Re-find the VIUnitList widget between binds** prose preamble with a cross-link to `_shared/visualization-catalog.md` § "Binding rule"; keep the JS snippet.
   - **Add** to the "Cross-surface rules (read FIRST)" block at the top:
     `- [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, double-click + re-find binding rule`
   - **Update** Related line: add `[../_shared/visualization-catalog.md]` and `[./dashboard-save.md]`.

5. **`skills/strategy-test/domain-skills/_shared/README.md`** (+2 lines)
   - Add to the "## Files" list, in source order with the other entries:
     `- [visualization-catalog.md](./visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the "double-click + re-find between binds" binding rule (BI Web + Library)`

## Cross-link convention

- Relative paths matching existing usage (`../_shared/...`, `./...`).
- Each new `_shared/` file ends with a `## Used by` footer listing its consumers (matches `_shared/dashboard-preflight.md`).
- Cross-links from each surface file appear in the existing "Cross-surface rules (read FIRST)" block at the top.

## Line-budget verification

| File | Before | After (target) |
|---|---|---|
| `library/dashboard-authoring.md` | 209 | ≤ 195 |
| `bi-web/dashboard-authoring.md` | 254 | ≤ 200 |
| `_shared/visualization-catalog.md` | — | ~45 (new) |
| `bi-web/dashboard-save.md` | — | ~75 (new) |
| `_shared/README.md` | 17 | 18 |

If `bi-web/dashboard-authoring.md` lands above 200 after the move, trim by tightening the "Bind data to the active viz" preamble (the JS-snippet payload stays; the prose lead-ins can be one-liners).

## Risks

- **Stale references elsewhere.** A grep across `skills/strategy-test/` for `dashboard-authoring.md#...` anchors and for the headings being relocated (`Visualization type inventory`, `Visualization-specific data slots`) is part of the verification step — anchors must be repointed to the new files.
- **Knowledge fragmentation across binds.** The "re-find between binds" rule moves to shared; readers of either surface file see only the cross-link. Mitigation: the surface files retain the surface-specific snippet *plus* a one-line lead summarizing the rule, so the file remains useful without round-tripping.

## Verification plan

1. `wc -l` on both modified `dashboard-authoring.md` files: both `< 200`.
2. `grep -rn "visualization-catalog\|dashboard-save"` resolves only to the new files and their cross-link insertions.
3. `grep -rn "Visualization type inventory\|Visualization-specific data slots"` returns hits only inside `_shared/visualization-catalog.md`.
4. `grep -rn "VIUnitList\|VIDND-mask\|saveAsReportName"` — each appears in exactly one file (surface or save file).
5. Read each modified file's `Related:` and `Cross-surface rules` lines; every relative path resolves to an existing file.

## Out of scope (deferred)

- A future `library/dashboard-save.md` split (Library's Save As is currently short and lives inside `dashboard-authoring.md`; revisit if Library Save mechanics grow).
- Library `control-operations.md` section (already deferred in that file's "Library — not yet verified" stub).
- Touch-ups to `workflows/report-based-authoring.md` cross-links beyond what the surface files already do.

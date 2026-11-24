# Human-paced replay gate: Drill Map Editor "Browse" → "Expected drag drop context"

Date: 2026-11-24 · Env: tec-l-1183620 Library, project B7CA92F04B9FAE8D941C3E9B7E0CD754 · Account slot QA_LANE_1 · Viewport 1024x768 · playwright-cli session `replay` (headless Chrome)

**Gate result: 0/3. The lead does not reproduce at human pace.** The fast-click probes (they do not count toward the gate) did not reproduce it either.

## Outage note

The Library server returned `503 no healthy upstream` from about 01:36 to 01:43 UTC. It then showed "Configuration Error - The Intelligence Server is not connected" until about 01:44:40 UTC (coordinator: restart at 01:42:28 UTC). No run took place in that window: the first login attempt hit the 503 page (`outage-no-healthy-upstream.png`). After recovery every observation started from a fresh browser context and a new login.

## What the Browse control is

- It is not on the consumption page. It belongs to the **report editor's Drill Map Editor** dialog.
- The way in: report consumption page → pencil `[data-feature-id=navbar-authoring-enter]` (Edit) → in the REPORT OBJECTS panel header, the icon button `button.mstr-rc-icon-button.drill-maps-entry-point` with `aria-label="Edit Drill Map"`. This is Bombadil's `<button> (x: 220.5, y: 98.5)` with no content. That opens `[role=dialog]` "Drill Map Editor".
- The "Drill Map Editor" dialog is wider than a 1024 px viewport, so its left and right edges are clipped. Its top row reads `Name: <Object> New Drill Map` · **`Browse`** · `Remove Association`.
- Browse = `<button type="button" class="ant-btn ant-btn-default"><span>Browse</span></button>`. It has no data-feature-id or aria-label. Its centre is (577, 99), which matches Bombadil's (576.5, 99.3). Locator: `[role=dialog]:has-text('Drill Map Editor') button:has-text('Browse')`.
- Browse opens a second modal, **"Select Drill Map"**: an object browser on the `Drill Maps` folder (30 objects), with Cancel and OK. In a fresh page it first shows `MicroStrategy Tutorial … Loading...` for a moment and then switches to `Drill Maps`.
- Other toolbar coordinates from the Bombadil log, as they map in this editor:
  - (872.3, 60.5) = "Save Template As" (opens the Save Template dialog)
  - (917.3, 60.5) = "Switch to SQL View"
  - (499, 211) and (499, 335) on the FILTER tab = Report Filters (+) and Report Limits (+) (`button.new-qualification-button[aria-label=Add]`)
  - (198 or 220, 452) = ALL OBJECTS "Go to parent folder" and "Toggle Tree Mode"
  - (111.5, 490) = ALL OBJECTS search box
  - (128, 131) = REPORT OBJECTS search box

## Reading of the three episodes

- In every episode, Browse was clicked within about 50 to 120 ms of the Drill Map Editor first appearing:
  - **M2:** Edit Drill Map at 01:38.020. Clicks on the editor underneath still landed at 01:46.040, so the modal was not up yet. Browse came at 01:46.156: the modal took about 8 s to appear.
  - **M3 #1:** Edit Drill Map at 03:01.640. A REPORT OBJECTS item still took a click at 03:01.956. Browse came at 03:02.006.
  - **M3 #2:** the last non-modal click was at 03:12.926 and Browse came at 03:12.974.
- Each window also has a FILTER (+) click, a tree-mode toggle or an SQL-view toggle shortly before.
- This fits a race in which Browse fires while the dialog, or the editor underneath it, is still mounting or re-rendering. The earlier run's Report Limits (+) episode, which also did not replay, fits the same picture.

## Sequences tried (human pace, 2.5 to 4 s between actions)

| # | Fixture | Sequence | Unknown-error modal | Console "Expected drag drop context" |
|---|---|---|---|---|
| V1 | M2 | Edit → Edit Drill Map → Browse | no | no |
| V2 | M2 | Edit → ALL OBJECTS Toggle Tree Mode → Edit Drill Map → Browse | no | no |
| V3 | M2 | Edit → FILTER tab → Report Limits (+) (Based On editor open) → Edit Drill Map → Browse | no | no |
| V4 | M2 | from V3: Cancel Select Drill Map → Browse, 3 times | no | no |
| V5 | M3 | Edit → REPORT OBJECTS Category → Toggle Tree Mode → Edit Drill Map (Category selected; Up/Down/Across/Template/Drill Map (+) visible) → Browse | no | no |
| V6 | M3 | Switch to SQL View → Edit Drill Map → Browse | no | no |

## Gate: 3 runs, each in a fresh browser context with a fresh login

Sequence (the closest human version of the M3 windows):
1. Open `/app/<project>/4D2DDACF5348BD34DC5076A5EC6F9E4C` (RPT_BOMBADIL_M3_20261124) and click Edit (pencil).
2. ALL OBJECTS: Toggle Tree Mode.
3. Click the FILTER tab.
4. Click Report Limits (+). The "Based On" qualification editor opens.
5. Click REPORT OBJECTS "Category".
6. Click Edit Drill Map.
7. Click Browse, then watch for 5 s.

| Run | Time (UTC) | Reproduced | Evidence |
|---|---|---|---|
| 1 | 02:05:32 to 02:08:21 | **no** | Select Drill Map opened normally (it was still "Loading..." when the 5 s screenshot was taken). No "unknown error" text in the DOM. 0 console lines matching "Expected drag drop context" or "Invariant Violation". The tree-mode click did not take effect. `gate1-1..4-*.png` |
| 2 | 02:08:48 to 02:11:26 | **no** | Select Drill Map listed the Drill Maps folder (30 objects). No modal. 0 matching console lines. The tree-mode click did not take effect. `gate2-1..4-*.png` |
| 3 | 02:11:35 to 02:14:40 | **no** | Tree mode on. Select Drill Map listed the Drill Maps folder. No modal. 0 matching console lines. `gate3-1..4-*.png` |

- An earlier attempt at run 1 (02:02 to 02:05) is **invalid** and not counted. The Edit click fired before the consumption page had wired its handler, so the editor never opened and every later step had no effect. Its screenshots were overwritten by the valid run 1.
- In each run's console, the only baseline errors are a 404 on `api/objects/<id>?type=55`, two refused `mstr-vi-react-11x` bundles (MIME text/html) and `TypeError: Cannot read properties of undefined (reading 'getComponent')`. All of them are present before Browse is touched.

## Fast-click probes (race theory; not part of the gate)

Each probe was one `run-code` with real `page.mouse.click` calls 0 to 35 ms apart, close to Bombadil's pace:

| Probe | Steps | Result |
|---|---|---|
| warm, wait-then-click | Edit Drill Map → Browse as soon as it becomes visible. Browse was in the DOM 3 ms after the click and was clicked at 75 ms. | no error |
| warm spam | Edit Drill Map, then 60 clicks at Browse, one every 35 ms | no error |
| cold spam (fresh context, first Drill Map Editor open in the page) | Edit Drill Map, then cycle REPORT OBJECTS Category / Report Limits (+) / Browse every 35 ms, 45 clicks. The modal was present after 12 ms. | no error |
| (+) race | Report Limits (+) → Edit Drill Map → Browse ×3, and Edit Drill Map → (+) → Browse ×2 | no error |
| SQL-view race | SQL View toggle → Edit Drill Map → Browse ×3, and Edit Drill Map → SQL toggle → Browse ×2 | no error |
| rapid cycle ×5 | Edit Drill Map → Browse → Cancel (Select Drill Map) → Cancel (Drill Map Editor), 35 to 60 ms apart | no error |

- None of the probes produced the "Notification - An unknown error has occurred" modal or an "Expected drag drop context" line.
- Side observation: whenever Select Drill Map was opened and quickly cancelled or covered, a `pageerror` with a bare `Object` payload fired about 200 ms after Browse, most likely an unhandled promise rejection from an aborted load. It had no visible effect and is not the lead's signature.
- In these probes the Drill Map Editor always mounted within 12 ms. Bombadil's M2 episode instead had about 8 s between the Edit Drill Map click and the modal, during which other clicks landed on the editor underneath. That slow opening may be the missing ingredient (for example, an editor busy executing or re-rendering after a pivot or SQL toggle), and it could not be recreated here.

## Show Details text

None: the error never appeared.

## Screenshots

All under `/private/tmp/claude-975594374/-Users-xuyin-Documents-Repository-qa-skills--claude-worktrees-glimmering-wondering-thompson/202850bd-3c49-43d2-9b32-e339eec5629b/scratchpad/replay/`:
- Identification: `m2-consumption.png`, `m2-editor.png`, `m2-save-template-dialog.png`, `m2-drill-map-editor-browse-button.png`, `m2-select-drill-map.png`
- Variants: `m2-treemode.png`, `m2-tree-browse.png`, `m2-tab2.png`, `m2-v3-limitplus.png`, `m2-v3-browse.png`, `m3-edit.png`, `m3-v5-dme.png`, `m3-v5-browse.png`, `v6-sqlview.png`, `v6-sqlview-dme.png`, `v6-sqlview-browse.png`
- Gate: `gate{1,2,3}-1-editor.png`, `-2-limits-plus.png`, `-3-drillmap-editor.png`, `-4-after-browse.png`
- Fast probes: `fast-probe1.png`, `fast-warm-spam.png`, `fast-cold-mixed.png`, `fast-plus-edit-browse.png`, `fast-sql-edit-browse.png`, `fast-cycle5.png`
- Outage: `outage-no-healthy-upstream.png`

Nothing was saved, saved as, deleted, shared or exported. Every dialog was closed with Cancel.

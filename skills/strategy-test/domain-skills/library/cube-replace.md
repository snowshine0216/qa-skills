# Cube replace (subset/cube report editor)

**Purpose:** Replace a report's Intelligent Cube dataset ("Replace Cube...") in the Library report editor — the two-dialog flow and its selectors.
**Related:** [README.md](README.md), [report-authoring.md](report-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Replace Cube is a TWO-dialog flow — a swap is not committed until the second "Replace Objects" dialog's OK

The dataset name in the editor's REPORT OBJECTS panel is an ant-dropdown trigger containing a nested kebab. Menu → object browser → Done opens a SECOND "Replace Objects" remap dialog; only its OK commits the swap. Reading state right after Done shows the OLD cube name and looks like a failed replace.

```text
# 1. dataset kebab (NOT the outer .cube-name click — the inner menu trigger)
playwright-cli click ".cube-name .cube-menu"
sleep 2
# menu item: menuitem "Replace Cube..."
playwright-cli click <ref>

# 2. object browser dialog: search + select + Done
#    searchbox "Type text and hit enter to search."
playwright-cli fill <search-ref> "sarada2"; playwright-cli press Enter
#    result row: button "Report, New Cube sarada2." (aria-label = "Report, <name>.") — click it
playwright-cli click <result-ref>
#    Done is .dialog-done-button and stays disabled until a row is selected
playwright-cli click ".dialog-done-button"
sleep 4

# 3. SECOND dialog "Replace Objects": maps report objects old→new (Current Objects | New Objects
#    dropdowns). Commit with its OK (button "OK" at dialog level).
playwright-cli click <ok-ref>
# then poll: document.querySelector(".cube-name").textContent flips to the new cube (~10-20s)

# re-searching inside a dialog whose context was mutated (row clicked, prior search) can return
# "No matching objects" — cancel and reopen Replace Cube fresh instead of retrying in place.
```

Evidence: BCFR-6318 validation on tec-l-1183620 (2026-09-29). CubeReport 0368EE7E... editor, replace "New Cube sarada" → "New Cube sarada2" ×14 cycles; screenshots in output/bcfr-6318/screenshots/.

## Replace Cube while a report instance is live is the crash-path repro for cube-teardown defects

The server-side defect class (BCFR-6318: dangling `mpReportInstance` in `CDSSObjectContext`) reproduces when the report RAN (data retrieval resumed → fake report instance exists) and the dataset is then replaced. A paused editor ("Data Retrieval Paused" + `[data-feature-id=report-authoring-toolbar-resume]` present) has no instance — resume first.

```text
playwright-cli click "[data-feature-id=report-authoring-toolbar-resume]"; sleep 12   # report instance created
# ... replace flow above ...
# unsaved-editor reset for repeat cycles: close (button "Close") → "Do you want to save your
# report?" → button "Don&#39;t Save" in the a11y snapshot (row "Don't Save Save Cancel")
```

Evidence: BCFR-6318 — 14/14 clean replace cycles post-fix (server upSince unchanged, polled via `/MicroStrategyLibrary/api/status`); pre-fix the same path aborted MSTRSvr with "pure virtual method called".

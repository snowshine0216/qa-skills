**Purpose:** Export a run report's full grid to plain-text CSV from mstrWeb via the Export Options page, and the page-readiness signals needed to drive it — the full-fidelity comparison oracle for 45k-row reports where DOM reads are infeasible.
**Related:** [./report-authoring.md](./report-authoring.md), [./derived-elements-dialog.md](./derived-elements-dialog.md), [../library/consumption-view.md](../library/consumption-view.md), [../../interaction-skills/downloads.md](../../interaction-skills/downloads.md)

## The mstrWeb run grid is classic mstrmojo, NOT ag-grid — `.ag-root` never appears; the ready signal is the "Data rows: N" text, and export lives behind the Report-Home strip's Export cell which opens a separate Export Options tab.

```text
# readiness: /Data rows: [\d,]+/.test(document.body.innerText)   (NOT .ag-root — always 0 here)
# toolbar second row (appears on hover of the menu strip): Share... / Print / Send Now /
#   Schedule Delivery to History List / Export / PDF / Full Screen Mode
# clicking Export opens a NEW TAB titled "Export Options. Strategy" (a settings page, not a download)
```

Evidence: run 20261105-0952 on RPT_DI_Subset_original twins; a `.ag-root` ready-probe silently timed out for every Web run while the grid was fully rendered (45,293 data rows visible in screenshot).

## Export Options page: pick `plaintextIServer` + comma delimiter, uncheck title/filter-details, then the `input[type=submit][value="Export"]` triggers the download — capture with the run-code download hook.

```bash
# format radios: input[name=exportFormatGrids] → csvIServer | excelFormattingGridsIServer(default) | htmlGrids | plaintextIServer
playwright-cli --raw eval '() => { var r=[...document.querySelectorAll("input[name=exportFormatGrids]")].find(x=>x.value==="plaintextIServer"); if(!r.checked) r.click();
  var d=document.querySelector("#exportPlaintextDelimiter"); d.value="1"; d.dispatchEvent(new Event("change",{bubbles:true}));
  var cb=[...document.querySelectorAll("input[type=checkbox]")].filter(c=>/Export Report Title|Export filter details/.test((c.closest("label, tr, td, div")||{innerText:""}).innerText));
  cb.forEach(c=>{if(c.checked)c.click();}); return "set"; }'
# then arm-and-click in ONE run-code snippet (snippet file must live under the repo root):
#   const p = page.waitForEvent('download', {timeout:180000});
#   await page.locator('input[type=submit][value="Export"]').last().click();
#   const dl = await p; await dl.saveAs('/abs/target.csv');
# the download lands as <ReportName>.txt — plain CSV, first line = grid header row, 1 line per data row.
```

Evidence: run 20261105-0952 exported 35+ grid twins this way (45k rows each, ~3MB, seconds). The Library twin (`../library/consumption-view.md` Share panel → "Export to CSV" → blue Export button, comma delimiter) yields the same table but QUOTED fields + UTF-8 BOM — normalize (strip BOM/CR/quotes) before diffing; after normalization Library-export vs Web-export of identically-defined reports were byte-identical on 18/18 pairs.

## Report PDF export opens inline in a viewer tab (no download event): re-request the same URL through an injected `download` anchor

BI Web's PDF export renders in the browser's PDF viewer, so `waitForEvent('download')` never fires. Take the export URL from the viewer tab (`tab-list`), return to the BI Web tab (same session), and click an injected anchor carrying a `download` attribute.

```bash
playwright-cli tab-list                      # copy the viewer tab's export URL, then tab-select the BI Web tab
playwright-cli run-code "async page => { const p = page.waitForEvent('download', { timeout: 180000 }); await page.evaluate(u => { const a = document.createElement('a'); a.href = u; a.download = 'export.pdf'; document.body.appendChild(a); a.click(); a.remove(); }, '<export-url>'); const dl = await p; await dl.saveAs('/abs/out/export.pdf'); return dl.suggestedFilename(); }"
```

Evidence: BCVE-11350 TC-29 / TC-55, tec-l-1183620 (2026-11-19).

## Same-tab reuse: every Export click opens one more tab — close it after saving or tabs accumulate across a sweep.

```bash
playwright-cli tab-list            # count tabs
playwright-cli tab-select 0        # return to the report run tab
playwright-cli tab-close <index>   # discard the Export Options tab
```

Evidence: run 20261105-0952's first driver draft left every export tab open; the loop later closed each one after `dl.saveAs` (tab indices shift after close — always re-list before selecting).

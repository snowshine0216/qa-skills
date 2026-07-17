**Purpose:** Report **export header/footer macros** ({&ReportSQL}, {&ReportDetails}) — where the banners land in Excel, how the grid offsets, and how macro insertion is driven through the Text Assistant.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [../consumption-view.md](../consumption-view.md), [../../../interaction-skills/downloads.md](../../../interaction-skills/downloads.md)

## {&ReportSQL} export-header macro emits the FULL SQL view (execution statistics + every query pass), a superset of the REST sqlView endpoint.

```text
Header DIV.mstrd-TextAssistant-textbox value {&ReportSQL}; verify export via unzip xlsx -> xl/sharedStrings.xml first <si><t>
```

Evidence: Share -> Export to Excel -> EXPORT SETTINGS dialog -> expand MORE SETTINGS (button 'Expand', heading 'MORE SETTINGS') -> 'Customize header and footer' checkbox -> Header field is a DIV.mstrd-TextAssistant-textbox (NOT an <input>, value read via textContent). With Header = {&ReportSQL} and Header Location 'Display before standard headers', clicking Export (getByRole button name 'Export' exact) downloads daniel-sql.xlsx. Unzipping, xl/sharedStrings.xml first <si><t> holds the full SQL view banner: Query Engine timings, Number of Rows/Columns Returned, Total Number of Passes:2, Number of Datasource Query Passes:2, DB User/Instance, then Pass0 (the SELECT) and Pass1 ([Populate Report Data]) and [Analytical engine calculation steps]. SQL lines use CRLF inside the Excel cell whereas REST sqlView uses LF.

## Excel export header/footer macros render as out-of-band banner cells (header top A1, footer bottom A10); with Header Location 'Display before standard headers' the header banner is PREPENDED above the grid, offsetting the whole grid down by 2 rows, but first-data-row stays immediately under the column-header row (relative position preserved). Footer never offsets the grid.

```text
Header DIV.mstrd-TextAssistant-textbox[0]={&ReportSQL}; Footer textbox[1]={&ReportDetails}; verify: unzip xlsx; A1=SQL banner, A<lastdata+1>=Report Details footer; data cells contain neither macro string.
```

Evidence: Exported daniel sql (E8DCF814.../9D3F0406...) to Excel three times: (a) header={&ReportSQL} only, (b) header={&ReportSQL}+footer={&ReportDetails}, (c) customize-header-footer UNCHECKED (true no-macro). Unzipped each, resolved xl/sharedStrings.xml indices against xl/worksheets/worksheet1.xml cells. No-macro: col-headers at row1, first data row (40245/business/Books/50) at row2, 6 data rows ending row7. Header+footer macro: {&ReportSQL} SQL banner occupies A1 (top), blank row2, col-headers shift to row3, first data row to A4, footer {&ReportDetails} = 'Report Filter:\nEmpty Filter' at A10 (bottom). Neither macro's text leaks into any data cell (A4:D9).

## Footer macro insertion = focus .mstrd-TextAssistant-textbox[1] + keyboard.press('{') to open picker + click leaf with exact own-text 'Report Details' (=> {&ReportDetails}). Customize-header-footer toggle is div[role=checkbox].mstrd-Checkbox-main (aria-checked), not a native checkbox. Header/footer values are session-sticky.

```text
footer=page.locator('.mstrd-TextAssistant-textbox').nth(1); await footer.click(); await page.keyboard.press('{'); /* click leaf where childNode text==="Report Details" */ ; toggle=page.locator('.mstrd-Checkbox-main[role=checkbox]')
```

Evidence: On the EXPORT SETTINGS > MORE SETTINGS > Customize header and footer panel, the Footer field is .mstrd-TextAssistant-textbox[1] (contentEditable=true, role=textbox). Clicking it then page.keyboard.press('{') (NOT typing the literal brace) opens the macro picker dropdown listing Execution Date/Time, Filter Details, Page-by, Project Name, Prompt Details, Prompt N, Report Description, Report Details, Report SQL, View Filter Details. Clicking the leaf element whose OWN text === 'Report Details' inserted the token {&ReportDetails} into the footer textbox. The Customize checkbox is a div[role=checkbox].mstrd-Checkbox-main with aria-checked true/false (no input[type=checkbox]); unchecking it hides all 3 textboxes. Dialog state is STICKY across reopen and across the whole shared playwright session: header={&ReportSQL} persisted from a prior unit's run.

## A no-filter/no-prompt report with footer={&ReportDetails} degrades gracefully on Excel export: footer renders the minimal 'Report Filter: Empty Filter' block, no error, valid xlsx.

```text
footer=page.locator('.mstrd-TextAssistant-textbox').nth(1); click; keyboard.press('{'); click leaf own-text==='Report Details' => {&ReportDetails}; Export. Verify: unzip xlsx -> xl/sharedStrings.xml last <si><t> === 'Report Filter:\nEmpty Filter'
```

Evidence: BaseReport (B7CA92F04B9FAE8D941C3E9B7E0CD754/A74B3E90984298DA8CF62F90FF993096), a report with FILTERS (0) / 'No filter selections' and no prompt/description, exported to Excel with footer={&ReportDetails}. Unzipped BaseReport.xlsx (4548 bytes, 'Microsoft Excel 2007+', unzip -t clean). sharedStrings.xml uniqueCount=28; the {&ReportDetails} macro resolved to the LAST shared string si[27] = 'Report Filter:\nEmpty Filter'. worksheet1.xml dimension A1:F36: row1=col headers, rows2-34=33 data rows, row35 cell A35=si[27] footer block at bottom in its own out-of-band cell (no leak into data cells). grep for error|exception|failed|stacktrace across all xl/*.xml = zero hits; literal '{&ReportDetails}' token NOT present (macro resolved, not raw).

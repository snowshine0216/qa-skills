**Purpose:** **Discriminating oracles for report identity** — proving an object really is a report (not a cube) and resolving its object id before trusting a fixture.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [./template-and-certify.md](./template-and-certify.md), [../../bi-web/report-fixture-limits.md](../../bi-web/report-fixture-limits.md)

## GET /api/model/reports/<id> returns sourceType ('custom_sql_free_form' | ...) + information.subType and is the cheapest DISCRIMINATING oracle for both report-ness and Freeform-SQL-ness; /api/objects/<id>?type=3 is NOT (cubes are type 3 too).

```text
playwright-cli --raw eval '() => fetch("/MicroStrategyLibrary/api/model/reports/<objId>",{headers:{"X-MSTR-ProjectID":"<projId>"}}).then(r=>r.json()).then(j=>({subType:j.information.subType, sourceType:j.sourceType}))'  // => {subType:'report_grid', sourceType:'custom_sql_free_form'}
```

Evidence: Scenario-57 fixture verification on 'daniel sql' (9D3F04067E42E947CFD2DDAC43A0C243, 26.08/11.6.0800, tec-l-1183620). A sibling lane (scenario-55) was misled because GET /api/objects/<id>?type=3 => 200 is NOT proof of report-ness (MSTR Intelligent Cubes are type 3 too). GET /api/model/reports/<id> is discriminating: it returns information.subType ('report_grid' for a real report) AND sourceType, which names the report's data-source flavour exactly: 'custom_sql_free_form' = Freeform SQL report. This agreed with the independent UI oracle (Global Search 'Reports (22)' tab listed 'daniel sql' with href /app/<proj>/<objId>; the 'Data (1)' tab did NOT list it) and with the editor (objects sql-Category/sql-Id/sql-Subcategory/#sql-Price, executed 6 rows).

## Global Search's Reports-vs-Data tab split is the reliable oracle for report-vs-cube identity, and the result row's href yields the object id in the same read -- use it to validate any inventory-pinned report fixture before trusting it.

```text
// After Global Search -> 'View all results', click the Reports tab, then:
[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.offsetHeight>0).map(e=>{
  const l=e.querySelector('.mstrd-GlobalSearchResultListItem-link');
  return { name: l&&l.textContent, href: l&&l.getAttribute('href') };  // href tail = object id
});
// Negative control: repeat on the Data tab -- a true report must be ABSENT there.
// Tab selector: [role=tab]:has-text("Reports (84)") / [role=tab]:has-text("Data (2)")
```

Evidence: Library 26.08 (11.6.0800.00662), tec-l-1183620. Global Search on 'Python query, year & cost' rendered a tab split: Reports (84) / Documents (2) / Data (2). Clicking the Reports tab returned the exact-name row 'Python query, year & cost' whose .mstrd-GlobalSearchResultListItem-link href = /MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/5B5AA61D2241D115F3A969894BFB00B1 -- giving BOTH report-ness and object-id identity in one read. Negative control: the Data tab contained ONLY 'Cate_Cost' and 'Cate_Sub_Cost_Profit' (Intelligent Cubes), NOT the fixture -- proving the fixture is a true report, not a cube. This matters because a sibling lane (scenario-55) was handed an inventory fixture ('testcube') tagged object_type=report that was really an Intelligent Cube and could not be opened at all; GET /api/objects/<id>?type=3 => 200 is NOT a discriminating oracle because cubes are type 3 too. Confirmation that the tab split is trustworthy: opening 5B5AA61D... /edit retained the /edit segment (redirect to /K53--K46/edit), exposed [data-feature-id='report-authoring-toolbar-resume'], and Resume executed to a real 4-row grid -- the exact inverse of the mis-mapped-cube symptoms (/edit stripped, spins forever with 0 grid cells, console TypeError getVIPanelKeyFromUnits).
## Library Python query report type oracle is toolbar Edit Python Code / Switch to Python Query, not Edit Freeform SQL.

```text
document.querySelector('[data-feature-id=report-authoring-toolbar-edit-python]') // aria-label Edit Python Code
document.querySelector('[data-feature-id=report-authoring-toolbar-python-view]') // aria-label Switch to Python Query
// FFSQL instead: [data-feature-id=report-authoring-toolbar-edit-sql] aria-label='Edit Freeform SQL'
```

Evidence: Python query, year & cost oid 5B5AA61D2241D115F3A969894BFB00B1 at /K53--K46/edit. Toolbar data-feature-id=report-authoring-toolbar-edit-python aria-label=Edit Python Code and data-feature-id=report-authoring-toolbar-python-view aria-label=Switch to Python Query. FFSQL edit-sql fid absent. Title Python query, year & cost. Screenshot 004.
## Library Freeform SQL report type oracle is toolbar Edit Freeform SQL / Switch to SQL View.

```text
document.querySelector('[data-feature-id=report-authoring-toolbar-edit-sql]') // aria-label Edit Freeform SQL
document.querySelector('[data-feature-id=report-authoring-toolbar-sql-view]') // aria-label Switch to SQL View
// Python query instead: [data-feature-id=report-authoring-toolbar-edit-python]
```

Evidence: RPT_Ffsql_001 oid E023DE9E0F41F7072038AC8F3C7E8E76 at /K53--K46/edit. Visible toolbar data-feature-id=report-authoring-toolbar-edit-sql aria-label=Edit Freeform SQL and data-feature-id=report-authoring-toolbar-sql-view aria-label=Switch to SQL View. Python edit-python fid absent. OBJECTS FFSQL_Cat_Desc / FFSQL_Cat_ID. Screenshot 006.

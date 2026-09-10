**Purpose:** Durable notes for report identity on library.
**Related:** [./README.md](./README.md)

## clone_adapt of RPT_NormalObjectPrompt did not create a run-owned copy under Shared Reports/an earlier run; Stage 5 reused source 3F1269F1174613C42C4853BE491D0F98 in BCDA-9155.

```text
const lvl2=[...document.querySelectorAll('.mstrd-FolderTreeRow')].filter(r=>r.getAttribute('aria-level')==='2').map(r=>(r.innerText||'').trim().split('\n')[0]); // BCIN-9123 immediately followed by BCIN-9765; lvl2.includes('an earlier run')===false. Source item-info: oid 3F1269F1174613C42C4853BE491D0F98 path Shared Reports > BCDA-9155. Do not open that oid; block fixture/DEPENDENCY_BLOCKED.
```

Evidence: Committed Global Search exact name RPT_NormalObjectPrompt returned no exact-name row (fuzzy Reports 129). Search 'normal report, object prompt' found source 3F1269F1174613C42C4853BE491D0F98 By mstr1; item-info path MicroStrategy Tutorial > Shared Reports > BCDA-9155 (not an earlier run). Duplicate-name bxu row 65C097E7214AB58F86E550B1A9D0A6EF ignored. Browse Folders Tutorial > Shared Reports tree listed consecutive BCIN-9123 then BCIN-9765 with no an earlier run child. Did not open or overwrite 3F1269F1174613C42C4853BE491D0F98. Stage 5 objects/RPT_NormalObjectPrompt/result.json reused that source (reused_from_inventory true, folder_path Shared Reports/BCDA-9155).

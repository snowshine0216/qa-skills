**Purpose:** Durable notes for folder enumeration on cross-surface.
**Related:** [./README.md](./README.md)

## Verify a DASHBOARD's folder placement via BI Web folder enumeration, not the Workstation Objects grid. The Workstation Objects blade (`/apps/workstation/#/objects`) does NOT index Dashboard/Dossier objects at all: a Name filter for the freshly-saved dashboard returned 'Rows: 0', and so did a Name filter for `mordenGridColumnSets`, a dashboard that unquestionably exists - proving the zero is a corpus exclusion, not absence. Control: the same filter on a report (`PMT_ValuePromptDate`) returned 'Rows: 1'. Treating that 0 as 'save failed' would be a false negative. Its `Location` free-text filter is separately broken: `BCIN-8324`, `/Public Objects/Reports/BCIN-8324`, and the full `MicroStrategy Tutorial/Public Objects/Reports/BCIN-8324` all returned 'Rows: 0' even though the grid's own Location COLUMN prints exactly that last string for rows in that folder. BI Web enumeration (evt=2001&folderID=<oid>) lists every type and is authoritative. Two mechanics: object type lives in `oty` (3 = Report, 55 = Dashboard/Dossier, 8 = Folder), and each object contributes TWO `td[oid]` cells (icon + name), so a raw cell count DOUBLES the object count - dedupe by oid. Folder paths here are `Public Objects/Reports/...`; there is no node named 'Shared Reports' (that is only a Library/BI Web display alias for the Reports folder).

```text
# 1. Find the folder oid from the Shared Reports listing:
#    https://<host>/MicroStrategy/servlet/mstrWeb?evt=3002&src=mstrWeb.3002&systemFolder=7

# 2. Enumerate the folder (evt=2001) and dedupe by oid:
#    https://<host>/MicroStrategy/servlet/mstrWeb?evt=2001&src=mstrWeb.2001&folderID=<oid>
playwright-cli --raw eval '() => {
  const vis = e => e && e.offsetHeight > 0;
  const objs = new Map();
  [...document.querySelectorAll("td[oid]")].filter(vis).forEach(t => {
    const oid = t.getAttribute("oid");
    const name = (t.textContent || "").trim().split("Owner:")[0].trim();
    if (!objs.has(oid)) objs.set(oid, {oty: t.getAttribute("oty"), name: ""});
    if (name) objs.get(oid).name = name;   // icon cell is blank; name cell fills it in
  });
  const arr = [...objs.entries()].map(([oid, v]) => ({oid, ...v}));
  return JSON.stringify({
    uniqueObjects: arr.length,                                        // 29 (NOT the 58 raw td[oid])
    byOty: arr.reduce((a,o) => (a[o.oty] = (a[o.oty]||0)+1, a), {}),  // {"3":28,"55":1}
    dashboards: arr.filter(o => o.oty === "55").map(o => o.name)
  });
}'

# oty: 3 = Report | 55 = Dashboard/Dossier | 8 = Folder
# BI Web requires its own login even when the Library session is already authenticated.
# No pager => full listing; confirm via absence of visible Next/Previous controls
# (the string "Next" appears in hidden toolbar DOM - visibility-gate before trusting it).
```

Evidence: an earlier run Stage-5 on tec-l-1183620 (26.07); verifying a saved dashboard's folder placement in Public Objects/Reports/an earlier run (folder oid 9D5155BC0149979B0016EBA980EDF859).

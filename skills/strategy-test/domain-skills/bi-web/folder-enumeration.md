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
## BI Web is the only browser surface with a folder-CREATE affordance (Library home has none). It is NOT in the page body or the Create menu: it is the first icon of the collapsed bottom-left toolbar strip, span#tbNewFolder title='Create New Folder', visible on any folder-browse page (evt=2001&folderID=<oid>). It opens a Create Folder dialog whose Name field is #childFolderName and whose commit button carries the NUMERIC id 17004 - invalid as a CSS #id selector, so target input[type=submit][value=OK] instead. The folder is created in the CURRENTLY BROWSED folder, so navigate to the parent by folderID first; there is no parent picker in the dialog.

```text
# 1. Browse to the intended PARENT (creation target = currently browsed folder; no picker in the dialog)
playwright-cli goto "$BI/servlet/mstrWeb?evt=2001&src=mstrWeb.2001&folderID=<parent-oid>"

# 2. Open the Create Folder dialog - bottom-left toolbar icon, not the Create menu
playwright-cli click '#tbNewFolder'

# 3. Fill + commit. The OK button's id is the numeric string 17004 -> unusable as '#17004'.
playwright-cli fill '#childFolderName' 'FLD_Shallow'
playwright-cli --raw eval '() => { const b=[...document.querySelectorAll("input[type=submit][value=OK]")].filter(e=>e.offsetHeight>0); b[0].click(); return {clicked:b[0].id}; }'

# 4. Verify by RELOADING the parent listing and reading td[oid] (oty 8 = Folder)
playwright-cli goto "$BI/servlet/mstrWeb?evt=2001&src=mstrWeb.2001&folderID=<parent-oid>"
```

Evidence: an earlier run Stage-5 object creation (FLD_Shallow) on tec-l-1265449 (Strategy ONE July 2026)
## A negative-permission (deny) folder fixture CANNOT be built by omitting a grant, and a deny set on a parent folder does NOT reach its children. MicroStrategy ACLs are additive, and lab folders typically carry an inherited 'All Users (Login required) = Full control' ACE, so every logged-in account already has Full control on the whole subtree. The BI Web Share dialog's per-principal permission pulldown has a 'Denied all' option (options: View, Modify, Full control, Denied all, Custom ...) which sets every bit to Denied and wins over the additive All-Users grant - this is the narrowest way to build the fixture, since it takes nothing away from any other principal. The second half of the trap: committing that deny with Children Access left at the default 'Preserve children's access control lists' denies ONLY the folder itself. Every child folder keeps its own copy of the old ACL and stays fully readable by the supposedly-denied account, which silently turns any child-targeted access-denied scenario into a false PASS. Verified empirically: after the parent-only deny, the Library deep link to the parent returned 'Need Permission', while the deep link to child FLD_Shallow still rendered the full breadcrumb with no error. Re-committing with 'Overwrite children's access control lists' pushed the parent ACL (a strict superset of each child's) down the subtree and produced 'Need Permission' on every descendant with no other principal losing access. Always verify a deny fixture by signing in as the denied account and deep-linking BOTH the parent AND a child.

```text
# BI Web Share dialog -> set a principal to Denied all (dialog element ids are dynamic; look them up)
# 1. open Share from the PARENT folder listing
playwright-cli click 'td[oid="<TARGET_FOLDER_ID>"].mstrListViewNameInfo' right
# click the visible td.menu-item whose text starts with "Share"
# 2. add the principal (default permission is View)
playwright-cli click '#<id of [class*=ObjectItem-emptyText] parentElement>'
playwright-cli fill '.mstrmojo-ObjectItem-input' "USR_NoFolderPerm"
playwright-cli press Backspace   # REQUIRED - fill alone never opens the suggestion list
playwright-cli click '.mstrmojo-suggest-text.mstrmojo-ACLInputBox-user'
# 3. flip that row's pulldown to 'Denied all'. The row's .mstrmojo-DropDownButton-boxNode
#    ignores playwright-cli click -- it only reacts to a real mousemove+mousedown/mouseup.
playwright-cli --raw eval '() => { const g=document.querySelector(".mstrmojo-DataGrid.aclList"); const r=[...g.querySelectorAll("tr")].filter(x=>/USR_NoFolderPerm/.test(x.innerText||"")).pop(); const b=r.querySelector(".mstrmojo-DropDownButton-boxNode"); const q=b.getBoundingClientRect(); return {x:Math.round(q.x+q.width/2), y:Math.round(q.y+q.height/2)}; }'
playwright-cli mousemove <x> <y>; playwright-cli mousedown; playwright-cli mouseup
# then the same mousemove/down/up on the .mstrmojo-Pulldown-listItem whose text is 'Denied all'
# confirm via the row's boxNode title: "Browse Denied,Read Denied,Write Denied,..."
# 4. to cover the whole subtree, flip Children Access to 'Overwrite children's access control lists' BEFORE Done
#    (safe only after checking each child ACL is a subset of the parent's - otherwise child grants get downgraded)
playwright-cli click '.mstrmojo-Button-text:has-text("Done")'
# Denied surface (Library deep link, ~12s): .mstrd-MessageBox ->
# "Need Permission|You do not have permission to perform this action." and, behind Show details,
# "(User 'X' does not have Read access to the Folder object '<oid>' in Project '...' with ID '...')"
```

Evidence: an earlier run Stage 5 unit USR_NoFolderPerm, folder 2608_an earlier run_ShareFolder D9C1877D1C46F3EC852C6EB907C4524F on Strategy ONE July 2026
## BI Web folder 'Share ...' dialog emits a legacy evt=2001 folder deep link carrying the TARGET folderID plus Server/Project/Port and &share=1; it is the BI Web equivalent of Library's 'Copy Link'.

```text
https://<host>:443/MicroStrategy/servlet/mstrWeb?evt=2001&src=mstrWeb.shared.fbb.fb.2001&folderID=<oid>&Server=<alias>&Project=MicroStrategy%20Tutorial&Port=34952&share=1
```

Evidence: BI Web 26.07 tec-l-1265449 as aexpm. Right-click a folder row td[oid].mstrListViewNameInfo -> context menu contains 'Share ...'. Clicking it opens the Share dialog which pre-populates a text field with the folder's shareable legacy URL.

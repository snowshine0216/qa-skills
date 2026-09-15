**Purpose:** The report **commit paths** — File > Save (two-click) vs File > Save As (one-click), menu actuation, the SaveAsEditor dialog, Confirm Overwrite, the dirty flag, and what each path does to the running instance.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [./template-and-certify.md](./template-and-certify.md), [./prompts.md](./prompts.md), [../report-editor.md](../report-editor.md), [../../bi-web/report-save.md](../../bi-web/report-save.md)

## Report Save-with-comment writes a 'Change' row to the report Change Journal; the comment lands verbatim in the Comments column (newest row on top). Read via Workstation direct URL type=3 for reports.

```text
goto /apps/workstation/#/properties/<reportId>?type=3&projectId=<pid>&tab=changeJournal ; journal is iframe#changeJournal (same-origin ag-grid). Read: document.getElementById('changeJournal').contentDocument.querySelectorAll('.ag-center-cols-container .ag-row .ag-cell[col-id]') -> col-ids objectName/changeType/user/transactionType/date/comments
```

Evidence: Edited Library report R01 (DB49F905974DC4FC08323E924D245206, MicroStrategy Tutorial), added a metric, clicked toolbar Save -> a 'User Comments' dialog appeared (textbox 'Optional description of changes', ref filled via getByRole textbox name 'Optional description of'). Confirming Save wrote a new Change Journal row. Read it in Workstation.

## A Save-As copy of an executed report reopens WITH data in the default consumption/view mode (confirms AC3), but the SAME object's /edit URL always shows 'Data Retrieval Paused' in the grid/page-by headers regardless of the attached instance's real executed state -- the editor's paused-label is a presentational default, not a reflection of actual data availability.

```text
view mode: goto '.../app/<projId>/<objId>' (or click the search result) -> URL becomes '.../<objId>/K53--K46' (no /edit), grid populated immediately, no 'Data Retrieval Paused' text.
edit mode: goto '.../app/<projId>/<objId>/edit' -> redirects to '.../<objId>/K53--K46/edit' (same instance retained) but headings read 'Page-by (Data Retrieval Paused)' / 'Grid View (Data Retrieval Paused)'.
```

Evidence: On BCIN8324_S01_SaveAsCopy (Save-As copy of an executed report QA-BCDA8653-Category-Revenue, Library 26.08/11.6.0800, tec-l-1183620), opening via the default click path (search result link -> consumption view URL .../<id>/K53--K46, no /edit) rendered the grid IMMEDIATELY populated with the source report's executed data (Books $2,640,094 / Electronics $24,391,303 / Movies $4,098,943 / Music $3,893,367) and no 'Data Retrieval Paused' text anywhere in body.innerText. Navigating the SAME object id to the /edit URL redirected to .../K53--K46/edit (same retained instance) but rendered BOTH 'Page-by (Data Retrieval Paused)' and 'Grid View (Data Retrieval Paused)' headings -- the editor resets to design/paused presentation even though a valid executed instance (K53--K46) is attached and the consumption view of the identical object shows real data.

## Library report Save As reuses the running instance: POST /api/model/reports/<srcObjId>/instances/saveAs sends header x-mstr-ms-instance=<runningInstanceId> and body flag reuseInstance:true, and the newly saved object is NEVER re-fetched (201 response drives an in-place editor rebind).

```text
POST /MicroStrategyLibrary/api/model/reports/<srcObjId>/instances/saveAs
header: x-mstr-ms-instance: <runningInstanceId>
body: {"overwrite":false,"name":"<n>","destinationFolderId":"<folderId>","promptOptions":{"saveAsWithAnswers":true,"saveAsFilterWithPrompts":true,"saveAsTemplateWithPrompts":true},"reuseInstance":true}
=> 201
# isolate burst: playwright-cli network --clear; <click Save>; playwright-cli network --filter saveAs --request-body --request-headers
# negative oracle: playwright-cli network --filter <newObjId>  => empty means no fresh fetch
```

Evidence: Report editor Save As on QA-BCDA8653-Category-Revenue (obj 3EBE90B019489952A5DF3F82023037A8, 26.08/11.6.0800). Captured running instance AFA35B65F1410C52B3A40EA8E5DE4C3C from the Resume POST .../instances/AFA35B.../manipulations=>200, then ran `playwright-cli network --clear` immediately before clicking Save to isolate the burst. The ENTIRE Save As burst = POST /api/model/reports/3EBE90B019489952A5DF3F82023037A8/instances/saveAs => 201, plus POST /api/library => 204 x2 (library/recents registration). The saveAs request carries request header `x-mstr-ms-instance: AFA35B65F1410C52B3A40EA8E5DE4C3C` (identical to the pre-save running instance) and request body {"overwrite":false,"name":"BCIN8324_S10_InstanceReuse","destinationFolderId":"3F1869A6B24845F5B7B9B69BDF69C61B","description":"","promptOptions":{...},"reuseInstance":true}. Negative check: `network --filter <newObjId>` returned EMPTY - zero requests reference the new object id 1C786C541940628612FD918365CFE921, i.e. no definition GET, no new instance POST, no re-execution. performance.getEntriesByType('resource') shows AFA35B65... as the only instance ever referenced. Editor updated in place (title -> BCIN8324_S10_InstanceReuse, URL -> /app/<proj>/1C786C541940628612FD918365CFE921/edit) with grid data intact (4 rows) and no page reload.

## Save Report (Save As) dialog Name field is input.mstrmojo-SaveAsEditor-nameInput, NOT a value-matched .ant-input; sibling fields are .mstrmojo-SaveAsEditor-descInput and the commit button is .mstrmojo-Button.okButton.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'NewName'   # Name (pre-filled w/ source name)
# Description: textarea.mstrmojo-SaveAsEditor-descInput
# Save in dropdown: div.mstrmojo-DropDownButton
# Commit: playwright-cli click '.mstrmojo-Button.okButton:has-text("Save")'   (x=907 y=802)
# Folder pick: click '.mstrmojo-TreeNode-text:text-is("Shared Reports")' then dblclick '.mstrmojo-OBListItemText:text-is("<Folder>")'
```

Evidence: On Library 26.08 (11.6.0800.00648) report editor, File > 'Save As...' opens the legacy mstrmojo 'Save Report' dialog. Enumerating all visible inputs showed the Name field is NOT an .ant-input: the three visible .ant-input nodes all belong to the editor panels behind the dialog (Search boxes at x=63/43/286) and all have value ''. The real Name field is input.mstrmojo-SaveAsEditor-nameInput (id mstr560, x=757 y=264 w=294) pre-filled with the source report name. A value-matched .ant-input lookup therefore matches nothing (or the wrong panel input).

## Save-As name-field OVERWRITE hazards: the Name field pre-fills BYTE-IDENTICAL to the source, and Ctrl+A steals focus into the OBList type-ahead — either can silently overwrite the wrong object; use `fill`, then re-assert Name AND 'Save in' before Save

Because the name input pre-fills identical to the source title, a blind Save As on a shared fixture OVERWRITES the source (corrupting every concurrent lane reading it) — rename before committing, and never touch mnu-dSave (in-place Save) on a shared fixture. Do NOT clear the field with Ctrl+A: mstrmojo intercepts it at the SaveAsEditor level as 'select all list items', moving focus off the input onto the editor container; typing is then consumed by the OBList TYPE-AHEAD, which jumps to the nearest prefix-matching EXISTING object and silently copies that object's name into the field (typing a '..._DelimiterInLabelGrid' name left the field reading a sibling '..._CustomGroupGrid'). Also: 26.07 File-menu items are `.mstrd-MenuItem` (mnu-dSave/mnu-saveAs/mnu-close) — an `a.item`/`.mstrmojo-ui-Menu-item` probe returns [] and reads as 'menu failed to open', and a bare `.mnu-saveAs`+offsetHeight>0 pick can grab an empty-innerText twin that no-ops, so filter on verified innerText.

```text
# RIGHT: fill sets the value natively and keeps focus on the input (NOT Ctrl+A + type)
playwright-cli fill '.mstrmojo-SaveAsEditor-nameInput' 'RPT_MyNewObject'
# pick Save As by VERIFIED TEXT (empty-innerText twin no-ops otherwise):
playwright-cli --raw eval '() => { const s=[...document.querySelectorAll(".mnu-saveAs")].filter(e=>e.offsetHeight>0 && e.innerText.trim()==="Save As..."); if(s.length!==1) throw new Error("ambiguous"); s[0].setAttribute("data-qa-saveas","1"); }'
# MANDATORY pre-Save assert: Name (never an existing sibling's) AND destination folder
playwright-cli --raw eval '() => { const vis=e=>e&&e.offsetHeight>0; const tt=[...document.querySelectorAll(".mstrmojo-OB-titleTable")].filter(vis)[0]; return { saveIn: [...tt.querySelectorAll("*")].filter(e=>vis(e)&&e.children.length===0).map(e=>e.textContent.trim()).filter(Boolean), name: document.querySelector(".mstrmojo-SaveAsEditor-nameInput").value }; }'
# expect saveIn == ["Save in:", "<target folder>"] and name == your intended NEW name
```

Evidence: object builds 'Delimiter-in-label grid' (RPT_BCIN8337_DelimiterInLabelGrid) and scenario-26 on RPT_HierQuarterRegionEmployee, Library 26.x report editor. Clicking Save with a type-ahead-swapped name would have OVERWRITTEN another object; the pre-filled source name means an un-renamed Save As silently overwrites the shared fixture.

## Confirm Overwrite is an in-page mstrmojo dialog with Yes/No buttons that matches none of the usual Alert/Confirm/mojoAlert selectors; locate it by exact button text, not by dialog class.

```text
// No == cancel. Tag by exact text (verify the tag landed before clicking):
const e=[...document.querySelectorAll('div.mstrmojo-Button.mstrmojo-WebButton')].find(el=>el.textContent.trim()==='No' && el.getBoundingClientRect().height>0);
e.setAttribute('data-qa','confirmNoBtn');
// then: playwright-cli click '[data-qa="confirmNoBtn"]'
```

Evidence: scenario-19: The overwrite confirmation renders as an in-page mstrmojo dialog titled 'Confirm Overwrite' with body 'The New Report "RPT_OverwriteTarget" already exists. Do you want to replace the existing one?'. Its buttons are Yes/No (NOT OK/Cancel). Probing [id^=mojoAlert], [class*=Alert], [class*=Confirm], [class*=mstrmojo-Dialog] returned an EMPTY array even while the dialog was visibly on screen. It is NOT a native dialog: it never wedged playwright-cli eval/snapshot, so dialog-dismiss/dialog-accept are unnecessary and would no-op. Cancel path: tag the button by exact text then real-click.

## A confirmed Save-As overwrite keeps the TARGET's object id and name, replaces only its content, and rebinds the open editor to that target id in place with NO page reload (sentinel survives). The source object is left untouched.

```text
playwright-cli --raw eval '() => { window.__qaSentinel18 = "s18-" + Date.now(); return window.__qaSentinel18; }'
# ...perform Save As + confirm Yes...
playwright-cli --raw eval '() => ({ sentinel: window.__qaSentinel18, url: location.href })'
# sentinel non-null + url now carries the TARGET object id => in-place rebind, no reload
```

Evidence: scenario-18 (Library 26.08/11.6.0800). After confirming Yes on Confirm Overwrite, the editor URL flipped from the SOURCE id (.../3EBE90B019489952A5DF3F82023037A8/K53--K46/edit) to the TARGET id (.../A2F84B1B5C451F593C1DF0A75B52D840/edit) with document.title 'RPT_OverwriteTarget'. A page-lifetime sentinel planted before the save (window.__qaSentinel18='scenario18-1784242393954') was STILL PRESENT after the 201, proving no page reload — the editor rebinds in place onto the overwritten object. Control: a subsequent real playwright-cli goto of the same object id returned sentinel=null, confirming the sentinel is genuinely reload-destroyed and its survival was meaningful. The overwrite REPLACES content but PRESERVES the target's name and object id; the source object remained intact under its own name (QA-BCDA8653-Category-Revenue, 4 rows).

## Correction to the scenario-19 note: [id^=mojoAlert] does NOT reliably return an empty array during Confirm Overwrite (returned 1 node on a repeat run). Locate the dialog only by exact Yes/No button text among div.mstrmojo-Button.mstrmojo-WebButton; treat class-based dialog probes as unusable in both directions.

```text
const yes=[...document.querySelectorAll('div.mstrmojo-Button.mstrmojo-WebButton')].filter(e=>e.textContent.trim()==='Yes' && e.getBoundingClientRect().height>0);
yes[0].setAttribute('data-qa','confirmYesBtn');
// then: playwright-cli click '[data-qa="confirmYesBtn"]'   (a selector click DOES actuate this dialog)
```

Evidence: scenario-18 (Library 26.08/11.6.0800), while the Confirm Overwrite dialog was visibly on screen: [class*=Alert]=0, [class*=Confirm]=0, [class*=mstrmojo-Dialog]=0 — BUT [id^=mojoAlert] returned 1 node, not the empty array recorded by scenario-19. The node was not further identified, so [id^=mojoAlert] must not be trusted either as a presence OR an absence signal for this dialog. What worked deterministically in both runs: filter div.mstrmojo-Button.mstrmojo-WebButton on exact trimmed text 'Yes'/'No' with getBoundingClientRect().height>0, tag with data-qa, then real-click the tag. Yes/No each resolved to exactly 1 visible node.

## Save As on a never-executed (Data Retrieval Paused, no instance data) report does NOT force-run it: the saveAs call reuses the existing excludeData=true design instance (reuseInstance:true) and the new copy opens equally paused, with no extra network calls beyond saveAs+library.

```text
playwright-cli network --clear; <Save As via .mstrmojo-SaveAsEditor okButton>; playwright-cli network --filter saveAs --request-headers  # x-mstr-ms-instance=<reused paused instance>; cross-check: performance.getEntriesByType('resource').filter(e=>/instances/.test(e.name)) -> the ONLY instance ref carries excludeData=true, proving no execution occurred at any point
```

Evidence: scenario-46, Library 26.08 (11.6.0800), tec-l-1183620. Save As on RPT_NeverExecuted (0AA61A0C0842FFB25AB32BA47DACE84D, a report created in Data Pause Mode and never executed) -> BCIN8324_S46_PausedCopy (99805D2363408322FA42D2B0998A5B06). Network burst = ONLY POST /api/model/reports/<srcId>/instances/saveAs => 201 (header x-mstr-ms-instance=12B8F7FDA94027CAFDA8D9919709DA5D, body reuseInstance:true) + POST /api/library => 204 x2 -- identical shape to the already-documented executed-source Save As contract, but here the reused instance was PROVEN never-executed via performance.getEntriesByType('resource'): the only prior instance-fetch for that same instance id was GET /api/dossiers/<srcId>/instances/12B8F7FD...?excludeData=true (the design-mode paused load, no data). The new copy's editor immediately shows BOTH 'Page-by (Data Retrieval Paused)' and 'Grid View (Data Retrieval Paused)' headings, unchanged after a 4s settle with zero further network activity.

## Report-editor session invalidation mid-edit causes a full-page redirect to the login screen with ZERO warning about unsaved changes; after re-authenticating (app auto-returns via a `?continue` redirect param to the exact editor URL), the editor reloads cleanly but any UNSAVED in-editor changes made before the session died are silently lost -- there is no draft/recovery mechanism.

```text
playwright-cli cookie-delete JSESSIONID; playwright-cli cookie-delete iSession; <trigger any authenticated action, e.g. File>Save As> -> app navigates to /MicroStrategyLibrary/auth/ui/loginPage; re-login lands back on <editorUrl>?continue with unsaved edits reverted to last-saved state
```

Evidence: In the report editor (QA-BCDA8653-Category-Revenue), added Customer to Rows (unsaved edit, Rows(2)). Deleted JSESSIONID+iSession cookies via playwright-cli cookie-delete (no reload). Clicked File > Save As -> the app made an underlying request that hit 401 and the ENTIRE SPA hard-navigated to /MicroStrategyLibrary/auth/ui/loginPage (full page replace, title 'Log in - Library'), with no prior warning dialog about unsaved changes. Re-authenticated as mstr1; the app redirected back to the exact editor URL with a '?continue' query param and rendered a fresh editor. However the Rows list had reverted to Rows(1)=Category only -- the unsaved 'Customer' addition from before the session was invalidated was gone. The editor itself was fully responsive post-redirect (File menu reopened, Save As dialog opened normally) -- not stuck/corrupted -- but the specific unsaved edit was silently discarded.

## Normal in-place File > Save (not Save As) on an executed report does NOT force a re-run and does NOT show the 'Data Retrieval Paused' placeholder -- the grid, instance id, and executed data stay unchanged through the save.

```text
playwright-cli click 'li.mnu-dSave'; playwright-cli fill 'textarea.mstrmojo-UserCommentDialog-input' '<comment>'; playwright-cli click '.mstrmojo-Button.okBtn'; assert network POST /api/model/reports/<id>/instances/save => 201; assert body.innerText excludes 'Data Retrieval Paused' immediately after
```

Evidence: On QA-BCDA8653-Category-Revenue (3EBE90B019489952A5DF3F82023037A8, Library 26.08/11.6.0800.00662, tec-l-1183620), executed the report (4 rows: Books $2,640,094 / Electronics $24,391,303 / Movies $4,098,943 / Music $3,893,367, instance 7C5DB194AF4854E663AFAFB80B6D242D), then performed File > Save (NOT Save As) via li.mnu-dSave -> User Comments dialog -> .mstrmojo-Button.okBtn. Network burst: POST /api/model/reports/<id>/instances/save => 201, followed by PUT /api/documents/<id>/instances/7C5DB194.../refresh => 204 and GET /api/dossiers/<id>/instances/7C5DB194...?includeTOC=true&resultFlag=1&checkPrompted=true => 200 -- all referencing the SAME instance id used before the save (no new instance created, no re-execution). Immediately after the 201 and again 5s later, the grid body.innerText contained no 'Data Retrieval Paused' text, no spinner, no mojoAlert, and the 4 rows/values were pixel-identical to the pre-save state. Confirms in-place Save is non-destructive to execution/paused state -- unlike a FRESH /edit navigation to the same object (documented separately), which always presentationally resets to 'Data Retrieval Paused' headings regardless of the retained instance.

## File > 'Save As...' actuates ONLY on a real mouse click at the EXACT center of the .mnu-saveAs row; an off-center click inside the same row registers hover (MenuItem-active) but silently no-ops, and the menu closes between bash calls so the whole sequence must be one call.

```text
playwright-cli mousemove 80 20; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 3; C=$(playwright-cli --raw eval '() => {const e=[...document.querySelectorAll(".mnu-saveAs")].filter(x=>x.offsetHeight>0)[0]; const r=e.getBoundingClientRect(); return Math.round(r.x+r.width/2)+" "+Math.round(r.y+r.height/2)}' | tail -1 | tr -d '"'); playwright-cli mousemove $C; sleep 2; playwright-cli mousedown; sleep 1; playwright-cli mouseup
```

Evidence: Library 26.08 report editor, cube - 4 (C4491E770B48C3C80672729985EB0CAA) at 1680x1050. Opening File (real mouse at 80,20) renders the menu; the Save As row is .mstrd-MenuItem.menuItem.mnu-saveAs at rect center (167,115), width 207, height 26. Real mouse at (117,114) -- inside that row's bbox and enough to add class 'mstrd-MenuItem-active' (hover registered) -- silently NO-OPed twice: dlg:false, menu stayed open. playwright-cli click '.mnu-saveAs' also failed (hung 'waiting 500ms'). What worked first try: real mouse at the row's EXACT computed CENTER (167,115) with a 2s dwell after mousemove, then mousedown/mouseup -> .mstrmojo-SaveAsEditor opened with nameInput pre-filled 'cube - 4'. Also: the File menu CLOSES between separate bash calls, so open-menu + read-coords + click must run in ONE call.

## File > Save As actuates via the stable data-feature-id + inner span[role=button], NOT the .mnu-saveAs row pixel-centre (which is dead padding); a stale ant-tooltip from the Resume button can also intercept menu clicks.

```text
# ONE bash call: open File menu, then click the inner span (pixel-centre recipe is unreliable)
playwright-cli mousemove 80 20; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 3
playwright-cli click '[data-feature-id="report-authoring-menubar-file-save-as"] span[role="button"]'
# If a menu click no-ops, check for an overlaying tooltip:
#   document.elementFromPoint(cx,cy)  -> '.ant-tooltip-inner' means a stale tooltip is swallowing it
#   clear it: playwright-cli mousemove 840 700; sleep 4  (assert document.querySelectorAll('.ant-tooltip').length===0)
```

Evidence: Library 26.08 (11.6.0800.00662) report editor at 1680x1050, 'Python query, year & cost' (5B5AA61D2241D115F3A969894BFB00B1). The documented 'real mouse at EXACT centre of .mnu-saveAs' recipe NO-OPed 3x in a row: the row rect is x=63 y=102 w=207 h=26 -> centre (167,115), and mousemove+dwell 2s+mousedown/mouseup there left dlg:false with the menu STILL open (row only gained mstrd-MenuItem-active = hover). Root cause found via document.elementFromPoint(167,115) -> it returned a `.ant-tooltip-inner` reading 'Resume Data Retrieval' -- a STALE antd tooltip left over from the earlier Resume-button click was floating over the menu row and swallowing the click. After parking the mouse at (840,700) for 4s the tooltip count went to 0 and elementFromPoint(167,115) correctly returned mnu-saveAs, yet the exact-centre pixel click STILL no-oped. Inspecting the row's outerHTML showed why: <li class='mstrd-MenuItem menuItem mnu-saveAs' role='menuitem' tabindex='-1' data-feature-id='report-authoring-menubar-file-save-as'><span class='span' role='button' tabindex='0'>Save As...</span></li> -- the actual actuating target is the INNER span (role=button, tabindex=0), whose rect centre is x=117 (width 54), NOT the 207px-wide li's centre x=167. The row 'centre' therefore lands in dead padding to the right of the span. A real playwright-cli click on '[data-feature-id="report-authoring-menubar-file-save-as"] span[role="button"]' opened .mstrmojo-SaveAsEditor FIRST TRY with nameInput pre-filled 'Python query, year & cost'. The File menu still closes between bash calls, so open-menu + click must stay in ONE call.

## Save As of a DRILL-OUT report diverges from the documented non-drilled burst: despite sending reuseInstance:true the client abandons the running instance and re-instantiates the newly-persisted object with excludeData=true, so the LIVE editor falls back to 'Data Retrieval Paused' - yet the saved copy itself stays executed and keeps the drilled state (proven via consumption view).

```text
playwright-cli network --clear; <click .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton>; playwright-cli network --filter '<newObjId>'
# non-drilled  => EMPTY (in-place rebind, grid data intact)
# drill-out    => POST /instances?newDocumentInstance=true&useDocumentInstance=true => 201  + GET /dossiers/<newId>/instances/<newInst>?...excludeData=true
# => judge 'stays executed' for a DRILLED copy via the consumption view (.../app/<proj>/<newObjId>, no /edit), NOT the live editor grid
```

Evidence: Scenario-59, Library 26.08 (11.6.0800.00662). Save As of a DRILLED (drill-out) report BCIN8324_S59_DrilledCopy (new obj 08802064964ED48A790116ABE26C53B8). Isolated with `playwright-cli network --clear` immediately before clicking .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton. The saveAs request DID carry the documented reuse contract: POST /api/model/reports/08802064964ED48A790116ABE26C53B8/instances/saveAs => 201 with header x-mstr-ms-instance: 3FEEB6F83443AC2B78C1AEA3B1412F0D and body {...,"reuseInstance":true}. BUT unlike the documented non-drilled burst (saveAs 201 + POST /api/library 204 x2, and `network --filter <newObjId>` EMPTY), the drilled burst CONTINUES: GET /api/objects/<newId>?type=3 => 200, then POST /api/model/reports/<newId>/instances?newDocumentInstance=true&isNewReport=false&useDocumentInstance=true => 201 (a BRAND NEW instance 74F25A42114FD25B940E64A8D5466FD3), then GET /api/dossiers/<newId>/instances/74F25A...?...&excludeData=true => 200 x2, then GET /api/model/reports/<newId>?showExpressionAs=tree => 200. Net effect in the LIVE editor (no navigation - sentinel window.__qaSentinel59 survived): the grid dropped from the executed 19 drilled rows to 'Grid View (Data Retrieval Paused)' / 'Page-by (Data Retrieval Paused)' + '1 Attribute, 1 Metric' with the Resume button back. IMPORTANT - this is NOT data loss: the saved object is correct and executed. Fresh consumption-view nav to .../app/<proj>/08802064964ED48A790116ABE26C53B8 rendered the DRILLED grid immediately (Order | Income Bracket, 19 rows 11373/26058/39352/..., '19 Rows, 1 Columns', no 'Data Retrieval Paused'), and the copy's REPORT FILTERS captured the drill origin: '{ Filter [AAA] AND Customer (in list Erika:Zuranski:1650) } AND Customer Age (in list 29)'.

## To prove a mstrmojo modal trigger is idempotent under rapid input, drive the burst as a tight SYNCHRONOUS dispatch loop inside ONE playwright-cli eval and assert dialogs==0 after each iteration -- the SaveAsEditor renders asynchronously, so this is a genuine race; separate bash calls cannot reproduce it because the File menu closes between them.

```text
// ONE bash call: open File via real mouse (80,20 down/up), then:
playwright-cli --raw eval '() => {
  const li=document.querySelector("[data-feature-id=\"report-authoring-menubar-file-save-as\"]");
  const sp=li.querySelector("span[role=\"button\"]");
  const r=sp.getBoundingClientRect();
  const cx=Math.round(r.x+r.width/2), cy=Math.round(r.y+r.height/2);
  // GATE: visibility+hit-test, NOT offsetHeight (mnu-saveAs stays offsetHeight>0 while CLOSED)
  if(!(getComputedStyle(li).visibility==="visible" && li.contains(document.elementFromPoint(cx,cy)))) return {ABORT:"menu not open"};
  const per=[];
  for(let i=0;i<5;i++){
    const opt={bubbles:true,cancelable:true,view:window,clientX:cx,clientY:cy,button:0};
    for(const t of ["pointerdown","mousedown","pointerup","mouseup","click"]){
      sp.dispatchEvent(new (t.startsWith("pointer")?PointerEvent:MouseEvent)(t,opt));
    }
    per.push(document.querySelectorAll(".mstrmojo-SaveAsEditor").length); // must be 0 each time = real race
  }
  return per;
}'
// then settle 6s and count containers (not just visible ones)
```

Evidence: Scenario-64, Library 26.08 (11.6.0800.00662), report editor QA-BCDA8653-Category-Revenue. To test modal-trigger idempotency the Save As trigger must fire 3-5x faster than the dialog renders, which is impossible across separate bash calls (the File menu closes between them). Established a 3-phase proof: (A) real playwright click on '[data-feature-id="report-authoring-menubar-file-save-as"] span[role="button"]' opened .mstrmojo-SaveAsEditor (count 1, nameInput pre-filled) -- proves the target actuates; (B) a SYNTHETIC in-page dispatch of pointerdown/mousedown/pointerup/mouseup/click on the same span ALSO opened the dialog, and critically returned dialogs=0 SYNCHRONOUSLY right after dispatch but 1 after a 4s settle -- proving the mstrmojo dialog renders ASYNCHRONOUSLY relative to the click handler; (C) therefore a tight synchronous for-loop of 5 dispatches genuinely races the render: all 5 fired in 49.2ms and document.querySelectorAll('.mstrmojo-SaveAsEditor').length was 0 after EVERY one of the 5 iterations, i.e. every click landed while zero dialogs existed. Settled result = exactly 1 .mstrmojo-SaveAsEditor container / 1 nameInput (idempotent, no stacking). Cancel left 0 dialogs + 0 visible curtains + 0 mojoAlerts; a subsequent normal single Save As reopened exactly 1 dialog.

## The report-editor confirm-to-save modal is .mstrmojo-ConfirmSave-Editor and is INVISIBLE to [role=dialog]/.mstrmojo-Dialog/[id^=mojoAlert]; its backdrop is the SECOND .mstrmojo-Editor-curtain node, not the first.

```text
const d=document.querySelector('.mstrmojo-ConfirmSave-Editor'); const visible = !!(d && d.offsetHeight>0 && getComputedStyle(d).visibility==='visible'); // buttons: .mstrmojo-ConfirmSave-Editor .mstrmojo-Button -> "Don't Save" | "Save" | "Cancel". Curtains: [...document.querySelectorAll('.mstrmojo-Editor-curtain')].map(c=>getComputedStyle(c).display) => ['none','block']
```

Evidence: In the 26.08 report editor, File > Close on a dirty report raises a blocking modal. Probing it with the usual dialog selectors returned NOTHING: [role=dialog], .mstrmojo-Dialog, .mstrd-Modal and [id^=mojoAlert] all matched 0 visible nodes, so an initial read wrongly concluded 'no prompt appeared'. A screenshot showed the modal WAS on screen. Walking up the DOM from the 'Do you want to save your report?' label (.mstrmojo-Label.messageTitle) found the real container: .mstrmojo-Editor.mstrmojo-ConfirmSave-Editor.modal (440x205) with .mstrmojo-Button children ['Don't Save','Save','Cancel']. Also: TWO .mstrmojo-Editor-curtain nodes exist; querySelector() returns the FIRST which is display:none even while the modal is up - the real backdrop is the SECOND (display:block, h=1050). Reading only the first curtain yields a false 'no modal' verdict.

## DEFECT: a successful Save As does NOT clear the report-editor dirty flag - closing immediately after Save As still raises the 'Do you want to save your report?' confirm-to-save modal (3/3). In-place File > Save on the same path DOES clear it, isolating the bug to the Save As commit path.

```text
// repro: open report /edit -> resume -> remove a chip (.object-card-item-unit .icon-clear.clear-icon) -> File > Save As -> commit (.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton) -> File > Close
// expected: no prompt (doc just persisted). actual: document.querySelector('.mstrmojo-ConfirmSave-Editor').offsetHeight === 205
// control: identical but File > Save (in-place) => .mstrmojo-ConfirmSave-Editor === null
```

Evidence: Controlled experiment on 11.6.0800.00662 (26.08), report QA-BCDA8653-Category-Revenue. Four conditions, identical fixture/editor/close path (File > Close via [data-feature-id=report-authoring-menubar-file-close] span[role=button]): (A) fresh open, NO resume, NO edit -> close => NO prompt. (B) fresh open + Resume only, no authoring edit -> close => PROMPT. (C) fresh open + Resume + chip-clear edit -> close => PROMPT (positive control, prompt mechanism proven real). (D) fresh open + Resume + chip-clear edit + Save As (POST .../instances/saveAs => 201, POST /api/library => 204 x2, URL+document.title switch to the NEW object) -> close with ZERO further changes => PROMPT STILL APPEARS. Reproduced 3/3 (BCIN8324_S65_DirtyFlagSaveAs, _r2, _r3 -> new oids 193AF3E7..., ED634D78..., F6A4E699...). DISCRIMINATOR: same preconditions but in-place File > Save (POST .../instances/save => 201 + /api/library 204 x2, User Comments .mstrmojo-UserCommentDialog .okBtn) -> close => NO PROMPT, closed straight to /app. So in-place Save clears the dirty flag; Save As does not.

## CONFIRMED (not a defect): a successful in-place File > Save DOES clear the report-editor dirty flag - closing immediately after raises no confirm-to-save prompt (2/2), which is the discriminating control proving the Save As dirty-flag defect is specific to the Save As commit path.

```text
// D: dirty -> in-place save -> close => no prompt
playwright-cli network --clear
// ONE bash call: open File (real mouse 80,20 down/up) then:
playwright-cli click '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]'
playwright-cli fill 'textarea.mstrmojo-UserCommentDialog-input' '<comment>'
playwright-cli click '.mstrmojo-Button.okBtn'   // TWO-CLICK commit - miss this and NOTHING saves
// GATE before judging the flag: assert POST /api/model/reports/<id>/instances/save => 201
// then File > Close => document.querySelector('.mstrmojo-ConfirmSave-Editor') === null
```

Evidence: Scenario-66 independent confirming run on 11.6.0800.00662 (26.08), report QA-BCDA8653-Category-Revenue (3EBE90B019489952A5DF3F82023037A8), isolated lane (60s passive sentinel poll proved no contention). Same 4-condition design as scenario-65, same close path ([data-feature-id=report-authoring-menubar-file-close] span[role=button]): (A) fresh open, no resume, no edit -> close => NO prompt (.mstrmojo-ConfirmSave-Editor === null, closed to /app) -- prompt is not unconditional. (B) fresh open + Resume ONLY, no authoring edit -> close => PROMPT (440x205, offsetHeight 205, visibility visible, opacity 1, msg 'Do you want to save your report?', buttons [Don't Save, Save, Cancel]) -- independently reproduces 'Resume alone marks the report dirty'. (C) Resume + verified chip-clear edit (chips [Category, Metric Names, Revenue] -> [Category], '4 Rows, 1 Columns' -> '4 Rows, 0 Columns') -> close WITHOUT saving => PROMPT (positive control, mechanism proven live in-session). (D) Resume + same chip-clear edit + in-place File > Save with the save ASSERTED on the wire (POST /api/model/reports/3EBE90B019489952A5DF3F82023037A8/instances/save => 201, then PUT .../instances/<inst>/refresh => 204 + POST /api/library => 204 x2) -> close with ZERO further changes => NO PROMPT, closed straight to /app. Reproduced a SECOND cycle (re-add Revenue via dblclick -> File > Save -> save => 201 -> close) => NO PROMPT again. 2/2 no-prompt after a confirmed in-place save. Save proven real, not a no-op: reopening after cycle 1 showed the persisted chips [Category].

## File > Save actuates via [data-feature-id='report-authoring-menubar-file-save'] span[role=button] (the stable id + inner span), mirroring the Save As pattern - preferable to the li.mnu-dSave row click; and the User Comments commit button is invisible to querySelectorAll('button').

```text
# ONE bash call (File menu closes between bash calls):
playwright-cli mousemove 80 20; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 3
playwright-cli click '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]'
# alt opener on an already-saved report: the TOOLBAR Save span.save-btn (real-pointer mousedown/mouseup)
#   also opens the 'User Comments' modal committed via .okBtn (distinct from the Save-As dialog's .okButton)
# open-gate (NOT offsetHeight): li.contains(document.elementFromPoint(cx,cy))
# commit button is an mstrmojo widget, not a native <button>:
#   document.querySelectorAll('button') text-filtered => []   |   .mstrmojo-Button.okBtn => 1
```

Evidence: Scenario-66, Library 26.08 (11.6.0800.00662) report editor at 1680x1050. The documented in-place-save recipe uses 'playwright-cli click li.mnu-dSave'. Probing the open File menu showed the same inner-span structure already documented for Save As: the row is li.mnu-dSave[data-feature-id='report-authoring-menubar-file-save'] (rect x=90 y=81 w=27 h=15) wrapping a span[role=button] which is the real actuating target; document.elementFromPoint at the span centre (103,88) returned the span and li.contains(hit)===true. A real playwright click on '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]' opened the User Comments dialog FIRST TRY on both save cycles. Also confirmed the open-gate trap: filtering .mstrd-MenuItem by offsetHeight>0 returns View/Help rows that are NOT in the open menu (mnu-* nodes never unmount), so offsetHeight is not an open-gate - li.contains(document.elementFromPoint(cx,cy)) is. And the mstrmojo widget trap: with the User Comments dialog up, document.querySelectorAll('button') filtered on /save|ok/i returned 0 while .mstrmojo-Button.okBtn returned 1 (textContent 'Save', offsetHeight 32).
## When the File > Save menu-item click no-ops in the report editor, fall back to the TOOLBAR Save span.save-btn driven by real pointer mousedown/mouseup -- it opens the same User Comments dialog and commits identically (POST /instances/save => 201).

```text
# fallback when '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]' no-ops:
C=$(playwright-cli --raw eval '() => {const b=document.querySelector("span.save-btn"); const r=b.getBoundingClientRect(); return Math.round(r.x+r.width/2)+" "+Math.round(r.y+r.height/2);}' | tail -1 | tr -d '"')
playwright-cli mousemove $C; sleep 2; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 6
# => textarea.mstrmojo-UserCommentDialog-input (1) + .mstrmojo-Button.okBtn (1)
playwright-cli fill 'textarea.mstrmojo-UserCommentDialog-input' '<comment>'
playwright-cli click '.mstrmojo-Button.okBtn'   # TWO-CLICK commit
# GATE: playwright-cli network --filter instances => POST .../instances/save => 201
```

Evidence: On RPT_HierQuarterRegionEmployee (2C5107583948C448AA3361B5E75616E9) at /K53--K46/edit, 1680x1050. The documented File-menu recipe -- real mouse (80,20) down/up to open File, then playwright-cli click '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]' -- NO-OPed: the click printed 'waiting 500ms', no User Comments dialog appeared (commentDlg 0, okBtn 0, saveAsDlg 0) and `network --filter instances` was EMPTY, i.e. zero save request fired. An immediately preceding gate probe in a SEPARATE bash call had reported the row healthy (visibility 'visible', li.contains(elementFromPoint(102,88)) true, innerText '保存'), so the gate passed and the click still did nothing -- the menu closes between bash calls, and folding open+click into ONE call did not rescue it either. The toolbar Save span worked FIRST TRY on both save cycles.
## Report User-Comment persists to the Change Journal only when the save carries a real object-definition edit; a Resume-Data-Retrieval-only 'dirty' save writes a Change row but drops the typed comment (comments column empty).

```text
// resume-only dirty save -> Change row but comments=''; edit-bearing save (remove Cost chip) -> comment lands verbatim. Journal read: document.getElementById('changeJournal').contentDocument.querySelectorAll('.ag-center-cols-container .ag-row .ag-cell[col-id=comments]')
```

Evidence: On report R01 (DB49F905974DC4FC08323E924D245206), two in-place File>Save commits whose ONLY change was clicking Resume Data Retrieval each produced a Change Journal 'Change' row (POST /instances/save => 201) but with an EMPTY comments column, even though a descriptive comment was typed via REAL keyboard into textarea.mstrmojo-UserCommentDialog-input and its .value was verified non-empty (activeElement===textarea) right before committing via a real-mouse click on .mstrmojo-Button.okBtn. Journal rows at 10:19:00 AM and 10:22:46 AM both showed comments=''. A THIRD save on the SAME report/session, identical typing+commit path, but preceded by a genuine object-definition edit (removed the Cost metric chip), persisted the comment VERBATIM: journal row 10:27:13 AM comments='BCED-5432 scenario-09: removed Cost metric, authored save 20260725T022702Z'.
## With the User Comments application setting OFF (default), an in-place report Save skips the User Comments dialog entirely and commits directly (POST /instances/save => 201) - confirming the setting gates the dialog. This is the negative/default-off control for the dialog documented as appearing when the setting is ON.

```text
playwright-cli mousemove <save-btn-cx> <save-btn-cy>; mousedown; mouseup; sleep 6; document.querySelectorAll('textarea.mstrmojo-UserCommentDialog-input').length === 0 && requests show POST /instances/save => 201
```

Evidence: On report R01 (DB49F905974DC4FC08323E924D245206) with the application-level 'User Comments' setting at its default OFF, made a genuine object edit (removed the Revenue metric chip, chips Year/Metric Names/Revenue -> Year) then clicked the toolbar Save (span.save-btn via real-pointer mousedown/mouseup). NO User Comments dialog appeared: textarea.mstrmojo-UserCommentDialog-input=0, [class*=UserCommentDialog]=0, .mstrmojo-Button.okBtn=0, .mstrmojo-SaveAsEditor=0, [id^=mojoAlert]=0. The save committed DIRECTLY: network request 355 POST /api/model/reports/<id>/instances/save => 201, followed by PUT .../refresh => 204 and GET /dossiers/<id>/instances/<inst>?resultFlag=1 => 200. Same object, same run had shown the dialog when the setting was effectively ON (scenario-09).
## Library report Authoring save-time object description is Save As descInput plus Confirm Overwrite Yes; persist is POST /instances/saveAs with description in the body.

```text
playwright-cli fill 'textarea.mstrmojo-SaveAsEditor-descInput' 'an earlier run authoring save-time'; playwright-cli click '.mstrmojo-Button.okButton'; /* Confirm Overwrite */ const yes=[...document.querySelectorAll('div.mstrmojo-Button.mstrmojo-WebButton')].find(e=>e.textContent.trim()==='Yes' && e.getBoundingClientRect().height>0); yes.setAttribute('data-qa','confirmYesBtn'); playwright-cli click '[data-qa=confirmYesBtn]'; // oracle: page.on requestfinished POST .../instances/saveAs overwrite:true description => 201
```

Evidence: CubeReport /K53--K46/edit File>Save As opened .mstrmojo-SaveAsEditor with name CubeReport, saveIn report, empty textarea.mstrmojo-SaveAsEditor-descInput. Fill an earlier run authoring save-time then .okButton posted overwrite:false saveAs 400; Confirm Overwrite Yes posted overwrite:true description an earlier run authoring save-time => 201; oid stayed 0368EE7E4A40D6122366C5B0B6A5025A.
## The Freeform SQL SQL Editor (Create New > Freeform SQL Report, URL ?isFfsql=true, chrome .fsre-toolbar) has no File menubar — only Help. Save is the left toolbar span.single-icon-common-save-normal (tooltip Save); the next icon is Save and Open Report (.single-icon-objects-ffsql-report-dark). Both stay .disabled until every Mapping row has a named object. Clicking Save on an unsaved FFSQL still opens the legacy mstrmojo-SaveAsEditor (Name input.mstrmojo-SaveAsEditor-nameInput, Save in .mstrmojo-DropDownButton, commit .okButton). After a successful Save As the SQL-editor title becomes RPT_Ffsql_001(Editing) and Save disables, but location.href can keep the original isNew GUID; the persisted oid is the Browse Folders Open overlay href (here E023DE9E0F41F7072038AC8F3C7E8E76, not 05B202B9999F4C1AB960DA6208CADF3D). From the grid report editor, reopen SQL via [data-feature-id=report-authoring-toolbar-edit-sql] aria-label='Edit Freeform SQL' (a File-menu curtain intercepts playwright-cli click; JS .click() after dismissing .mstrd-DossierViewCurtain works).

```text
playwright-cli click '.single-icon-common-save-normal'
# dialog: input.mstrmojo-SaveAsEditor-nameInput + Save-in dropdown + .okButton
# persisted oid: a[aria-label="Open RPT_Ffsql_001"] href /app/<proj>/<oid>
# reopen SQL from grid editor:
document.querySelector('[data-feature-id="report-authoring-toolbar-edit-sql"]').click()
```

Evidence: an earlier run Stage 5 RPT_Ffsql_001 on tec-l-1183620 Library FFSQL editor; screenshots 004-ffsql-editor-open.png 014-save-dialog.png 016-after-save.png 022-live-sql-editor.png
## After native-fill of Name=RPT_MultiQual_001, double-clicking the Save-in folder an earlier run (to enter it) copied a sibling object name into the Name field (RPT_ReportShortcutSrc_001) via OBList type-ahead, even though Ctrl+A was never used. Re-fill Name and re-assert Save in === an earlier run immediately before .okButton. Committing without the re-fill would overwrite the sibling fixture.

```text
playwright-cli fill '.mstrmojo-SaveAsEditor-nameInput' 'RPT_MultiQual_001'
# after dblclick target folder:
playwright-cli fill '.mstrmojo-SaveAsEditor-nameInput' 'RPT_MultiQual_001'
# assert name AND saveIn leaves ['Save in:','an earlier run'] THEN .okButton
```

Evidence: an earlier run object unit RPT_MultiQual_001; screenshots 018-save-in-an earlier run.png 019-after-dblclick-folder.png 020-name-and-save-in-assert.png
## After filling input.mstrmojo-SaveAsEditor-nameInput with a new name, double-clicking a destination folder that already contains a prefix-similar sibling (RPT_MultiQual_001 in an earlier run) replaces the Name field with that sibling via OBList type-ahead. Re-fill the unique name and re-assert Save in immediately before .okButton or the save overwrites the sibling.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'RPT_TemplateSource_001'
# after dblclick destination folder:
playwright-cli --raw eval '() => document.querySelector(".mstrmojo-SaveAsEditor-nameInput").value'
# may now be 'RPT_MultiQual_001'
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'RPT_TemplateSource_001'
# assert name AND saveIn, then click .okButton
```

Evidence: an earlier run RPT_TemplateSource_001 Stage 5 on tec-l-1183620
## A Report Filter card with aria-label ending ', incomplete qualification' blocks File/toolbar Save. The product raises a full-viewport .ReactModal__Overlay.mstr-rc-dialog-curtain titled 'Notification Filters Are Not Completed' / 'There are incomplete filters on Filter panel. Please fill them out before moving forward.' with a primary OK. While it is up, document.elementFromPoint on File and span.save-btn.save-btn-main returns the overlay, so both Save As recipes silently no-op. Clicking the incomplete PMT_Object_001 card itself cleared the incomplete flag (aria became 'Shortcut to a Prompt' without incomplete; class flipped to predicate-type-predicate_filter_qualification) without opening a popover. Dismiss OK, then confirm zero .filter-expression-predicate aria-labels contain incomplete before retrying Save.

```text
const incomplete=[...document.querySelectorAll('.filter-expression-predicate')].filter(e=>/incomplete/i.test(e.getAttribute('aria-label')||''));
# overlay: .ReactModal__Overlay.mstr-rc-dialog-curtain innerText includes 'Filters Are Not Completed'
# dismiss: click the visible primary button whose text is 'OK'
# then click the incomplete card; re-read aria-label until it no longer contains 'incomplete'
# only then File/toolbar Save
```

Evidence: an earlier run object unit RPT_MixedPred_001; screenshot 027-overlay-blocking.png. File at (80,20) hit ReactModal__Overlay; toolbar Save no-opped until OK.
## After a duplicate-name Save as a Filter warning is dismissed, the original Save Filter dialog stays open with name and Save in retained; Cancel it, do not retry.

```text
const vis=el=>{const r=el.getBoundingClientRect(); return r.width>0&&r.height>0;};
const d=document.querySelector('.mstrmojo-SaveAsEditor');
const leaf=[...d.querySelectorAll('.mstrmojo-Button-text')].find(e=>e.textContent.trim()==='Cancel' && vis(e));
(leaf.closest('.mstrmojo-Button')||leaf).setAttribute('data-qa-cancel','1');
// playwright-cli click '[data-qa-cancel="1"]'
// do NOT fill a new name and re-Save
```

Evidence: After OK on the Application Error duplicate-name popup, .mstrmojo-SaveAsEditor stayed open with Name=Dup Filter 001 and Save in=FLD_DupName_001. Warning overlay gone. Did not retry; Cancel via .mstrmojo-Button-text Cancel closed it. CS-3 folder still had exactly one Dup Filter 001 / Filter. Screenshots 015-after-dismiss-warning.png 016-after-cancel-save-dialog.png 017-cs3-folder-after-dup-save.png.
## Library report FILTER qualification overflow 'Save as a Filter' opens the same mstrmojo SaveAsEditor as File>Save As, not [role=dialog]. Cancel has no .cancelButton class — locate it by exact leaf text Cancel on .mstrmojo-Button.

```text
const d=document.querySelector('.mstrmojo-SaveAsEditor');
// [role=dialog] === 0 while d.offsetHeight>0
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'Cancel_SaveFilter_s02'
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const leaf=[...d.querySelectorAll('.mstrmojo-Button')].find(e=>e.textContent.trim()==='Cancel'&&vis(e));
leaf.setAttribute('data-qa-cancel','1');
// playwright-cli click '[data-qa-cancel="1"]'
// NOT .cancelButton (null) and NOT d.querySelectorAll('button') ([])
```

Evidence: an earlier run scenario-02 Library report authoring on tec-l-1183620; screenshots 007-save-as-filter-dialog.png 008-name-filled-before-cancel.png. Object Category overflow Save as a Filter opened .mstrmojo-SaveAsEditor titled Save Filter. [role=dialog] count 0. Name input.mstrmojo-SaveAsEditor-nameInput prefills New Filter. native button count 0. Cancel is .mstrmojo-Button.mstrmojo-WebButton leaf text Cancel; .cancelButton is absent. Save is .okButton.
## File > Save on an unsaved template-created report is Save As (name New Report), not the two-click User Comments path.

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file-save] span[role=button]'; // expect .mstrmojo-SaveAsEditor name New Report; fill unique name; assert Save in; click .okButton. Do NOT treat missing .okBtn as a failed save.
```

Evidence: File > Save on an unsaved template-created report (URL .../edit?isNew=true, title still the template name) opened .mstrmojo-SaveAsEditor titled Save Report with nameInput New Report and Save in Shared Reports. No User Comments textarea.okBtn. Filling a unique name (RPT_s30a_fromTpl) and retargeting FLD_Dest_001 created a new oid 5ADEFB9DA049C0E9692133BD70FB93B4.
## After dismissing the duplicate-name warning, Save Filter stays open with name and Save in retained; replace-shortcut stays hidden. Cancel it; do not retry. FLT_Dup_001 is not replaced.

```text
const vis=el=>{const r=el.getBoundingClientRect(); return r.width>0&&r.height>0;};
const d=document.querySelector('.mstrmojo-SaveAsEditor');
const leaf=[...d.querySelectorAll('.mstrmojo-Button-text')].find(e=>e.textContent.trim()==='Cancel' && vis(e));
(leaf.closest('.mstrmojo-Button')||leaf).setAttribute('data-qa-cancel','1');
// playwright-cli click '[data-qa-cancel="1"]'
// do NOT fill a new name and re-Save
```

Evidence: After OK on the Application Error popup, .mstrmojo-SaveAsEditor stayed open with Name=Dup Filter 001 and Save in=FLD_DupName_001. .mstrmojo-replaceFilter-checkbox wrap remained display:none. Confirm Overwrite Yes count 0. Cancel via .mstrmojo-Button-text Cancel closed it. CS-3 re-enter of folder/0729204EB74ADB1EF7E8CF93849162BE listed exactly one Dup Filter 001 / Filter. Screenshots 012-after-dismiss-warning.png 013-after-cancel-save-dialog.png 014-cs3-folder-after-dup-save.png.
## Native fill of Save Filter User Comments textarea does not update the mstrmojo TextArea widget value; set widget.value before .okButton.

```text
playwright-cli fill '.mstrmojo-SaveAsEditor-userCommentGroup textarea' 'ユーザーコメント_s53'
const ed=[...Object.values(mstrmojo.all)].find(w=>w&&w.scriptClass==='mstrmojo.vi.ui.editors.SaveAsEditorForLibAuthoring');
const inp=ed.userCommentGroup.userCommentInput;
inp.set('value', 'ユーザーコメント_s53');
// oracle: inp.value===dom textarea.value before .okButton
```

Evidence: After unhiding User Comments, playwright-cli fill '.mstrmojo-SaveAsEditor-userCommentGroup textarea' 'ユーザーコメント_s53' set the DOM textarea.value but SaveAsEditorForLibAuthoring.userCommentGroup.userCommentInput.value stayed ''. filter/saveAs would have omitted comments. inp.set('value', text) synced the widget; the subsequent POST body included userComments.
## Save as a Filter chrome includes User Comments (.mstrmojo-SaveAsEditor-userCommentGroup) but it is display:none while allowUserComment is false.

```text
const ed=[...Object.values(mstrmojo.all)].find(w=>w&&w.scriptClass==='mstrmojo.vi.ui.editors.SaveAsEditorForLibAuthoring');
// allowUserComment false => TABLE.mstrmojo-SaveAsEditor-userCommentGroup display:none
ed.set('allowUserComment', true);
ed.userCommentGroup.set('visible', true);
document.getElementById(ed.userCommentGroup.id).style.display='block';
// then fill '.mstrmojo-SaveAsEditor-userCommentGroup textarea'
```

Evidence: RPT_MultiQual_001 Object Category Save as a Filter opened .mstrmojo-SaveAsEditor titled Save Filter. TABLE.mstrmojo-SaveAsEditor-userCommentGroup (alias userCommentGroup) exists with label User Comments and textarea placeholder Optional description of changes, but computed display:none because SaveAsEditorForLibAuthoring.allowUserComment===false (application setting default OFF). Description textarea.mstrmojo-SaveAsEditor-descInput is also display:none. After ed.set('allowUserComment', true) and grp.set('visible', true) plus el.style.display='block', the User Comments textarea became vis 420x71.
## File > Save As opens reliably via File feature-id click then JS click of the visible inner Save As span; do not File-click twice and do not playwright-cli click the span after the menu has closed.

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; sleep 1; playwright-cli --raw eval '() => { const li=document.querySelector("[data-feature-id=report-authoring-menubar-file-save-as]"); const sp=li.querySelector("span[role=button]"); if(getComputedStyle(li).visibility!=="visible") return {clicked:false}; sp.click(); return {clicked:true}; }'
```

Evidence: On RPT_MultiQual_001 /edit, playwright-cli click of [data-feature-id=report-authoring-menubar-file] opened File. Immediate JS click of the visible [data-feature-id=report-authoring-menubar-file-save-as] span[role=button] opened .mstrmojo-SaveAsEditor with nameInput RPT_MultiQual_001. A later playwright-cli click of the same span timed out as not visible once the menu closed; a second File click toggled the menu shut so real-pointer at 117,114 hit REPORT OBJECTS.
## File > Close > Don't Save after seamless Edit with current selections drops editor-only sort changes and returns consumption to the pre-edit instance without persisting Delta XML.

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; then JS click visible [data-feature-id=report-authoring-menubar-file-close] span[role=button]; tag .mstrmojo-ConfirmSave-Editor .mstrmojo-Button text Don't Save (class nosave) and click. NEVER the hot Save button. Oracle: no POST .../instances/save or saveAs; consumption Cost order matches pre-edit baseline.
```

Evidence: On RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD, Edit with current selections then Cost Sort Ascending (Computers $394,836 first) then File > Close > Don't Save (.mstrmojo-ConfirmSave-Editor). Consumption returned to Cost desc Cameras $1,021,946 first matching the pre-edit baseline; Last Updated stayed 09/10/2026 7:46:02 PM. In-page persist log had only POST /api/dossierPersonalView 200 from Add to Library; zero /instances/save or saveAs.
## Library report Save and View is the toolbar save-btn-arrow menu item, not a File menu row; prompted reports then show PromptOptionEditor.

```text
playwright-cli click '.save-btn.save-btn-arrow'; playwright-cli click '.save-btn-menu-item:has-text("Save and View")'; // dialog .mstrmojo-PromptOptionEditor-Editor; commit .mstrmojo-Button.hot text Save
```

Evidence: RPT_NormalObjectPrompt 0C8EF0EE... /edit. File menu items are New Report, Save, Save As..., Export*, Set as Template, Report Properties, Close — no Save and View. Toolbar split: span.save-btn.save-btn-main aria Save (data-feature-id=report-authoring-toolbar-save) plus span.save-btn.save-btn-arrow aria Save and View aria-haspopup=menu. Clicking the arrow opens .save-btn-menu with .save-btn-menu-item Save and Save and View. Choosing Save and View opened .mstrmojo-PromptOptionEditor-Editor (Keep this object prompted checked; radio and use the current answers as the default selected). Commit is the hot .mstrmojo-Button text Save inside that editor, not File .okBtn. After Save, URL dropped /edit to /K53--K46 consumption, POST instances/save 201 then a new dossier instance (editor instance not reused).
## Prompted-report in-place File > Save opens Prompt options (.mstrmojo-PromptOptionEditor-Editor), not User Comments .okBtn; commit is the dialog's hot Save button.

```text
const dlg=document.querySelector('.mstrmojo-PromptOptionEditor-Editor'); [...dlg.querySelectorAll('.mstrmojo-Button')].find(e=>e.innerText.trim()==='Save'); // class hot, not okBtn
```

Evidence: On prompted Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD after File/toolbar Save, .mstrmojo-UserCommentDialog and .okBtn were absent. A full-viewport .mstrmojo-Editor-curtain (z=9) covered toolbar Save. Visible dialog was .mstrmojo-PromptOptionEditor-Editor titled Prompt options with Keep this object prompted, and use the current answers as the default (selected), and discard the current answers, Don't ask me again, Cancel, Save. Commit button class mstrmojo-Button mstrmojo-WebButton hot, not okBtn. Clicking that Save POSTed /api/model/reports/0C8EF0EE.../instances/save.
## Parallel Save-over of a shared Library report copy fails with I-Server metadata-changed 500; do not retry-fight — sibling lanes already mutated the definition.

```text
POST .../api/model/reports/<oid>/instances/save => 500 plus .mstr-rc-dialog.report-error-popup Show Details: Cannot save ... because it has been changed in the Metadata. Stop; mark blocked for contention.
```

Evidence: Lane qa-an earlier run-w3 File>Save Prompt-options commit POSTed /api/model/reports/0C8EF0EE9F4988A505BC08B2A2E1D2DD/instances/save => 500. React modal .mstr-rc-dialog.report-error-popup: Intelligence Server Gateway Error: (Cannot save, move or copy this Report Definition object 'RPT_NormalObjectPrompt' with ID '0C8EF0EE9F4988A505BC08B2A2E1D2DD' because it has been changed in the Metadata.). After File>Close, consumption headers were Region/Subcategory/Cost (this lane had not replaced the row prompt; CS-5 editor had Category/Subcategory). Last Updated 09/14/2026 10:22:51 AM. Country USA qualification was not in consumption FilterSummaryBar.
## Original oid leftover consumption and paused /edit can disagree after Save As: leftover may keep an unsaved Country USA instance, while a later navbar-authoring-enter can show derived metrics created on the live instance before Save As.

```text
Leftover consumption: .mstrd-FilterSummaryBar includes 'Country (in list USA)'. Paused /edit FILTER .filter-expression-predicate cards = Region Filter only. navbar-authoring-enter REPORT OBJECTS may list DM_Profit after metric Save + File > Save As even when File > Save was never clicked on the original oid.
```

Evidence: After File > Save As of Country USA/Canada copies without File > Save on 0C8EF0EE9F4988A505BC08B2A2E1D2DD, leftover My Library consumption of original still showed REPORT FILTERS Region Northeast AND Country (in list USA). A later paused /edit of the same oid (resume present) showed only Region Filter shortcut. navbar-authoring-enter after creating DM_Profit then Save As to E8F605518B4CBB634C05668658B88088 listed REPORT OBJECTS Region, object prompt, Cost, DM_Profit, Revenue and EDITOR Metrics Cost + DM_Profit while leftover consumption of original still had no DM_Profit column.
## A leftover original consumption instance can keep an unsaved Country USA filter while a later fresh search-open of the same oid shows DM_Profit from a sibling Save As arm and no Country USA.

```text
/* leftover instance: Country USA, no DM_Profit; fresh 0C8EF0EE /K53--K46: Country USA false, cells include DM_Profit 1,053,305 */
```

Evidence: Fresh Global Search open of original 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption /K53--K46 (not Tutorial 3F1269F1): FilterSummaryBar REPORT FILTERS Region Northeast only, Country USA absent; grid rows Cost Northeast $4,909,404 and DM_Profit Northeast 1,053,305; Last Updated 09/14/2026 11:02:57 AM. Authoring leftover leftover of the same oid had Country (in list USA) and no DM_Profit column. My Library (1) search row href still 0C8EF0EE. Did not File > Save.
## A confirmed Save-As overwrite of RPT_OverwriteTarget keeps the target oid, rebinds in place (sentinel survives), and replaces the pre-overwrite unprompted Category/Revenue grid with the source instance definition.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'RPT_OverwriteTarget'; assert saveIn ['Save in:','an earlier run']; click .mstrmojo-Button.okButton; tag Yes among div.mstrmojo-Button.mstrmojo-WebButton; click [data-qa=confirmYesBtn]; expect oid 6B1CA811 and sentinel still set
```

Evidence: File > Save As name RPT_OverwriteTarget Save in an earlier run .okButton. Confirm Overwrite Yes/No: The New Report "RPT_OverwriteTarget" already exists. Do you want to replace the existing one? POST .../0C8EF0EE.../instances/saveAs 400 then after Yes 201. URL rebound to .../6B1CA811104D225DADE4F0B1D8C40C7E/edit title RPT_OverwriteTarget. window.__qaSentinel40 s40-1789356230251 survived. Pre-overwrite consumption Category 6+Revenue Books $2,640,094 FILTERS 0 gone; fresh target consumption re-prompts Selected Category / Region Northeast then Region Cost DM_Profit.
## Sibling lanes already persisted DM_Profit, Region on rows, and Dark Grid onto shared RPT_NormalObjectPrompt 0C8EF0EE; a confirmed overwrite copies that contaminated definition onto RPT_OverwriteTarget so an arm cannot attest 'shows only that named manipulation'.

```text
If original leftover/paused /edit already lists DM_Profit and Region, mark remaining overwrite-isolation arms blocked rather than File > Save onto 0C8EF0EE or Tutorial sources.
```

Evidence: Pre-edit original 0C8EF0EE consumption already Region/Cost/DM_Profit Northeast $7,253,683 / 1,300,732 Last Updated 09/14/2026 10:52:12 AM. Paused /edit REPORT OBJECTS All Region object prompt Cost DM_Profit Revenue; THEMES This Report Dark Grid. After overwrite, fresh 6B1CA811 consumption matches that contaminated shape (re-prompt Category+Northeast then same grid). Original Last Updated stayed 10:52:12 AM. My Library still lists RPT_NormalObjectPrompt href 0C8EF0EE and RPT_OverwriteTarget href 6B1CA811 separately.
## Plain-edit File > Save on this unprompted Save As copy commits instances/save 201 without User Comments .okBtn and does not send detach or shortcut cleanup.

```text
playwright-cli --raw eval '() => { const file=document.querySelector("[data-feature-id=report-authoring-menubar-file]"); file.click(); const li=document.querySelector("[data-feature-id=report-authoring-menubar-file-save]"); const sp=li.querySelector("span[role=button]"); if (getComputedStyle(li).visibility!=="visible") return {clicked:false}; sp.click(); return {clicked:true}; }'
# gate: POST /api/model/reports/8737134C9949032C8EEDDB9BB4D7DAC3/instances/save => 201; if textarea.mstrmojo-UserCommentDialog-input and .okBtn are 0, that is comments-OFF direct commit, not a missed two-click
```

Evidence: Append /edit of RPT_FlatGrid 8737134C9949032C8EEDDB9BB4D7DAC3: POST instances?newDocumentInstance=true 201, GET excludeData=true 200, span.single-icon-library-resume, zero PUT renderMode. After DM_Profit, one-eval File then [data-feature-id=report-authoring-menubar-file-save] span[role=button] POSTed .../8737134C.../instances/save 201 then POST /api/library 204 x2. No .mstrmojo-UserCommentDialog / .okBtn (comments OFF). Zero detach/231, zero saveAs, zero requests to source 29524188 or Tutorial 3F1269F1.
## Re-Prompt after seamless Edit can invalidate the modeling instance so File > Save As 400s; recover with a fresh consumption instance and Save As without Re-Prompt.

```text
/* do not Re-Prompt before Save As on this unprompted fixture */
playwright-cli tab-new '.../<oid>'; /* consumption */
/* hover caret, click .mstrd-EditItemContainer */
/* File > Save As .okButton immediately */
```

Evidence: After seamless Edit (instance 9EA8FC82 renderMode 204) then Re-Prompt POST 200 (also 6C69F040), File > Save As POST .../instances/saveAs => 400 Alert: X-MSTR-MS-Instance '3A76D1BA27477D64ACEA62B883DA1A94' is invalid. Retry after dismiss still 400. Recovery: tab-new consumption URL (no /edit), Edit with current selections (new instance 56611723 renderMode 204), File > Save As immediately without Re-Prompt => 201 new oid 1C377B245C462BF0FCBF79BED076E574.
## Prompted Pause-then-save commits instances/save 201 on the same live instance with only promptOptions in the body; it does not emit a detach/231 URL, and fresh consumption still shows the new Country USA filter.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-pause]'; /* resume present, Data Retrieval Paused */ playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; /* JS click visible [data-feature-id=report-authoring-menubar-file-save] span[role=button] */ /* .mstrmojo-PromptOptionEditor-Editor hot Save */ playwright-cli network --filter instances/save --request-body /* => 201 promptOptions only; zero detach/231 */
```

Evidence: Pause-then-File>Save on Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD (live seamless instance 9E802402864F3E2E872376A0DBBB86E8, Data Retrieval Paused). PromptOptionEditor hot Save POSTed /api/model/reports/0C8EF0EE.../instances/save => 201 with body {promptOptions:{saveAsFilterWithPrompts:true,saveAsTemplateWithPrompts:true,saveAsWithAnswers:true}}. Burst then PUT .../instances/9E802402.../refresh => 204 and GET .../dossiers/.../instances/9E802402...?includeShortcutInfo=true&resultFlag=1 => 200. Zero detach/231 URLs, zero saveAs, zero requests to source 3F1269F1. Fresh search-open consumption FilterSummaryBar: Country (in list USA) AND Region Northeast; Last Updated 09/14/2026 12:50:52 PM.
## Pause does not change the prompted-report File>Save commit: it is still Prompt options hot Save, not User Comments .okBtn.

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; /* JS click visible file-save span[role=button] */ const dlg=document.querySelector('.mstrmojo-PromptOptionEditor-Editor'); [...dlg.querySelectorAll('.mstrmojo-Button')].find(e=>e.innerText.trim()==='Save'); // class hot, not okBtn
```

Evidence: On paused live editor of prompted copy 0C8EF0EE (resume present, Data Retrieval Paused, Country USA card visible), File then [data-feature-id=report-authoring-menubar-file-save] span[role=button] opened .mstrmojo-PromptOptionEditor-Editor titled Prompt options (Keep this object prompted; and use the current answers as the default). User Comments textarea and .okBtn were absent. Commit was the hot .mstrmojo-Button text Save. Dialog closed after click; still on /K53--K46/edit of 0C8EF0EE.
## PromptOptionEditor radios have no aria-checked; the selected radio is the .item that carries class selected.

```text
const dlg=document.querySelector('.mstrmojo-PromptOptionEditor-Editor');
[...dlg.querySelectorAll('.item')].map(e=>({t:e.textContent.trim(), selected:/selected/.test(e.className), aria:e.getAttribute('aria-checked')}));
// click the discard .item then [...dlg.querySelectorAll('.mstrmojo-Button')].find(e=>e.innerText.trim()==='Save' && /hot/.test(e.className))
```

Evidence: Prompted-report in-place File>Save opened .mstrmojo-PromptOptionEditor-Editor. The two radios were .item nodes whose selected state is class 'item selected' with getAttribute('aria-checked')===null. Clicking 'and discard the current answers' flipped class selected onto that row and off the default 'and use the current answers as the default'. Keep this object prompted stayed aria-checked true. Commit was .mstrmojo-Button.hot text Save.
## Library report Max rows 10 is Report Properties > Advanced Properties search limit > Results Set Row Limit, not FILTER Report Limits and not Calculation.

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; JS click visible report-properties span; click Advanced Properties [role=tab]; fill Search 'limit'; click .mstr-PropertyGrid-row Results Set Row Limit value cell; fill .ant-input-number-input '10'; click .mstr-PropertyValueInputNumber-dropdown item Set to "10"; click .mstr-report-properties-footer-button Done
```

Evidence: Library report editor File > Report Properties .ant-modal.report-props-modal Advanced Properties search 'limit' listed Governing Intermediate Row Limit and Results Set Row Limit, both Use Inherited Value Default Level -1. Filling Results Set Row Limit input then clicking Set to "10" left the property row text Results Set Row Limit 10. Done PUT /api/model/reports/0C8EF0EE9F4988A505BC08B2A2E1D2DD?showAdvancedProperties=true => 200 then raised Application Error You've exceeded the maximum number of rows the server can return on the live 7-row Electronics+Show Totals instance.
## Applying Results Set Row Limit 10 on a live Show-Totals instance can raise exceeded-rows Application Error; dismiss OK and File > Save As still persists the limit and certify onto the new oid.

```text
playwright-cli click 'button.ant-btn-primary:has-text("OK")'; then File > Save As with .mstrmojo-certify-checkbox aria-checked true; do not reload
```

Evidence: After setting Results Set Row Limit to 10 on seamless /edit of 0C8EF0EE, Done PUT advanced properties 200 then POST manipulations 500. ReactModal Application Error: You've exceeded the maximum number of rows the server can return, please change your data. Visible grid was still 7 Rows Electronics+Total. Dismiss ant-btn-primary OK. File > Save As still committed POST .../instances/saveAs 201 and PUT .../066D2CDD7C4B14756806398C8FDB805C/certify?type=3&certify=true 200. Editor rebound paused with certified ribbon.
## SQL-view File > Save As of an existing Shared Reports name shows Confirm Overwrite, then POST saveAs 400 then 201 and rebinds the editor onto the target oid without a page reload.

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; /* then JS */ document.querySelector('[data-feature-id=report-authoring-menubar-file-save-as] span[role=button]').click(); playwright-cli fill name 'RPT_SqlViewOverwriteTarget'; playwright-cli click '.okButton'; // wait Confirm Overwrite Yes/No; tag Yes; playwright-cli click '[data-qa=confirmYesBtn]'; // POST .../instances/saveAs 400 then 201; href flips to target oid /edit; sentinel survives
```

Evidence: RPT_SqlView 8740B591 /edit after Dark Grid. File click then JS [data-feature-id=report-authoring-menubar-file-save-as] span[role=button]. Name RPT_SqlViewOverwriteTarget Save in an earlier run. .okButton showed Confirm Overwrite Yes/No 'The New Report "RPT_SqlViewOverwriteTarget" already exists. Do you want to replace the existing one?' Screenshot 009. Tagged Yes [data-qa=confirmYesBtn]. POST .../8740B591.../instances/saveAs 400 then 201. Editor rebound in place to .../DA5977F57E43003D0E33FC8260D5E934/edit title RPT_SqlViewOverwriteTarget; window.__qaSentinel52 s52-1789381074563 survived; Switch to SQL View; This Report Dark Grid. Zero File > Save on 8740B591 or sources 0E756CFC / FC788D11.
## File>Save 201 of derived metric DM_Profit on a prompted Library report clone keeps the column on a fresh Reports-tab consumption /K53--K46 of the same oid; leftover editor /edit is not the oracle.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 4EB53E3DE243B6CE7D3ACAB277325414 */; playwright-cli --raw eval '() => [...document.querySelectorAll(".ag-header-cell")].map(h=>({text:(h.innerText||"").trim(),colId:h.getAttribute("col-id")}))'
# => Category/category0, Cost/cost1, DM_Profit/dm_profit2; cells 139,932 / 1,053,305 / 63,071 / 44,425
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_DMProfit oid 4EB53E3DE243B6CE7D3ACAB277325414 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis false; consumption-mode; headers Category/Cost/DM_Profit col-id dm_profit2; profit cells 139,932 / 1,053,305 / 63,071 / 44,425 matching authoring File>Save 201 grid. Footer 4 Rows, 2 Columns (Last Updated: 09/15/2026 6:35:39 AM) this-open clock. DocModel datasets walk units Category, Cost, DM_Profit, Revenue. POST .../instances 201 messageId 08B2D5F8F44FE7BEC62ADAA80516DFC2. My Library (98) .mstrd-SearchResultListItem-link href still .../4EB53E3DE243B6CE7D3ACAB277325414 (not clicked). Screenshots 003/004/005.
## File>Save 201 on prompted clone keeps Attribute Region on EDITOR Rows drop zone and stays /edit on the same oid

```text
const dlg=document.querySelector('.mstrmojo-PromptOptionEditor-Editor'); [...dlg.querySelectorAll('.mstrmojo-Button')].find(e=>e.innerText.trim()==='Save' && e.classList.contains('hot')); // POST .../311B9AB3.../instances/save => 201; rows === ['Region']
```

Evidence: After replacing Rows Category with Attribute Region and clearing Category, File > Save opened .mstrmojo-PromptOptionEditor-Editor (Keep this object prompted; and use the current answers as the default selected). Hot .mstrmojo-Button Save (not .okBtn/.okButton) POSTed /api/model/reports/311B9AB3574EA8FEA30B0FAEA7CDC836/instances/save => 201 body {promptOptions:{saveAsFilterWithPrompts:true,saveAsTemplateWithPrompts:true,saveAsWithAnswers:true}}. Zero saveAs. Sentinel s06-1789429239739 survived. URL stayed .../311B9AB3574EA8FEA30B0FAEA7CDC836/K53--K46/edit. EDITOR Rows chips after save: Region only (Category absent).
## File>Save 201 after replacing EDITOR Rows object-prompt Category with Attribute Region keeps Region (not Category) on a fresh Reports-tab consumption /K53--K46 of the same clone; leftover editor /edit and My Library persist-list are not the oracle.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 311B9AB3574EA8FEA30B0FAEA7CDC836 */; playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), headers:[...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>({text:(e.innerText||"").trim(),colId:e.getAttribute("col-id")})), rows:[...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())) })'
# => promptVis false; headers Region/region0 Cost/cost1; rows [[Northeast,$7,253,683]]; Category absent
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_PromptDZ oid 311B9AB3574EA8FEA30B0FAEA7CDC836 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis false; consumption-mode; headers Region/region0 Cost/cost1; cells Northeast $7,253,683; Category/Subcategory absent; footer 1 Rows, 1 Columns (Last Updated: 09/15/2026 7:41:08 AM) this-open clock; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast; POST .../instances 201 messageId F3FDAFED0C42E1C6CF84ABADA78174E6. My Library (98) .mstrd-SearchResultListItem-link href still .../311B9AB3574EA8FEA30B0FAEA7CDC836 (not clicked). Screenshots 003/004/005.
## Library report editor has no named Max rows 10 control; FILTER Report Limits is a metric-qualification drop zone and Report Properties Governing Results Set Row Limit is not a substitute.

```text
const modal=document.querySelector('.ant-modal.report-props-modal'); modal.querySelector('input.ant-input[placeholder=Search]').value; // 'Max rows' => names=[] ; 'limit' => ['Governing','Intermediate Row Limit','Results Set Row Limit',...]
```

Evidence: On exclusive clone RPT_S36_RowLimit 9539A9DBED48CA25F6B93C82E4FA8C1D seamless /edit, FILTER Report Limits copy is 'Drag a metric from the object panel or click to create a new report limit' with zero Max rows nodes. File > Report Properties Advanced Properties search 'Max rows' returned 0 property rows. Search 'limit' listed Governing Intermediate Row Limit and Results Set Row Limit Use Inherited Value Default Level -1. Cancel (not Done). Did not File > Save.
## File>Save As of exclusive prompted clone after DM_Profit metric Save rebinds the editor to a new oid with DM_Profit on the copy grid; Confirm Overwrite stays absent when the name is unique; source is not File>Saved.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'S38_DMProfit_<unique>'; assert saveIn ['Save in:','an earlier run'] and Keep this report prompted aria-checked true; playwright-cli click '.mstrmojo-Button.okButton'; // POST .../instances/saveAs => 201 overwrite:false; Confirm Overwrite Yes/No count 0; href flips to new oid /edit; sentinel survives; vizKey headers include DM_Profit
```

Evidence: Exclusive clone RPT_S38_DMProfit oid 974AE4F9B14BA9CFFDA213A1DC4CA02E seamless /edit after Create Metric DM_Profit=Revenue-Cost (METRIC not FACT). File>Save As one-click .okButton name S38_DMProfit_20260915T0202 Save in an earlier run Keep this report prompted aria-checked true. Confirm Overwrite absent. POST .../974AE4F9.../instances/saveAs => 201 overwrite:false destinationFolderId CB9FB34F384928014059329A6EC38EA3 promptOptions saveAsWithAnswers/saveAsFilterWithPrompts/saveAsTemplateWithPrompts true reuseInstance:true. Editor rebound in place (sentinel s12-1789437741449) to BDFE9F9CA4443BA35B2B7FB32F46A221/edit title S38_DMProfit_20260915T0202. Copy EDITOR headers Category/Cost/DM_Profit col-id dm_profit2 cells 139,932 / 1,053,305 / 63,071 / 44,425. Zero instances/save. Source clone not File>Saved. Screenshots 012-015.
## File>Save As of exclusive prompted clone after DM_Profit keeps the derived metric on a fresh Reports-tab consumption of the new oid and leaves original clone headers and REPORT OBJECTS without DM_Profit; My Library shortcut still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing BDFE9F9CA4443BA35B2B7FB32F46A221 */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => [...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>({text:(e.innerText||"").trim(),colId:e.getAttribute("col-id")}))'
# copy => Category/category0 Cost/cost1 DM_Profit/dm_profit2
# original 974AE4F9 => Category/Cost only; REPORT OBJECTS All Category Cost; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_DMProfit_20260915T0202 oid BDFE9F9CA4443BA35B2B7FB32F46A221 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true then Apply defaults Selected Category Region Northeast. headers Category/Cost/DM_Profit col-id dm_profit2; cells 139,932 / 1,053,305 / 63,071 / 44,425 matching authoring Revenue-Cost. Footer 4 Rows, 2 Columns (Last Updated: 09/15/2026 10:11:38 AM). DocModel units Category, Cost, DM_Profit, Revenue. POST .../BDFE9F9.../instances 201 messageId 2A9CC10AB341A4DC1BF860A3F4AF53DD. Fresh Reports-tab search-open original RPT_S38_DMProfit oid 974AE4F9B14BA9CFFDA213A1DC4CA02E /K53--K46: headers Category/Cost only; DocModel units Category, Cost; bodyHasDM false; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 9:57:05 AM) before Save As clock. Edit with current selections REPORT OBJECTS All Category Cost; EDITOR Metrics Cost only; no DM_Profit. My Library .mstrd-SearchResultListItem-link for RPT_S38_DMProfit still .../974AE4F9... (not copy BDFE9F9; not clicked as open path). Zero instances/save. Never File > Save onto original or Tutorial. Screenshots 002-008.
## File>Save As of exclusive prompted clone after replacing EDITOR Rows object-prompt Category with Attribute Region rebinds the editor to a new oid with Region on the copy Rows drop zone; Confirm Overwrite stays absent when the name is unique; source is not File>Saved.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'S38_PromptDZ_<unique>'; assert saveIn ['Save in:','an earlier run'] and Keep this report prompted aria-checked true; playwright-cli click '.mstrmojo-Button.okButton'; // POST .../instances/saveAs => 201 overwrite:false; Confirm Overwrite Yes/No count 0; href flips to new oid /edit; sentinel survives; EDITOR Rows === ['Region']
```

Evidence: Exclusive clone RPT_S38_PromptDZ oid 1C35EDA94348862259CD36B9432A1FE9 seamless /edit after replacing Rows Category with Attribute Region and clearing Category. File>Save As one-click .okButton name S38_PromptDZ_20260915T0321 Save in an earlier run Keep this report prompted aria-checked true. Confirm Overwrite absent. POST .../1C35EDA9.../instances/saveAs => 201 overwrite:false destinationFolderId CB9FB34F384928014059329A6EC38EA3 promptOptions saveAsWithAnswers/saveAsFilterWithPrompts/saveAsTemplateWithPrompts true reuseInstance:true. Editor rebound in place (sentinel s15-1789442479511) to 74B676FB7744477223DAECA5EE2C7CA8/edit title S38_PromptDZ_20260915T0321. Copy EDITOR Rows Region only. Zero instances/save. Source clone not File>Saved.
## File>Save As of a prompted clone after replacing EDITOR Rows object-prompt Category with Attribute Region keeps Region (not Category) on a fresh Reports-tab consumption of the new oid and leaves the original clone on Category/Cost; My Library shortcut still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 74B676FB7744477223DAECA5EE2C7CA8 */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), headers:[...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>({text:(e.innerText||"").trim(),colId:e.getAttribute("col-id")})), rows:[...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())) })'
# copy => promptVis true then Apply; headers Region/region0 Cost/cost1; rows [[Northeast,$7,253,683]]; Category absent
# original 1C35EDA9 => headers Category/Cost only; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_PromptDZ_20260915T0321 oid 74B676FB7744477223DAECA5EE2C7CA8 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected Category Region Northeast; Apply via div.mstrPromptEditorButtonRun. headers Region/region0 Cost/cost1; cell Northeast $7,253,683; Category/Subcategory absent; footer 1 Rows, 1 Columns (Last Updated: 09/15/2026 11:30:53 AM) this-open clock; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast; POST .../74B676FB.../instances 201 messageId 9E227B390E430BD9087DB895457FD6CA. Fresh Reports-tab search-open original RPT_S38_PromptDZ oid 1C35EDA94348862259CD36B9432A1FE9 /K53--K46 skipped prompt (Last Updated 09/15/2026 11:17:52 AM leftover authoring stamp); headers Category/Cost; 4 rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; Region absent from headers. My Library .mstrd-SearchResultListItem-link for RPT_S38_PromptDZ still .../1C35EDA9... (not copy 74B676FB; not clicked as open path). Zero instances/save. Never File > Save onto original or Tutorial.
## File>Save As of exclusive prompted clone after updating View Filter to Revenue greater than 5000 rebinds the editor to a new oid with the Metric Qualification on the copy; Confirm Overwrite stays absent when the name is unique; source is not File>Saved.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'S38_ViewFilt_<unique>'; assert saveIn ['Save in:','an earlier run'] and Keep this report prompted aria-checked true; playwright-cli click '.mstrmojo-Button.okButton'; // POST .../instances/saveAs => 201 overwrite:false; Confirm Overwrite Yes/No count 0; href flips to new oid /edit; sentinel survives; VF card Metric Qualification right-panel 5000.0
```

Evidence: Exclusive clone RPT_S38_ViewFilt oid 55CD0A101D454E2F49880F918C50495F seamless /edit after creating View Filter Metric Qualification Revenue Greater than 5000 (FILTER Apply kept the card). File>Save As one-click .okButton name S38_ViewFilt_20260915T0348 Save in an earlier run Keep this report prompted aria-checked true and use current answers as default selected. Confirm Overwrite absent. POST .../55CD0A10.../instances/saveAs => 201 overwrite:false destinationFolderId CB9FB34F384928014059329A6EC38EA3 promptOptions saveAsWithAnswers/saveAsFilterWithPrompts/saveAsTemplateWithPrompts true reuseInstance:true. Editor rebound in place (sentinel 1789444113099) to 94CA7E67134CAE4E2C29A3A6BF6BC9EC/edit title S38_ViewFilt_20260915T0348. Copy View Filter card still Metric Qualification innerText Revenue Greater than; right-panel 5000.0. Zero instances/save. Source clone not File>Saved.
## Library report editor has no named Max rows 10 control; FILTER Report Limits is a metric-qualification drop zone and Report Properties Governing Results Set Row Limit is not a substitute; File > Save As still creates an isolated copy.

```text
const modal=document.querySelector('.ant-modal.report-props-modal'); modal.querySelector('input.ant-input[placeholder=Search]').value; // 'Max rows' => names=[] ; 'limit' => ['Governing','Intermediate Row Limit','Results Set Row Limit',...]; Cancel not Done; then File>Save As .okButton
```

Evidence: On exclusive clone RPT_S38_RowLimit 0694E054F14350C2CC79C8A07C97DBD6 seamless /edit, FILTER Report Limits copy is 'Drag a metric from the object panel or click to create a new report limit' with zero Max rows nodes. File > Report Properties Advanced Properties search 'Max rows' returned 0 property rows. Search 'limit' listed Governing Intermediate Row Limit and Results Set Row Limit Use Inherited Value Default Level -1. Cancel (not Done). Did not set Results Set Row Limit. File > Save As unique name S38_RowLimit_20260915T0411 Save in an earlier run one-click .okButton POST .../0694E054.../instances/saveAs => 201 overwrite:false; Confirm Overwrite absent; editor rebound to E65DCB9E694F3F7DEA0D2C8EB41B86B8/edit. Zero instances/save. Source clone not File>Saved.
## File>Save As of exclusive prompted clone after THEMES This Report Dark Grid rebinds the editor to a new oid with This Report Dark Grid; Confirm Overwrite stays absent when the name is unique; source is not File>Saved.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'S38_Theme_<unique>'; assert saveIn ['Save in:','an earlier run'] and Keep this report prompted aria-checked true; playwright-cli click '.mstrmojo-Button.okButton'; // POST .../instances/saveAs => 201 overwrite:false; Confirm Overwrite Yes/No count 0; href flips to new oid /edit; sentinel survives; theme-gallery__current includes This Report Dark Grid
```

Evidence: Exclusive clone RPT_S38_Theme oid 6D503C99C344A4226D8DE7BD840A8C0E seamless /edit after THEMES This Report Dark Grid (started Light Grid; All Themes 113 cards; Dark Grid off-screen; THEMES input.mstr-rc-input Search 'Dark Grid' then .theme-card[aria-label="Dark Grid"]). File>Save As one-click .okButton name S38_Theme_20260915T0430 Save in an earlier run Keep this report prompted aria-checked true and use current answers as default selected. Confirm Overwrite absent. POST .../6D503C99.../instances/saveAs => 201 overwrite:false destinationFolderId CB9FB34F384928014059329A6EC38EA3 promptOptions saveAsWithAnswers/saveAsFilterWithPrompts/saveAsTemplateWithPrompts true reuseInstance:true. Editor rebound in place (sentinel s18-1789446640419) to ED06770BAE4340F098D7959923C735EB/edit title S38_Theme_20260915T0430. Copy THEMES This Report Dark Grid. Zero instances/save. Source clone not File>Saved.
## File>Save As overwrite of exclusive prompted clone after DM_Profit keeps the derived metric on a fresh Reports-tab consumption of the tgt oid and leaves original clone headers and REPORT OBJECTS without DM_Profit; My Library shortcut still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing B31BC0A6DE441653CFCF63BC8106499B */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => [...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>({text:(e.innerText||"").trim(),colId:e.getAttribute("col-id")}))'
# tgt => Category/category0 Cost/cost1 DM_Profit/dm_profit2 cells 139,932 / 1,053,305 / 63,071 / 44,425
# src A08F3518 => Category/Cost only; REPORT OBJECTS All Category Cost; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_DMProfit_Tgt oid B31BC0A6DE441653CFCF63BC8106499B at /K53--K46 (not leftover /edit tab 1; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true then Apply defaults Selected Category Region Northeast. headers Category/Cost/DM_Profit col-id dm_profit2; cells 139,932 / 1,053,305 / 63,071 / 44,425 matching authoring Revenue-Cost; pre-overwrite Category/Revenue gone. Footer 4 Rows, 2 Columns (Last Updated: 09/15/2026 2:12:59 PM). DocModel units Category, Cost, DM_Profit, Revenue. POST .../B31BC0A6.../instances 201 messageId 006BD82CDE481F16C4CAD0980BE103E7. Fresh Reports-tab search-open original RPT_S40_DMProfit_Src oid A08F3518D443CF05216B1792F2344129 /K53--K46: headers Category/Cost only; bodyHasDM false; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 1:49:53 PM) leftover authoring stamp. Edit with current selections REPORT OBJECTS All Category Cost; EDITOR Metrics Cost only; no DM_Profit. My Library .mstrd-SearchResultListItem-link for RPT_S40_DMProfit_Src still .../A08F3518... (not Tgt B31BC0A6; not clicked as open path). Zero instances/save. Never File > Save onto Src, Tgt, Tutorial, or inventory. Screenshots 003-010.
## File>Save As overwrite of RPT_S40_PromptDZ_Tgt after replacing EDITOR Rows object-prompt Category with Attribute Region keeps Region (not Category) on a fresh Reports-tab consumption of the overwritten oid and leaves the original Src clone on Category/Cost; My Library shortcut still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing BC0C4DB54C4EA5233575F0B97511430F */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), headers:[...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>({text:(e.innerText||"").trim(),colId:e.getAttribute("col-id")})), rows:[...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())) })'
# tgt => promptVis true then Apply; headers Region/region0 Cost/cost1; rows [[Northeast,$7,253,683]]; Category absent
# src 03B091DB => headers Category/Cost only; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_PromptDZ_Tgt oid BC0C4DB54C4EA5233575F0B97511430F at /K53--K46 (not leftover /edit tab 14; not leftover My Library persist-list; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected: Category Available: Subcategory Region Northeast; Electronics never a cart row. Apply via div.mstrPromptEditorButtonRun. headers Region/region0 Cost/cost1; cell Northeast $7,253,683; Category/Subcategory/Revenue absent; footer 1 Rows, 1 Columns (Last Updated: 09/15/2026 3:46:30 PM) this-open clock; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only. POST .../BC0C4DB5.../instances 201 messageId EC41B4E4E9490A2D8CE28BBCCC9509DA. Fresh Reports-tab search-open original RPT_S40_PromptDZ_Src oid 03B091DBA94C1373ED3030B938DD7602 /K53--K46 skipped prompt (Last Updated: 09/15/2026 3:29:52 PM leftover authoring stamp); headers Category/Cost; 4 rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; Region absent from headers. My Library (100) .mstrd-SearchResultListItem-link for RPT_S40_PromptDZ_Src still .../03B091DB... (not Tgt BC0C4DB5; not clicked as open path). Zero instances/save. Never File > Save onto Src, Tgt, Tutorial, or inventory.
## File>Save As overwrite of exclusive prompted clone after updating View Filter to Revenue greater than 5000 keeps tgt oid E7A7C623… and the Metric Qualification (right-panel 5000.0); first saveAs overwrite:false 400 then overwrite:true 201.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'RPT_S40_ViewFilt_Tgt'; assert saveIn ['Save in:','an earlier run']; playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'; tag Yes among div.mstrmojo-Button.mstrmojo-WebButton; playwright-cli click '[data-qa=confirmYesBtn]'; // POST saveAs 400 then 201; href .../E7A7C623524D613E13EC29ACBCC488C1/edit; sentinel survives; VF right-panel 5000.0
```

Evidence: File>Save As one-click .okButton name RPT_S40_ViewFilt_Tgt Save in already an earlier run sticky (no folder dblclick). Keep this report prompted checked; use current answers as default selected. Confirm Overwrite Yes/No (not OK/Cancel). POST .../CC7C7EC39C45502FEE44F58CCF3CCBCA/instances/saveAs overwrite:false => 400 then overwrite:true => 201 destinationFolderId CB9FB34F384928014059329A6EC38EA3 promptOptions saveAsWithAnswers/saveAsFilterWithPrompts/saveAsTemplateWithPrompts true reuseInstance:true. Editor rebound in place (sentinel s25-1789459918146) to E7A7C623524D613E13EC29ACBCC488C1/edit title RPT_S40_ViewFilt_Tgt. Copy View Filter card Metric Qualification innerText Revenue Greater than; right-panel 5000.0. Zero instances/save. Src not File>Saved. Pre-overwrite Tgt had FILTERS (0) and no Revenue greater than 5000.
## Library report editor has no named Max rows 10 control; FILTER Report Limits is a metric-qualification drop zone and Report Properties Governing Results Set Row Limit is not a substitute; File > Save As overwrite still rebinds onto the isolated target oid.

```text
const modal=document.querySelector('.ant-modal.report-props-modal'); modal.querySelector('input.ant-input[placeholder=Search]').value; // 'Max rows' => names=[] ; 'limit' => ['Governing','Intermediate Row Limit','Results Set Row Limit',...]; Cancel not Done; then File>Save As name RPT_S40_RowLimit_Tgt .okButton; Confirm Overwrite Yes; saveAs 400 then 201 overwrite true
```

Evidence: On exclusive clone RPT_S40_RowLimit_Src 145125B3854898D6999AEE8587F97B85 seamless /edit, FILTER Report Limits copy is 'Drag a metric from the object panel or click to create a new report limit' with zero Max rows nodes. File > Report Properties Advanced Properties search 'Max rows' returned 0 property rows. Search 'limit' listed Governing Intermediate Row Limit and Results Set Row Limit Use Inherited Value Default Level -1. Cancel (not Done). Did not set Results Set Row Limit. File > Save As exact name RPT_S40_RowLimit_Tgt Save in an earlier run one-click .okButton; Confirm Overwrite Yes/No click Yes; POST .../145125B3.../instances/saveAs overwrite:false => 400 then overwrite:true => 201; editor rebound in place (sentinel s26-1789461717618) to 9D99626CD44260B10C7141BF35EEE7BF/edit title RPT_S40_RowLimit_Tgt. Zero instances/save. Source clone not File>Saved. Pre-overwrite Tgt had FILTERS (0) Category/Revenue and no Max rows 10.
## File>Save As overwrite of exclusive prompted clone after THEMES This Report Dark Grid keeps tgt oid DC1F4180… and This Report Dark Grid; first saveAs overwrite:false 400 then overwrite:true 201.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'RPT_S40_Theme_Tgt'; assert saveIn ['Save in:','an earlier run']; playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'; tag Yes among div.mstrmojo-Button.mstrmojo-WebButton; playwright-cli click '[data-qa=confirmYesBtn]'; // POST saveAs 400 then 201; href .../DC1F41805C4C5A08AA1F619BA5D25AE3/edit; sentinel survives; theme-gallery__current includes This Report Dark Grid
```

Evidence: File>Save As one-click .okButton name RPT_S40_Theme_Tgt Save in already an earlier run sticky (no folder dblclick). Keep this report prompted checked; use current answers as default selected. Confirm Overwrite Yes/No (not OK/Cancel). POST .../3A085DFE.../instances/saveAs overwrite:false => 400 then overwrite:true => 201 destinationFolderId CB9FB34F384928014059329A6EC38EA3 promptOptions saveAsWithAnswers/saveAsFilterWithPrompts/saveAsTemplateWithPrompts true reuseInstance:true. Editor rebound in place (sentinel s27-1789463168108) to DC1F41805C4C5A08AA1F619BA5D25AE3/edit title RPT_S40_Theme_Tgt. Copy THEMES This Report Dark Grid. Zero instances/save. Src not File>Saved. Pre-overwrite Tgt had .ag-cell rgb(255, 255, 255) Category/Revenue and was not Dark Grid.
## Library report Save and View is the toolbar save-btn-arrow menu item; prompted exclusive clones then PromptOptionEditor hot Save, POST instances/save 201, then a new consumption instance on the same oid (editor instance not reused).

```text
playwright-cli click '.save-btn.save-btn-arrow'; playwright-cli click '.save-btn-menu-item:has-text("Save and View")'; const dlg=document.querySelector('.mstrmojo-PromptOptionEditor-Editor'); [...dlg.querySelectorAll('.mstrmojo-Button')].find(e=>e.innerText.trim()==='Save' && /hot/.test(e.className)); // POST .../instances/save => 201 then POST /api/dossiers/instances 201; URL drops /edit to /K53--K46; new messageId
```

Evidence: Exclusive clone RPT_S37_DMProfit oid 80F20FC9934054CE2A3CFDB5717267C3 /edit after Create Metric DM_Profit=Revenue-Cost (METRIC not FACT). Toolbar .save-btn.save-btn-arrow then .save-btn-menu-item Save and View opened .mstrmojo-PromptOptionEditor-Editor (Keep this object prompted; use current answers as default). Hot .mstrmojo-Button Save (not File .okBtn / Save As .okButton) POSTed /api/model/reports/80F20FC9.../instances/save => 201 then POST /api/dossiers/instances 201. URL dropped /edit to /K53--K46. Editor instance B44FD10C4F423BF6D2DF559C5F8612C9 not reused; consumption instance 2163B3525841042B799E7A9373C0E0E0. Grid headers Category/Cost/DM_Profit col-id dm_profit2 cells 139,932 / 1,053,305 / 63,071 / 44,425. File menu absent. Never File > Save onto Tutorial 3F1269F1/A2F84B1B or inventory 0C8EF0EE/6B1CA811.
## Save and View of derived metric DM_Profit on a prompted Library report clone keeps the column on a fresh Reports-tab consumption /K53--K46 of the same oid; leftover authoring consumption tab and My Library persist-list are not the oracle.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 80F20FC9934054CE2A3CFDB5717267C3 */; playwright-cli --raw eval '() => ([...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(h=>({text:(h.innerText||"").trim(),colId:h.getAttribute("col-id")})))' // => Category/category0, Cost/cost1, DM_Profit/dm_profit2; cells 139,932 / 1,053,305 / 63,071 / 44,425
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S37_DMProfit oid 80F20FC9934054CE2A3CFDB5717267C3 at /K53--K46 tab 33 (not leftover authoring consumption that had been tab 32 then converted to home; not leftover My Library persist-list; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis false (Save and View saved current answers as default). consumption-mode; headers Category/category0 Cost/cost1 DM_Profit/dm_profit2; profit cells 139,932 / 1,053,305 / 63,071 / 44,425 matching authoring Revenue-Cost. Footer 4 Rows, 2 Columns (Last Updated: 09/15/2026 5:35:07 PM) this-open clock. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast. DocModel datasets walk units Category, Cost, DM_Profit, Revenue. POST .../80F20FC9.../instances 201 messageId 3900ECC15A4838878C08E49C5C67B84B. File menu absent. Zero instances/save. My Library .mstrd-SearchResultListItem-link still .../80F20FC9934054CE2A3CFDB5717267C3 (not clicked as open path).

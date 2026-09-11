**Purpose:** Advanced Sort on the report **consumption/editor surface** — the cell/header sort menus, opening and reading the `.mstrmojo-AdvancedSortEditorReact` dialog, what the Sort-by lists offer per object type and axis, and the report-surface sort semantics and hazards.
**Related:** [../advanced-sort.md](../advanced-sort.md), [./sort-verification.md](./sort-verification.md), [../report-editor.md](../report-editor.md), [./panels-and-grid.md](./panels-and-grid.md), [./README.md](./README.md)

> **Shared Advanced Sort dialog-reading rules live in [`../advanced-sort.md`](../advanced-sort.md)** — the asc/desc anchors are icon-only (`a.mnu--xtab-sort-asc`/`-desc`, EMPTY innerText → select by class, never by text), the committed sort key lives on a readonly child `input.value` (never `aria-sort`, which stays `'none'`), the `.mstr-advanced-sort-*Select` combobox family and the `#hrl-sort-checkbox` hierarchical-sort lifecycle. This file covers the report-surface specifics and cross-references those rules rather than repeating them.
## A report opened in /edit can arrive Data-Retrieval-PAUSED with an empty .ag-root — resume BEFORE probing sort, or every header right-click reads as a false control-absent

```text
// detect: roots[1].querySelectorAll('.ag-row').length === 0 && !!document.querySelector('.single-icon-library-resume')
// resume (real-pointer, exactly ONE click — it is a TOGGLE):
const s=document.querySelector('.single-icon-library-resume');
const w=s.closest('.btn-wrapper'); const r=w.getBoundingClientRect();
// playwright-cli mousemove <cx> <cy>; mousedown; mouseup   -> then poll for .ag-row > 0
// confirm it landed: !document.querySelector('.single-icon-library-resume') && !!document.querySelector('[class*=single-icon-library-pause]')
```

Evidence: Opening RPT_FlatStructure at /app/<proj>/<obj>/K53--K46/edit landed with the report grid .ag-root present but EMPTY (0 .ag-row, aria-colcount 0) and body text '表格视图(已暂停数据检索)' — Data Retrieval Paused. No sort control is reachable in that state. Exactly ONE real-pointer click on the .btn-wrapper enclosing span.single-icon-library-resume flipped it (resume icon gone, pause icon present) and the grid rendered 8 rows / 6 cols within ~12s. Sorting then worked normally. Contrast: the same object in CONSUMPTION view (no /edit) renders data immediately.
## A Library session can be running in a non-English locale, and ag-grid col-id is derived from the LOCALIZED object name percent-encoded (e.g. Year -> '%E5%B9%B4%E4%BB%BD0'), not from a stable English key. Any hard-coded English col-id ('year1', 'category0') silently matches nothing and reads as an absent column. Direction/tab/button VALUES are localized too, so matching Advanced Sort state by the literal strings 'Ascending'/'Descending' fails. Class names are locale-invariant.

```text
// NEVER hard-code col-id. Discover it from the live header row first:
const g=document.querySelectorAll('.ag-root')[1];
const cols=[...g.querySelectorAll('.ag-header-cell')].map(h=>({id:h.getAttribute('col-id'), label:h.innerText.trim()}));
// => [{id:'%E5%B9%B4%E4%BB%BD0', label:'年份'}, ..., {id:'cost3', label:'Cost'}]
const byLabel = l => cols.find(c=>c.label===l).id;
// Direction: match by POSITION or by reading the live option list, not by English text:
// [...box.querySelectorAll('[role=option]')].map(o=>o.textContent.trim())  => ['升序','降序']
// ascending = options[0], descending = options[1]
// Classes stay stable in every locale: .mnu--xtab-sort-adv, .mstr-advanced-sort-metricSelect, .mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06
```

Evidence: Shared session qa-an earlier run-w2 rendered the whole editor in Chinese. Grid headers came back as col-id '%E5%B9%B4%E4%BB%BD0' (年份/Year), '%E5%91%BC%E5%8F%AB%E4%B8%AD%E5%BF%831' (呼叫中心/Call Center), '%E5%9C%B0%E5%8C%BA2' (地区/Region) while the English-named metrics stayed ASCII: 'cost3', 'dmcost1116', 'dmcost27'. The renamed metrics flipped too: 收益4 (Revenue), 利润5 (Profit1). Direction options enumerated as ['升序','降序'] not ['Ascending','Descending']; the Rows/Columns tabs as 行/列; OK/Cancel as 确定/取消. Every mnu--xtab-* class and every .mstr-advanced-sort-* class was byte-identical to the English docs.
## Deleting an Advanced Sort rule slot is a CASCADE, not a clear: it removes the slot entirely, promotes every lower rule up one position, and shrinks the rendered slot count (3 -> 2 -> 1). So resetting a multi-key rule means clicking delete on slot 1 repeatedly (N times for N rules) - never iterating slots 1..3 once each, which under-deletes because the list is shrinking beneath the loop.

```text
// Reset an N-key rule: click slot 1's delete N times, re-reading between clicks.
// Do NOT loop over nth-of-type(1..3) - the list collapses as you go.
for (let i=0; i<N; i++) {
  // playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete'
  // then re-read: [...d.querySelectorAll('.mstr-advanced-sort-item')].map(li=>[...li.querySelectorAll('input')].map(x=>x.value))
}
// commit the reset (bare Primary class strict-mode-fails on 3 nodes):
// playwright-cli click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'
// VERIFY the grid actually returned to baseline - the reset is only real once OK is committed.
```

Evidence: RPT_AdvancedMultiKeyGrid with a committed 2-key rule (slot1 Year/Descending, slot2 Cost/Descending). Clicking '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete' once left slot1 = Cost/Cost/Descending and the slot COUNT dropped 3 -> 2. A second identical click left a single empty slot (count 1). Committing OK restored the exact arrival baseline: Year cells 2020,2021,2022 and first rows San Diego $121 / San Francisco $28 / Washington, DC $104.
## The claim 'in /edit mode the grid does not render while Data Retrieval is Paused, so the column-header right-click is unavailable there' is true only WHILE PAUSED - it is not a ceiling on the authoring surface. Resume Data Retrieval first and Advanced Sort is fully reachable and committable from /edit, so an authoring-mode sort scenario must never be blocked as 'Advanced Sort is view-mode only'.

```text
# Report /edit: resume BEFORE hunting for the sort menu (toggle - exactly ONE real-pointer click)
playwright-cli --raw eval '() => { const e=document.querySelector("[data-feature-id=\"report-authoring-toolbar-resume\"]"); const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}; }'
playwright-cli mousemove <x> <y>   # verb is `mousemove`, NOT `mouse-move`
playwright-cli mousedown ; playwright-cli mouseup
# wait ~20s, then gate on the grid before right-clicking:
# [...document.querySelectorAll('.ag-root')].filter(r=>r.querySelectorAll('.ag-cell').length>0).length > 0
```

Evidence: RPT_HierGroupTotalGrid at /app/<proj>/10A78754BB4377965579B1943BB3D26E/K53--K46/edit rendered 0 .ag-root grids with body text '(已暂停数据检索)' - Advanced Sort was genuinely unreachable, matching the existing note in advanced-sort.md. ONE real-pointer click on the resume control ([data-feature-id='report-authoring-toolbar-resume'], centre ~(209,61)) rendered the grid (368 .ag-cell, 7 .ag-header-cell) and the metric-header right-click then exposed the full sort menu including a.mnu--xtab-sort-adv ('高级排序...'), which opened .mstrmojo-AdvancedSortEditorReact normally. The whole hierarchical group-total sort was then configured, committed and saved from /edit.
## A committed Advanced Sort rebuilds the ag-grid header row, so any data-qa-* tag placed on a header cell is DESTROYED by the OK click - the handle must be re-derived and re-tagged before every subsequent right-click, not reused across sort commits.

```text
// re-tag after EVERY committed sort; do not cache the handle across an OK
const tagHeader = (label, attr) => {
  const root=[...document.querySelectorAll('.ag-root')].filter(r=>r.offsetHeight>0).pop();
  const h=[...root.querySelectorAll('.ag-header-cell')].find(x=>(x.innerText||'').trim()===label);
  if(!h) return false; h.setAttribute(attr,'1'); return true;
};
// use a FRESH attr name per round (data-qa-revhdr2, ...) so a stale match can never silently succeed
```

Evidence: On RPT_HierGroupTotalGrid the Revenue header was tagged via h.setAttribute('data-qa-revhdr','1') to drive the right-click. After the Advanced Sort OK committed, re-running `playwright-cli click '[data-qa-revhdr="1"]' right` failed with 'does not match any elements' - ag-grid had rebuilt the header row and discarded the custom attribute. Re-querying by col-id and re-tagging worked immediately, and the second Advanced Sort round-trip proceeded normally.
## On a with-page-by report, an Advanced Sort metric rule persists across page-by selection changes AND is re-evaluated against each new page slice — row order is recomputed per slice rather than frozen, so a cross-slice 'same row order' oracle is wrong and a cross-slice reversal oracle is meaningless.

```text
// Correct page-by sort oracle: assert monotonicity WITHIN each slice, and assert the RULE survived.
// Do NOT compare row order across two different page slices - it legitimately differs.
const readSlice = () => { const g=document.querySelectorAll('.ag-root')[1], gr=g.getBoundingClientRect();
  return [...g.querySelectorAll('.ag-row')].filter(r=>r.offsetHeight>0)
    .map(r=>{const b=r.getBoundingClientRect(); const c=id=>{const e=r.querySelector(`.ag-cell[col-id="${id}"]`); return e?(e.innerText||'').trim():null;};
      return {y:Math.round(b.top-gr.top), attr:c('ag-Grid-AutoColumn'), metric:c('%E6%94%B6%E7%9B%8A4')};})
    .sort((a,b)=>a.y-b.y); };
// switch a page slice (widget REBUILDS after each selection - re-tag every time):
// 1. tag the pulldown text of the target box, click it
const yb=[...document.querySelectorAll('.mstrmojo-ReportPageBySelector-Box')].find(b=>/年份/.test(b.innerText||''));
yb.querySelector('.mstrmojo-ui-Pulldown-text').setAttribute('data-qa-yearpd','1');
// 2. the options popup is PORTALED and its entries are bare `.item` nodes (no Pulldown-popup class):
//    [...document.querySelectorAll('.item')].filter(e=>e.getBoundingClientRect().height>0 && e.innerText.trim()==='2021')
//    -> take the LAST match, tag it, then playwright-cli click the tag. Allow ~18s to re-page.
```

Evidence: RPT_BCIN8337_WithPageByStructure at /K53--K46/edit; page-by Category/商品子类/年份, rows Region>Call Center>Month (outline, Region groups collapsed), columns = Metric Names with 利润/收益. Committed Advanced Sort slot1 = 收益/收益/降序 on the 年份=总数 slice, then switched 年份 to 2021 and to 2022. The rule SURVIVED both switches (dialog re-read after the switch still showed ['收益','收益','降序']) and each slice was ranked on its OWN values, not on a frozen row order: Total slice had Web $3,902,762 ABOVE 西南 $3,694,132, while the 2021 slice inverted that pair (西南 $1,243,847 above Web $1,031,392); under ascending, Web sits at position 3 in the 2021 slice but position 7 in the 2022 slice. The pinned 总数 grand-total row stayed at the top in every direction and every slice, never participating in the sort.
## The Missing-Font ant-modal blocks the Data-Retrieval RESUME control too, not just the menubar — and it fails as a pointer-interception retry loop rather than a visible error, so dismiss .ant-modal-wrap button.ant-btn-primary before the first click of any report-editor scenario.

```text
// Dismiss the Missing Font modal FIRST - it intercepts pointer events editor-wide.
// Detect (locale-proof: match the modal wrapper, not the 缺少字体 text):
[...document.querySelectorAll('.ant-modal-wrap')].filter(e=>e.getBoundingClientRect().height>0).length
// Dismiss (the primary button's label is '确 定' WITH an ant-injected space - select by class, never by text):
// playwright-cli click '.ant-modal-wrap button.ant-btn-primary'
// only then:
// playwright-cli click '[data-qa-resume="1"]'
```

Evidence: RPT_BCIN8337_WithPageByStructure at /K53--K46/edit. The first click on the Data-Retrieval resume wrapper failed with playwright's 'div.ant-modal-wrap.ant-modal-centered from <div> subtree intercepts pointer events / retrying click action'. The blocking node was the 缺少字体 (Missing Font) modal: 'Monotype Corsiva -> Dancing Script', buttons [了解更多 (learn-more-btn), 确 定 (ant-btn ant-btn-primary)]. Clicking .ant-modal-wrap button.ant-btn-primary dismissed it (visible .ant-modal-wrap count 0) and the identical resume click then succeeded, flipping resume->pause and rendering 9 rows / 27 cells.
## Advanced Sort combobox options MUST be read via the input's aria-controls id — a page-wide [role=option] sweep silently merges the REPORT OBJECTS panel listboxes into the result and inflates the enumeration; and on a with-page-by report the Rows-tab Sort-by list excludes page-by-axis attributes, offering only row-axis attributes (with ID/DESC forms) plus the metrics.

```text
// WRONG - merges 5 unrelated .mstr-multiselect-container panels into the answer (25 'options')
// [...document.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0)

// RIGHT - resolve the dialog's own listbox by aria-controls
const inp = document.querySelector('.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect input');
const lb  = document.getElementById(inp.getAttribute('aria-controls'));   // e.g. ':r1:'
[...lb.querySelectorAll('[role=option]')].map(o => o.innerText.trim());
// => ['地区 (ID)','地区 (DESC)','呼叫中心 (ID)','呼叫中心 (DESC)','月份 (ID)','月份 (DESC)','利润','收益']
// Selecting an option: tag it, then use a real playwright click (a bare .click() is unreliable).
// NOTE the direction listbox gets a FRESH aria-controls id on every reopen (':r5:' -> ':r22:') - re-read it, never cache.
```

Evidence: RPT_BCIN8337_WithPageByStructure Advanced Sort dialog, Rows (行) tab. A naive [...document.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0) returned 25 entries — a merge of the dialog's own list with the REPORT OBJECTS multiselect panels (5 separate .mstr-multiselect-container listboxes for 全部/分页依据/行/列/度量). Resolving the combobox input's aria-controls (':r1:') and reading only that listbox returned the true 8-entry list: [地区 (ID), 地区 (DESC), 呼叫中心 (ID), 呼叫中心 (DESC), 月份 (ID), 月份 (DESC), 利润, 收益]. The three page-by attributes (Category, 商品子类, 年份) are absent from it despite being visible in the editor panels.
## The Advanced Sort dialog keeps INDEPENDENT per-axis rule sets for the Rows and Columns tabs, and the single footer OK commits BOTH at once - switching tabs hides the other axis's pending rule but never discards it, so a rule built and abandoned on one tab still commits.

```text
// After OK, read BOTH tabs before attributing an observed reorder to the rule you just built.
const d=document.querySelector('.mstrmojo-AdvancedSortEditorReact');
const readSlots=()=>[...d.querySelectorAll('.mstr-advanced-sort-item')].map(li=>[
  (li.querySelector('.mstr-advanced-sort-metricSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-rowContextSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-sortSelect input')||{}).value]);
// read active tab, then click the OTHER tab button by EXACT innerText and read again:
// [...d.querySelectorAll('button')].find(b=>b.innerText.trim()==='列')
// An empty slot list on the tab you just switched to does NOT mean the other tab is empty.
```

Evidence: RPT_ColMetricsOneRowAttr (72BEEE7FBD453A83AC851A8B1A84FFC4) at /K53--K46/edit, zh-CN. Built slot1 = Cost/Cost/升序 on the 行 (Rows) tab, then switched to the 列 (Columns) tab, which displayed all 3 slots EMPTY - reading as if the pending Rows rule had been discarded. Built a second rule there (Cost/南/降序) and clicked the single footer OK. Result: the ROWS reordered strictly ascending by Cost (470,902,1116,1840,1961,2115,2967,3875) even though the only direction I had just set was 降序/Descending. Reopening the dialog showed BOTH rules alive and independent: 行 tab slot1 = [Cost, Cost, 升序], 列 tab slot1 = [Cost, 南, 降序]. The ascending row order came from the retained Rows rule, not from the Columns rule.
## The two-level selector's Level 2 is a genuine row-ELEMENT context picker only on the Columns (列) tab; on the Rows (行) tab of a metrics-only column axis L2 degenerates to a DISABLED copy of the chosen metric name, so 'pick a row-element context' is only exercisable from the Columns tab.

```text
// L2 enablement is the tell for which tab gives a real row-element context:
const rc=document.querySelector('.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect input');
// Rows tab, metrics-only column axis => rc.value === <metric name>, rc.disabled === true  (degenerate)
// Columns tab                        => rc.value === <first row element>, rc.disabled === false (real picker)
const lb=document.getElementById(rc.getAttribute('aria-controls'));
[...lb.querySelectorAll('[role=option]')].map(o=>o.innerText.trim());
```

Evidence: RPT_ColMetricsOneRowAttr (72BEEE7FBD453A83AC851A8B1A84FFC4), rows = 地区 (8 elements), columns = Metric Names with 5 metrics, zh-CN. 行 (Rows) tab: L1 'Sort by' enumerated 7 options [地区 (ID), 地区 (DESC), Cost, 收益, 利润, DMCost111, DMCost2] (scrollHeight 204 === clientHeight 204, complete); picking Cost auto-filled L2 with 'Cost' and L2 was input.disabled === true. 列 (Columns) tab of the SAME dialog: L1 enumerated only the 5 metrics [Cost, 收益, 利润, DMCost111, DMCost2]; picking Cost auto-filled L2 with '东北' and L2 was input.disabled === false, enumerating the 8 ROW ELEMENTS [东北, 东南, 南, 西北, 西南, 中, 中-大西洋, Web] (scrollHeight 232 === clientHeight 232, complete) and accepting a deliberate change to 南.
## The Advanced Sort L1/L2 pair sits inside a shared .mstr-advanced-sort-twoLevelSelect wrapper that intercepts pointer events aimed at the rowContextSelect CONTAINER; click the inner input, and read the two distinct failure modes as state signals rather than as a missing control.

```text
# WRONG - the twoLevelSelect wrapper swallows it:
# playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect'
# RIGHT - target the inner input:
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect input'
# Failure-mode decoder:
#   'intercepts pointer events' -> you targeted the container, retry on the inner input
#   'element is not enabled'    -> L2 is genuinely disabled (degenerate row context), NOT a selector bug
# NOTE: L1 (.mstr-advanced-sort-metricSelect) is NOT affected - the container click works there.
```

Evidence: On RPT_ColMetricsOneRowAttr, `playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect'` failed with playwright 'div.mstr-advanced-sort-twoLevelSelect intercepts pointer events / retrying click action' until the 5s timeout, even though the container resolved and was reported 'visible, enabled and stable'. The DOM is <div class='mstr-advanced-sort-twoLevelSelect'> wrapping BOTH .mstr-advanced-sort-metricSelect (L1) and .mstr-advanced-sort-rowContextSelect (L2). Clicking the inner input instead worked on the Columns tab; on the Rows tab the same inner input failed differently, with 'element is not enabled' - because it carries the disabled attribute there.
## On a Library REPORT the Advanced Sort rule rides the saved object definition: after File > Save it survives a full cold reload and takes precedence on re-execution, with the arriving row order already sorted before any user interaction - unlike the dashboard surface where the sort persists per-user server-side with no save at all.

```text
// Persistence oracle that cannot be faked by a retained editor instance:
playwright-cli --raw eval '() => { window.__qaSentinel="s-"+Date.now(); return window.__qaSentinel; }'
// File > Save (TWO-CLICK): [data-feature-id="report-authoring-menubar-file-save"] span[role="button"]
//                         -> textarea.mstrmojo-UserCommentDialog-input -> .mstrmojo-Button.okBtn
// gate on the wire before judging: POST /api/model/reports/<id>/instances/save => 201
playwright-cli goto "$LIB/app"                      // drop the instance
playwright-cli goto "$LIB/app/<proj>/<obj>"         // cold re-execute (consumption view)
// sentinel must now be null, and the FIRST rendered row order must already reflect the rule
```

Evidence: RPT_ColMetricsOneRowAttr. Baseline (all 3 slots empty) row order 东北,东南,南,西北,西南,中,中-大西洋,Web with Cost 1961,1116,3875,902,470,2967,1840,2115. Committed Rows slot1 = [Cost, Cost, 降序] -> grid reordered to 南,中,Web,东北,中-大西洋,东南,西北,西南 (Cost 3875,2967,2115,1961,1840,1116,902,470, strictly descending). File > Save asserted on the wire: POST /api/model/reports/72BEEE7FBD453A83AC851A8B1A84FFC4/instances/save => 201. Planted window sentinel, navigated to /app (sentinel null = real reload), then cold-loaded the consumption view /app/<proj>/<obj> -> resolved to /K53--K46, 8 rows rendered with NO 'Data Retrieval Paused', and the ARRIVING order was already 南,中,Web,东北,中-大西洋,东南,西北,西南. Re-opened /edit, resumed, same order, and the Advanced Sort dialog re-displayed [Cost, Cost, 降序]. Deleting the rule + OK + a second File > Save (=> 201) restored the exact arrival baseline, re-verified after another cold reload with all 3 slots empty.
## The Advanced Sort Columns-tab two-level selector renders L1 metric names and L2 row-context paths that contain a literal '; ' in full, with no truncation-at-delimiter and no split-into-two-entries; the L2 row-context on a multi-row-attribute report IS itself a '; '-joined composite path, so '; ' is legitimately BOTH a metric-name substring and the L2 path join delimiter, and the product keeps them distinct.

```text
L1: getElementById(inp.getAttribute('aria-controls')) options => ['Cost','Revenue','Profit1','DMCost111','Cost; Total'] (5). L2 auto-fill after L1 pick: rowContextSelect input.value === '2020; San Diego; Southwest' (2x '; ', 3 segments), disabled===false; 33 options all delimCount===2.
```

Evidence: RPT_BCIN8337_DelimiterInLabelGrid (20FEE97A55493C23DFC2B1BAFEB402C3), Columns tab two-level selector. L1 metricSelect listbox (:r1:) enumerated exactly 5 metrics incl 'Cost; Total' (charcodes 67,111,115,116,59,32,84,111,116,97,108 => ';'+U+0020 space), scrollHeight 148===clientHeight 148, NOT split into Cost+Total and NOT truncated to Cost. L2 rowContextSelect listbox (:r3:) enumerated 33 row-context paths, one per grid row, each a '; '-joined COMPOSITE of the 3 row attributes (Year; Call Center; Region), e.g. '2020; San Diego; Southwest', '2020; Washington, DC; Mid-Atlantic'; every path had exactly 2 '; ' delimiters and 3 segments; scrollHeight 641===clientHeight 641. The committed readonly inputs read L1.value='Cost; Total' and L2.value='2020; San Diego; Southwest' in full.
## On the Year-on-columns Cost crosstab, Columns-tab Advanced Sort Cost keyed on Books; Central Descending reorders Year columns and the rule plus column order survive Edit with current selections; a reopen that stays on Rows looks empty.

```text
playwright-cli click '.ag-header-cell[col-id=20202cost6]' right; playwright-cli click 'a.mnu--xtab-sort-adv'; click Columns by exact innerText; click slot1 .mstr-advanced-sort-metricSelect, pick Cost; Criteria auto-fills Books; Central (click inner input to enumerate 32 tuples); set Direction Descending; click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'. After seamless /edit, read vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265 year headers (NOT ALL OBJECTS .ag-root[0]) then reopen Advanced Sort and switch to Columns before reading slots.
```

Evidence: Operator-confirmed report advanced sort FB98AE216C4E7C2620956FAF7FBD5FC1 consumption: rows Category>Region, columns Year 2020/2021/2022 with Cost. Columns-tab Sort-by complete list [Year, Cost] (sh==ch 64). Picking Cost enabled L2 Criteria with 32 Category; Region tuples (sh==ch 641) auto-filled Books; Central. Committing [Cost, Books; Central, Descending] via .mstr-advanced-sort-actions Primary OK reordered Year headers 2020,2021,2022 -> 2022,2021,2020 (Books Central cells 121216/97277/77012). After hover-open Edit with current selections (PUT .../instances/942CF485F84CF6A3B347BF8A2B232E65/renderMode 204 twice), vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265 kept the same year order. Editor dialog reopened on empty Rows tab; Columns tab still showed [Cost, Books; Central, Descending]. Did not File>Save. Cancel closed without mutating.
## A consumption Columns-tab Advanced Sort (metric + row-context Criteria + Direction) survives Edit with current selections: editor year-group order matches consumption and the dialog Columns slot retains the same Sort by / Criteria / Direction.

```text
playwright-cli click '.ag-header-cell[col-id="20202cost6"]' right; playwright-cli click '[data-qa-advsort="1"]'; click Columns; pick Sort by Cost (Criteria auto-fills first row-context, L2 enabled); Direction Descending; click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'. Then hover '.icon-v-down.edit-nav-arrow' and click .mstrd-EditItemContainer 'Edit with current selections' (never navbar-authoring-enter). Oracle: PUT .../instances/{id}/renderMode 204; editor year groups 2022,2021,2020; reopen dialog Columns slot1 [Cost, Books; Central, Descending].
```

Evidence: On Save As copy RPT_AdvancedSort oid 1AAD754F45451CB53588C49497024E57 consumption /K53--K46 (not /edit), columns Year 2020/2021/2022 > Cost. Right-click Cost leaf .ag-header-cell[col-id=20202cost6] opened Advanced Sort. Columns tab Sort by Cost auto-filled Criteria Books; Central (L2 enabled) and Direction Descending. OK reordered year groups 2020,2021,2022 -> 2022,2021,2020 (leaf col-ids 20222cost6,20213cost7,20204cost8). Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret. Click navigated this tab to .../K53--K46/edit. PUT .../instances/829E2BD3BA4428B0F6FF3E858B8C1EF9/renderMode 204 body {"mode":"edit"} twice; zero excludeData; zero /instances/save. Editor vizKey grid year order still 2022,2021,2020. Reopened Advanced Sort: Rows tab all empty; Columns tab slot1 still [Cost, Books; Central, Descending], L2 enabled. Cancel closed without mutating. Never File > Save onto source FB98AE216C4E7C2620956FAF7FBD5FC1.
## A consumption Columns-tab Advanced Sort (metric + row-context Criteria + Direction) survives Edit with current selections: editor year-group order matches consumption and the dialog Columns slot retains the same Sort by / Criteria / Direction.

```text
playwright-cli click '.ag-header-cell[col-id="20202cost6"]' right; playwright-cli click '[data-qa-advsort="1"]'; click Columns; pick Sort by Cost (Criteria auto-fills first row-context, L2 enabled); Direction Descending; click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'. Then mousemove off the caret, mousemove onto '.icon-v-down.edit-nav-arrow', and click .mstrd-EditItemContainer 'Edit with current selections' (never navbar-authoring-enter). Oracle: PUT .../instances/{id}/renderMode 204; editor year groups 2022,2021,2020; reopen dialog Columns slot1 [Cost, Books; Central, Descending].
```

Evidence: On Save As copy RPT_AdvancedSort oid 1AAD754F45451CB53588C49497024E57 consumption /K53--K46 (not /edit), columns Year 2020/2021/2022 > Cost. Right-click Cost leaf .ag-header-cell[col-id=20202cost6] opened Advanced Sort. Columns tab Sort by Cost auto-filled Criteria Books; Central (L2 enabled) and Direction Descending. OK reordered year groups 2020,2021,2022 -> 2022,2021,2020 (leaf col-ids 20222cost6,20213cost7,20204cost8). POST .../instances/6789723CE043D902EFFB70A86E629F55/manipulations 200. Hover .icon-v-down.edit-nav-arrow (leave 800,400 then 1613,24) opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret. Click navigated this tab to .../K53--K46/edit. PUT .../instances/6789723CE043D902EFFB70A86E629F55/renderMode 204 twice; zero excludeData; zero /instances/save. Editor vizKey grid year order still 2022,2021,2020. Reopened Advanced Sort: Rows tab all empty; Columns tab slot1 still [Cost, Books; Central, Descending], L2 enabled. Cancel closed without mutating. Never File > Save onto source FB98AE216C4E7C2620956FAF7FBD5FC1.
## The metric sort menu is the mstrmojo xtab cell/header menu — probe it by `.mstrmojo-ui-Menu-item.mnu--xtab-*`, never `.mstrmojo-ContextMenu`/`[class*=ContextMenu]`

A plain left-click on a metric column header does NOT sort (`aria-sort` stays `'none'`, no cells reorder). Quick-sort lives in the header/cell CONTEXT menu as inline `<a>` controls — NOT `li.item`, so an `li.item` scan returns `[]` and falsely reads as "menu failed to open". The `[class*=ContextMenu]` family likewise matches 0 on an open, fully-actionable menu. Detect the open menu via `.mstrmojo-ui-Menu` and enumerate items by their own `mnu--xtab-*` classes.

```text
playwright-cli click '<metric .ag-cell or .ag-header-cell>' right   # verb is `click <t> right`, NOT `rightclick`
# open-menu probe that WORKS (li.item / [class*=ContextMenu] both yield 0 and mislead):
[...document.querySelectorAll('.mstrmojo-ui-Menu-item')].filter(i => i.offsetHeight > 0)
  .map(i => ({ cls: i.className, text: (i.innerText||'').trim() }));
# items, asc/desc icon-only (select by CLASS):
#   .mnu--xtab-sort-asc / -desc / -all ('Sort All Values (Default)') / -within / -adv ('Advanced Sort ...')
```

Evidence: RPT_QuickSortReadyGrid (BF3D98DAD544B2A74E99F8B332D4743F) and RPT_RowMetricAllDataTypes (E6CAD3E20749ACEEFD8F83824C94A4D6), Library 26.07 report editor. A `[class*=ContextMenu]` probe returned `menuVisible:0` while the menu was open; `.mstrmojo-ui-Menu-item` returned the full live menu, and `.mnu--xtab-sort-adv` opened the dialog — proving the menu was live, not a stale twin.

## On a metrics-on-rows grid the sort items live on the metric NAME cell (`col-id=1`), not the metric VALUE cell (`col-id=2`)

Right-clicking the value cell opens a sort-less menu (Drill / Number Format / Copy Cell / Copy Cell with Header) and reads as a false UI_CONTROL_ABSENT. The metric-name cell in the same row opens the full sort menu.

```text
const root = document.querySelectorAll('.ag-root')[1];   // [0] is the ALL OBJECTS panel grid
const row = [...root.querySelectorAll('.ag-row')]
  .find(r => r.querySelector('.ag-cell[col-id="1"]')?.innerText.trim() === '<MetricName>');
row.querySelector('.ag-cell[col-id="1"]').setAttribute('data-qa-t', '1');
# then: playwright-cli click '[data-qa-t="1"]' right
```

## Opening the Advanced Sort dialog: the `a.mnu--xtab-sort-adv` anchor needs a REAL click, not a real-pointer gesture

`a.item.mnu--xtab-sort-adv` does NOT actuate under real-pointer mousemove/mousedown/mouseup (the menu just stays open, no dialog mounts) — the inverse of the File menubar, which needs the real-pointer gesture and ignores a plain selector click. Tag the anchor, then `playwright-cli click` the tag. The dialog root is `.mstrmojo-Editor.mstrmojo-AdvancedSortEditorReact` (inner `.mstr-advanced-sort.mstr-advanced-sort-wide`): a Rows/Columns axis toggle (`.mstr-toggle-group`), a `.mstr-advanced-sort-rulesPanel` of 3 numbered key slots (Order | Sort by | Criteria | Direction), a 'Sort metrics hierarchically' checkbox, Cancel/OK. Generic `[class*=Dialog]` / `[id^=mojo]` probes return `[]` while it is open.

```text
playwright-cli click '.ag-header-cell:has-text("Cost") >> nth=0' right
playwright-cli --raw eval '() => { const norm=s=>(s||"").replace(/\u00a0/g," ").trim(); const a=[...document.querySelectorAll("a")].find(e=>norm(e.textContent)==="Advanced Sort ..."); a.setAttribute("data-qa-advsort","1"); return !!a; }'
playwright-cli click '[data-qa-advsort="1"]'
# verify: document.querySelector('.mstrmojo-AdvancedSortEditorReact')
```

## The metric sort menu anchor moves with metric position on the column axis

Once an attribute sits on the columns axis, the metric sort menu lives on `.ag-header-group-cell[col-id="<n>_0"]` (innerText == metric name); the leaf `.ag-header-cell` is the attribute-ELEMENT row and yields a Drill-only menu (no `a.mnu--xtab-sort-adv`) — a false "sort control absent". A stale open menu clears with a plain left-click on any other header — no reload needed (the reload prescribed elsewhere needlessly discards session-local grid edits).

```text
playwright-cli click '.ag-header-group-cell[col-id="1_0"]' right   # exposes a.mnu--xtab-sort-adv
# stale-menu clear (cheaper than reload):
playwright-cli click '.ag-header-cell[col-id="<any-other>"]'
# gate on 0: [...document.querySelectorAll('.mstrmojo-ui-Menu')].filter(m=>m.offsetWidth>0).length
```

## Reading the Sort-by option list: resolve the listbox via `aria-controls` (NOT `aria-owns`), into the body-level portal, then rect-verify

The 'Sort by' combobox exposes its options listbox via `aria-controls`, NOT `aria-owns` (null even when expanded); both attributes are absent until the combobox is opened. Options mount in a single body-level `.mstr-rc-base-dropdown` portal OUTSIDE the modal subtree. A broad `[class*=option]` query — or scoping to `.mstr-multiselect-container [role=option]` — silently returns the left REPORT OBJECTS panel rows at `x:1`, a plausible-but-wrong decoy list. Resolve strictly via `getElementById(combo.getAttribute('aria-controls'))` and gate every option's rect INSIDE the listbox rect. The Sort-by list enumerates every row-attribute FORM (`<Attr> (ID)` / `<Attr> (DESC)` / `<Attr> (<Form>)`) plus every column-axis metric.

```text
const combo = document.querySelectorAll('.mstr-advanced-sort [role=combobox]')[0];  // open it first
const box = document.getElementById(combo.getAttribute('aria-controls'));           // aria-owns is NULL
const lr = box.getBoundingClientRect();
[...box.querySelectorAll('[role=option]')]
  .filter(o => { const r = o.getBoundingClientRect(); return r.x >= lr.x-2 && r.right <= lr.right+2; })
  .map(o => o.textContent.trim());
playwright-cli click '.mstr-advanced-sort-cancel-button'   # close WITHOUT mutating
```

Evidence: RPT_BCIN8337_MultiFormAttrGrid (658726ECDA4FEFBBEE3DE1B7876C4A9E) → `['Customer (ID)','Customer (Last Name)','Customer (First Name)','Revenue']`; RPT_ColMetricPositions (255A5542364D78ADA08A28ADD08EE337) → 10 options (5 row-attr forms + 5 metrics), byte-identical across 3 probes. `input[aria-haspopup=listbox]` per level: `[0]`=Sort by, `[1]`=Criteria, `[2]`=Direction.

## The selects ignore synthetic clicks — open them with a dispatched pointer/mouse sequence

`playwright-cli click` on `.mstr-advanced-sort-metricSelect input` leaves `aria-expanded=false` / `aria-controls=null` even with the input confirmed topmost and enabled. A dispatched MouseEvent sequence opens it immediately (`aria-expanded=true`, `aria-controls=':r1:'`). This is the report-editor analogue of the `open()` hover helper in [`../advanced-sort.md`](../advanced-sort.md).

```text
playwright-cli --raw eval '() => { const t=document.querySelectorAll(".mstr-advanced-sort-metricSelect input")[0]; for (const e of ["pointerover","mouseover","pointerdown","mousedown","pointerup","mouseup","click"]) t.dispatchEvent(new MouseEvent(e,{bubbles:true,cancelable:true,view:window})); }'
# then resolve options via inp.getAttribute('aria-controls') as above
```

## The Columns tab is a two-level selector: L1 metric (deduped by GUID), L2 row context

`.mstr-advanced-sort-metricSelect` is Level 1 (metric, under 'Sort by') and `.mstr-advanced-sort-rowContextSelect` is Level 2 (row context, under 'Criteria') — additive to the `rowContextSelect` note in [`../advanced-sort.md`](../advanced-sort.md). Both are readonly `input[aria-haspopup=listbox]`; options mount only on click and resolve ONLY via `aria-controls`. L1 is deduplicated by metric GUID, so its option count equals the grid's metric count — NEVER the row-context count. Read committed values off the readonly `input.value` (shared rule); Criteria auto-fills to the chosen metric. `.mstr-advanced-sort-rowContextSelect` exists ONLY on the Rows tab and a `Rows>0` Columns tab.

L1 dedup is a DEGENERATE oracle unless an attribute sits on the column axis — with only 'Metric Names' on columns each metric has exactly one row-context, so a working dedup and a missing dedup are indistinguishable. Move an attribute to Columns first, then each metric GUID repeats across column elements and L1 must still list each metric once.

```text
# make dedup observable: put an attribute on the column axis
playwright-cli click '.ag-header-cell[col-id=region2]' right
playwright-cli click 'a.mnu--move-unit'; playwright-cli click 'a.mnu--move-columns'
# grid now renders (#colElements x #metrics) metric header cells (col-id e.g. 'central2cost11');
# L2 for a metric then lists that attribute's elements, while L1 still lists each metric ONCE.
```

Evidence: RPT_ColMetricsMultiMetric (9AC710343D4A20135C5CAAA5890EBE46) — L1 = 5 metrics (listbox h=148), 1 after reducing the grid to 1 metric (h=36); L2 held 33 row-contexts in both; after Region→Columns, L2 for Cost listed the 8 Region elements and L1 still listed Cost/Revenue once each.

## What the Sort-by list offers by object type: custom groups and consolidations are metrics-only

A CUSTOM GROUP and a CONSOLIDATION on the row axis each expose sort INCONSISTENTLY across three surfaces, and neither is selectable as an Advanced Sort key:
- **REPORT OBJECTS editor-panel unit RMC:** a custom-group unit opens NO menu (0 items); a consolidation card opens NO context menu; an ordinary attribute/metric unit opens Sort Ascending/Descending + more.
- **Grid column-header RMC:** custom group → `Drill | Move | Add Attributes | Remove` (NO sort); consolidation → DOES offer `Sort Ascending | Sort Descending | Advanced Sort ...`; ordinary attribute → full sort menu.
- **Advanced Sort Rows-tab 'Sort by':** on the custom-group and consolidation grids the listbox offers ONLY the metrics (the group/consolidation is ABSENT as a key); on an attribute grid it offers the attribute WITH forms plus metrics.

So a consolidation is header-sortable but NOT selectable as an Advanced Sort key. Whether this is by-design or a defect is unadjudicated — capture it, do not assume. The cancel button is `.mstr-advanced-sort-cancel-button` (single `mstr-`, NOT `mstrd-`).

Evidence: RPT_BCIN8337_CustomGroupGrid (83E13DD80E469B281352ED9F2C792B93) and 'Consolidation grid' (DA31CFD1DE4567370C3937B1AC119111, Rows=[Seasons consolidation]) vs BaseReport (A74B3E90984298DA8CF62F90FF993096), Library 26.07.

## Advanced Sort builds its option lists FROM the axis items and degrades null-safely on an empty axis

With `Rows(3)` the Rows-tab 'Sort by' offers 10 options (5 row-axis items + 5 metrics); with `Rows(0)` the SAME listbox offers exactly the 5 metrics — no throw, no empty control, no block. The Rows tab still renders and stays default-active on a zero-item row axis. The one real divergence is the COLUMNS tab: `Rows(3)` renders `metricSelect + rowContextSelect + sortSelect` (enabled), but `Rows(0)` degrades to a DISABLED `.mstr-advanced-sort-orderSelect` + disabled `.mstr-advanced-sort-sortSelect` (`class 'select-disabled'`), because ordering the column axis needs a row context and there is none. Zero mojoAlerts, zero null-deref errors in either state.

```text
[...document.querySelectorAll(".mstr-advanced-sort-item .mstr-advanced-sort-select")]
  .map(s => ({ cls: s.className, disabled: (s.querySelector("[role=combobox],input")||s).getAttribute("disabled") }))
# Rows(0) => orderSelect+sortSelect both 'select-disabled' ; Rows(3) => metricSelect+rowContextSelect+sortSelect enabled
# NOTE: a bare it.querySelector('.mstr-advanced-sort-rowContextSelect') THROWS on a Rows(0) Columns tab.
```

Evidence: RPT_BCIN8337_EmptyRowAxis (1C886621314E88E9A27BE4B7B9C831A4, Rows=0) vs RPT_BCIN8337_NoSortGrid (C78AC468E04FBE2531D5ABAD4806C39F, Rows=3), same 5 column-axis metrics, no saved sort.

## The Columns-tab Sort-by listbox is a non-virtualized metric-inventory oracle for the column axis

Use it to PROVE a metric's presence/absence on the column axis — it enumerates the full sortable-metric set in one read and independently corroborates a `.ag-cell` tally without depending on ag-grid's two-axis virtualization, turning "I did not see it" into "the product does not offer it".

```text
playwright-cli click '.ag-header-cell:has-text("<AnyMetric>")' right; playwright-cli click 'a.mnu--xtab-sort-adv'
playwright-cli click '.mstrmojo-AdvancedSortEditorReact [role=tab]:has-text("Columns")'
# then open .mstr-advanced-sort-metricSelect and read options via aria-controls (rect-verified)
```

Evidence: RPT_ColMetricAllDataTypes (5C43B3454940FCD453BBC8865CCFC32D) — Columns-tab list = the 8 column-axis metrics, byte-identical to the `.ag-cell` col-id tally.

## Report-surface sort semantics and hazards

- **Columns-tab sort is correctly INERT with only 'Metric Names' on columns.** The Columns tab orders column-axis ATTRIBUTE elements; a metrics-only column axis has none to reorder, so OK commits and persists but reorders nothing — do NOT file this as a broken sort. Prove the mechanism is alive by adding an attribute to Columns (`Add to Columns`): Level-1 'Sort by' then gains that attribute's forms and the sort reorders its groups.
- **Removing a criteria-referenced row attribute wedges the report.** With a Columns-tab sort committed against a row-context element, removing that row attribute via `span.clear-icon` leaves the criteria dangling and the report fails to load with `DSSSQLEngine: ... COM interface error` and no in-place recovery (no header left to right-click back into Advanced Sort). SAFE ORDER: restructure axes FIRST, define the sort LAST. Recover with a full editor reload (`goto .../<objId>/K53--K46/edit`; session edits discarded, server object intact). ADDING a row attribute instead clears the now-invalid sort gracefully.
- **The modal tab state is sticky across reopen and does NOT follow the launch cell.** Always assert the active Rows/Columns tab before reading 'Sort by' — a sticky Columns tab makes an absent row-axis capability look present (a verdict-flipping trap). Switch tabs by EXACT innerText; Rows/Columns share `.rc_base_button_Primary__5f917e06` with OK, so a class-only click is a silent no-op.

```text
const m = document.querySelector('.mstrmojo-AdvancedSortEditorReact');
[...m.querySelectorAll('button')].filter(b => ['Rows','Columns'].includes(b.innerText.trim()))
  .map(b => ({ t: b.innerText.trim(), sel: b.getAttribute('aria-selected') }));   // assert BEFORE reading options
```

Evidence: RPT_ColMetricMultiRowAttr (FF46DFEF6A42543C75C8928082A766AF) — a metrics-only Columns sort committed and persisted yet reordered nothing; adding Region to Columns reordered its 8 groups. RPT_RowMetricAllDataTypes — a sticky Columns tab showed a 12-entry metric list; the Rows tab of the same dialog listed only `['Category (ID)','Category (DESC)']`.

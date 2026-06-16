// Dashboard attribute filter via the FILTER tab's "Add Filters" menu.
//
// On this env there is NO viz "Filter" drag-shelf — filters are added at the dashboard level:
// the left panel has DATASETS / FILTER tabs (same slot). Flow (user-guided, live-confirmed):
//   1. switch to the FILTER tab — a bare DIV "Filter" in the panel's `.mstrmojo-VIIconTabList`
//      (Editor | Filter | Format); overflow via `.mstrmojo-VIIconTabList-menuBtn`. Active FILTER
//      content exposes a `.fp-menu` ⋮ button.
//   2. open the panel menu `.fp-menu` (⋮).
//   3. click "Add Filters" → an attribute/metric checkbox picker.
//   4. select the attribute row: its label is `span.text` inside an `.item` row; clicking the row
//      adds the `selected` class.
//   5. click OK (`mstrmojo-Button-text` generic DIV → real mouse).
// See BRINGUP-NOTES. unselectFirstElement (p1-s26) handled separately below.
import { pierceMouseClick, evalValue } from './domHelpers.mjs'

const ok = (out) => out && out.status === 0

const FP_MENU_PRESENT = `!!(document.querySelector('.fp-menu') && document.querySelector('.fp-menu').getBoundingClientRect().width > 0)`

// Switch to the FILTER tab. The panel's tabs (Editor | Filter | Format) are bare DIVs (own-text ===
// tab name) inside a `.mstrmojo-VIIconTabList`. When the panel is too narrow the tabs collapse behind
// the `.mstrmojo-VIIconTabList-menuBtn` overflow button — fall back to clicking it, then the "Filter"
// entry. (The older `.filterPanel` selector does NOT switch tabs on this env.)
const SWITCH_TO_FILTER_TAB = `(function(){
  const norm=s=>(s||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();
  const own=el=>norm(Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(''));
  for(const list of document.querySelectorAll('.mstrmojo-VIIconTabList')){
    for(const el of list.querySelectorAll('*')){
      if(own(el)==='Filter' && el.getBoundingClientRect().width>0){el.click();return true;}}}
  const mb=Array.from(document.querySelectorAll('.mstrmojo-VIIconTabList-menuBtn')).find(b=>b.getBoundingClientRect().width>0);
  if(mb){mb.click();return 'menu';}
  return false;})()`

// DOM-click the first visible element whose normalized own-text === `text` (optional class token).
function clickByOwnTextExpr(text, clsToken) {
  return `(function(){
    function* walk(root){const els=root.querySelectorAll('*');for(const el of els){yield el;if(el.shadowRoot)yield* walk(el.shadowRoot);}}
    const norm=s=>(s||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();
    const own=el=>norm(Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(''));
    const want=${JSON.stringify(text)}, cls=${JSON.stringify(clsToken || '')};
    for(const el of walk(document)){const r=el.getBoundingClientRect();if(r.width<=0||r.height<=0)continue;
      if(own(el)===want && (!cls || (el.classList&&el.classList.contains(cls)))){el.click();return true;}}
    return false;})()`
}

// Select the picker row for `field`: find span.text==field, click its `.item` row if not already selected.
function selectPickerRowExpr(field) {
  return `(function(){
    function* walk(root){const els=root.querySelectorAll('*');for(const el of els){yield el;if(el.shadowRoot)yield* walk(el.shadowRoot);}}
    const norm=s=>(s||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();
    const own=el=>norm(Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(''));
    const want=${JSON.stringify(field)};
    let span=null;for(const el of walk(document)){if(el.tagName==='SPAN'&&el.classList.contains('text')&&own(el)===want){span=el;break;}}
    if(!span)return false;
    let row=span;while(row&&!(row.classList&&row.classList.contains('item')))row=row.parentElement;
    if(!row)return false;
    if(!row.classList.contains('selected'))row.click();
    return true;})()`
}

export async function dashboardFilter(args, ctx) {
  const cmd = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const fail = (where) => ({ status: 'fail', actual: `dashboardFilter failed at ${where}` })

  if (args.action === 'unselectFirstElement') return unselectFirstElement(args, ctx)

  // 1. ensure the FILTER tab is active (its content exposes .fp-menu).
  if (evalValue(ctx, FP_MENU_PRESENT) !== true) {
    if (evalValue(ctx, SWITCH_TO_FILTER_TAB) === 'menu') {
      cmd(['wait', '500'])
      evalValue(ctx, clickByOwnTextExpr('Filter'))
    }
  }
  let ready = false
  for (let i = 0; i < 8; i++) {
    if (evalValue(ctx, FP_MENU_PRESENT) === true) { ready = true; break }
    cmd(['wait', '600'])
  }
  if (!ready) return fail('open FILTER tab')

  // 2. open the filter-panel menu.
  if (!ok(cmd(['click', '.fp-menu']))) return fail('open .fp-menu')
  cmd(['wait', '800'])

  // 3. Add Filters -> attribute picker.
  if (evalValue(ctx, clickByOwnTextExpr('Add Filters')) !== true) return fail('click Add Filters')
  cmd(['wait', '1200'])

  // 4. select the attribute row.
  if (evalValue(ctx, selectPickerRowExpr(args.field)) !== true) return fail(`select "${args.field}" in picker`)
  cmd(['wait', '400'])

  // 5. OK (mstrmojo generic-DIV button -> real mouse).
  if (!pierceMouseClick(ctx, { text: 'OK', cls: 'mstrmojo-Button-text' })) return fail('click OK')
  if (!ok(cmd(['wait', '--load', 'networkidle']))) return fail('wait after OK')
  cmd(['wait', '1200'])
  return { status: 'ok' }
}

// p1-s26 — in the reopened (consumption) view, open the Airline Name filter's value picker and
// deselect its first element (user-guided, live-confirmed): funnel icon -> Filter Data panel ->
// filter title -> Select All -> uncheck the first row -> Apply. Result: FILTERS(1), first airline
// excluded from the grid. All these controls render in shadow DOM with generic DIV/SPAN buttons.
const FILTER_FUNNEL = '[class*=icon-tb_filter]'

const filterTitlePresentExpr = `(function(){
  function* walk(root){const els=root.querySelectorAll('*');for(const el of els){yield el;if(el.shadowRoot)yield* walk(el.shadowRoot);}}
  for(const e of walk(document)){if(e.classList&&e.classList.contains('mstrd-FilterItemTitle-filterTitle')&&e.getBoundingClientRect().width>0)return true;}
  return false;})()`

// Click the first visible element matching `cls` (token) whose normalized own-text === `text`.
// `viaButton` clicks the closest button ancestor (mstrd/mstr buttons need the button, not the label).
function clickClassTextExpr(cls, text, viaButton) {
  return `(function(){
    function* walk(root){const els=root.querySelectorAll('*');for(const el of els){yield el;if(el.shadowRoot)yield* walk(el.shadowRoot);}}
    const norm=s=>(s||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();
    const own=el=>norm(Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(''));
    const cls=${JSON.stringify(cls)}, want=${JSON.stringify(text)};
    for(const el of walk(document)){const r=el.getBoundingClientRect();if(r.width<=0||r.height<=0)continue;
      if(el.classList&&el.classList.contains(cls)&&own(el)===want){
        const t=${viaButton ? `el.closest('button,[role=button],.mstr-button')||el` : 'el'}; t.click(); return true;}}
    return false;})()`
}

// Click the first visible filter-value checkbox row (toggles it).
const uncheckFirstRowExpr = `(function(){
  function* walk(root){const els=root.querySelectorAll('*');for(const el of els){yield el;if(el.shadowRoot)yield* walk(el.shadowRoot);}}
  for(const el of walk(document)){if(el.classList&&el.classList.contains('mstrd-Checkbox-label')&&el.getBoundingClientRect().width>0){el.click();return true;}}
  return false;})()`

async function unselectFirstElement(args, ctx) {
  const cmd = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const fail = (where) => ({ status: 'fail', actual: `unselectFirstElement failed at ${where}` })

  // 1. ensure the Filter Data panel is open (funnel toggle), then open the filter's value picker.
  if (evalValue(ctx, filterTitlePresentExpr) !== true) { cmd(['click', FILTER_FUNNEL]); cmd(['wait', '1200']) }
  if (evalValue(ctx, clickClassTextExpr('mstrd-FilterItemTitle-filterTitle', args.field)) !== true) return fail('open filter value picker')
  cmd(['wait', '1200'])

  // 2. Select All, 3. uncheck the first element, 4. Apply.
  if (evalValue(ctx, clickClassTextExpr('mstr-panel-text', 'Select All')) !== true) return fail('Select All')
  cmd(['wait', '1000'])
  if (evalValue(ctx, uncheckFirstRowExpr) !== true) return fail('uncheck first element')
  cmd(['wait', '800'])
  if (evalValue(ctx, clickClassTextExpr('mstr-button-text', 'Apply', true)) !== true) return fail('Apply')
  if (!ok(cmd(['wait', '--load', 'networkidle']))) return fail('wait after Apply')
  cmd(['wait', '1500'])
  return { status: 'ok' }
}

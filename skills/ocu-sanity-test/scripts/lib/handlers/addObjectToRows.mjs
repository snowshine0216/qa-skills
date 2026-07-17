// Report editor: add an attribute/metric to the grid via the ALL OBJECTS panel.
// Live-walked on stg-env-58397 + tec-l-1265449: drag is blocked and right-click only yields the
// report-level menu under synthetic input — the reliable path is scope-to-type + search + invoking
// the row's React onDoubleClick (adds attributes to Rows / metrics to Metrics, like a user double-click).
//   1. Scope the panel to the object type. Preferred: the ALL OBJECTS type tree-select
//      (`.ant-select.ant-tree-select.tree-select-style`) — a dropdown of `.ant-select-tree-title`
//      nodes (Attributes / Metrics / …). This works at the panel ROOT *and* mid-state (e.g. after an
//      attribute was just added and the panel is still scoped to Attributes), which the older
//      "Shortcut, <type>." tile — present only at root — cannot do. Falls back to the shortcut tile
//      when the type tree-select is absent (older/other envs).
//   2. fill the panel search (`aria-label="Type text and hit enter to search."`) + Enter.
//   3. invoke React onDoubleClick on `.object-item-container[aria-label="<Kind>, <field>."]`.
// On Platform Analytics: "Year" attribute lives under A06. Time; "Actions" metric under M01. Telemetry.
// Search resolves each by its exact aria-label, disambiguating look-alikes (Local Year, Actions (agg), …).
import { evalValue } from './domHelpers.mjs'

const SEARCH_INPUT = 'input[aria-label="Type text and hit enter to search."]'
const TYPE_SELECT = '.ant-select.ant-tree-select.tree-select-style'
const HAS_TYPE_SELECT = `!!document.querySelector('${TYPE_SELECT}')`
// Normalize NBSP + whitespace (matching domHelpers' __norm) so the `=== typeLabel` idempotency and
// post-switch confirm don't miss on an NBSP/badge in the selection item.
const TYPE_SELECTED = `(() => { const e = document.querySelector('${TYPE_SELECT} .ant-select-selection-item'); return e ? e.textContent.replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim() : null; })()`
const DROPDOWN_OPEN = `!!document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')`

const clickTypeNodeExpr = (label) => `(() => {
  const dd = document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
  if (!dd) return 'no-dropdown';
  const t = [...dd.querySelectorAll('.ant-select-tree-title')].find(e => e.textContent.trim() === ${JSON.stringify(label)});
  if (!t) return 'no-node';
  (t.closest('.ant-select-tree-node-content-wrapper') || t).click();
  return 'ok';
})()`

function dblClickRowExpr(ariaLabel) {
  return `(() => {
    for(const e of document.querySelectorAll('.object-item-container')){
      if((e.getAttribute('aria-label')||'')===${JSON.stringify(ariaLabel)}){
        const pk=Object.keys(e).find(k=>k.startsWith('__reactProps$'));
        if(!pk||!e[pk].onDoubleClick) return 'no-handler';
        e[pk].onDoubleClick({preventDefault(){},stopPropagation(){},currentTarget:e,target:e,detail:2});
        return 'ok';}}
    return 'not-found';})()`
}

// Scope via the ALL OBJECTS type tree-select. Returns { status } like a handler; a 'fail' here is not
// fatal — scopeToType treats it as "this select isn't the type picker" and tries the shortcut tile.
async function scopeViaTypeSelect(ctx, run, typeLabel) {
  if (evalValue(ctx, TYPE_SELECTED) === typeLabel) return { status: 'ok' }
  if (run(['click', `${TYPE_SELECT} .ant-select-selector`]).status !== 0) {
    return { status: 'fail', actual: 'object-type dropdown not found' }
  }
  let open = false
  for (let i = 0; i < 8 && !open; i++) {
    open = evalValue(ctx, DROPDOWN_OPEN) === true
    if (!open) run(['wait', '300'])
  }
  if (!open) return { status: 'fail', actual: 'object-type dropdown did not open' }
  // Tree nodes can populate a beat after the dropdown container opens — retry, don't single-shot.
  let r = null
  for (let i = 0; i < 8 && r !== 'ok'; i++) {
    r = evalValue(ctx, clickTypeNodeExpr(typeLabel))
    if (r !== 'ok') run(['wait', '300'])
  }
  if (r !== 'ok') return { status: 'fail', actual: `object-type "${typeLabel}" not selectable (${r})` }
  let ok = false
  for (let i = 0; i < 8 && !ok; i++) {
    ok = evalValue(ctx, TYPE_SELECTED) === typeLabel
    if (!ok) run(['wait', '300'])
  }
  if (!ok) return { status: 'fail', actual: `object type did not switch to "${typeLabel}"` }
  run(['wait', '800'])
  return { status: 'ok' }
}

// Scope via the "Shortcut, <type>." tile, which exists only at the panel ROOT. If the panel is
// already scoped, skip the click — search works at any level.
async function scopeViaShortcut(ctx, run, shortcut) {
  const atRoot = evalValue(ctx, `[...document.querySelectorAll('[role=button],button')].some(e=>(e.getAttribute('aria-label')||'')===${JSON.stringify(shortcut)})`)
  if (atRoot === true) {
    if (run(['find', 'role', 'button', 'click', '--name', shortcut]).status !== 0) {
      return { status: 'fail', actual: `${shortcut} not found` }
    }
    run(['wait', '1200'])
  }
  return { status: 'ok' }
}

// Scope the ALL OBJECTS panel to `typeLabel` ("Attributes" | "Metrics") so the search that follows is
// restricted to that object type. TYPE_SELECT is not always the object-type picker: on some builds
// (live: 10.23.39.109) the panel's only `.ant-select.ant-tree-select.tree-select-style` is the FOLDER
// picker, whose dropdown never offers an Attributes/Metrics node. Matching the selector is therefore
// not proof of the right control — try it, and on failure fall through to the shortcut tile rather
// than giving up while a working path is still on screen.
async function scopeToType(ctx, run, typeLabel, shortcut) {
  let diag = null
  if (evalValue(ctx, HAS_TYPE_SELECT) === true) {
    const viaSelect = await scopeViaTypeSelect(ctx, run, typeLabel)
    if (viaSelect.status === 'ok') return viaSelect
    // Carry WHY the type-select path failed. If the product regresses (the dropdown stops opening,
    // say), that reason IS the finding — while the fall-through would otherwise bury it and report
    // only the downstream "row not found".
    diag = viaSelect.actual
    // Dismiss the abandoned dropdown — left open it overlays the panel and swallows later clicks.
    run(['press', 'Escape'])
    run(['wait', '300'])
  }
  const viaShortcut = await scopeViaShortcut(ctx, run, shortcut)
  return diag ? { ...viaShortcut, diag } : viaShortcut
}

export async function addObjectToRows(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const kind = args.kind ?? 'Attribute' // "Attribute" | "Metric"
  const typeLabel = kind === 'Metric' ? 'Metrics' : 'Attributes'
  const shortcut = kind === 'Metric' ? 'Shortcut, Metrics.' : 'Shortcut, Attributes.'

  const scoped = await scopeToType(ctx, run, typeLabel, shortcut)
  const withDiag = (actual) => (scoped.diag ? `${actual}; type-select path: ${scoped.diag}` : actual)
  if (scoped.status !== 'ok') return { ...scoped, actual: withDiag(scoped.actual) }

  if (run(['fill', SEARCH_INPUT, args.field]).status !== 0) return { status: 'fail', actual: 'panel search input not found' }
  run(['press', 'Enter'])
  run(['wait', '1500'])

  // Search results can be slow on busier envs (Tutorial project on tec labs took >6s) — poll
  // generously and re-press Enter midway in case the first one raced the panel init.
  const aria = `${kind}, ${args.field}.`
  let res = null
  for (let i = 0; i < 18; i++) {
    res = evalValue(ctx, dblClickRowExpr(aria))
    if (res === 'ok') break
    if (i === 8) { run(['fill', SEARCH_INPUT, args.field]); run(['press', 'Enter']) }
    run(['wait', '1000'])
  }
  if (res !== 'ok') return { status: 'fail', actual: withDiag(`add "${aria}" via dblclick failed (${res})`) }
  run(['wait', '1500'])
  return { status: 'ok' }
}

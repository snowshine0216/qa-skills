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

// Scope the ALL OBJECTS panel to `typeLabel` ("Attributes" | "Metrics") so the search that follows is
// restricted to that object type. Returns { status } like a handler.
async function scopeToType(ctx, run, typeLabel, shortcut) {
  if (evalValue(ctx, HAS_TYPE_SELECT) === true) {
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

  // Fallback: the "Shortcut, <type>." tile exists only at the panel ROOT. If the panel is already
  // scoped, skip the click — search works at any level.
  const atRoot = evalValue(ctx, `[...document.querySelectorAll('[role=button],button')].some(e=>(e.getAttribute('aria-label')||'')===${JSON.stringify(shortcut)})`)
  if (atRoot === true) {
    if (run(['find', 'role', 'button', 'click', '--name', shortcut]).status !== 0) {
      return { status: 'fail', actual: `${shortcut} not found` }
    }
    run(['wait', '1200'])
  }
  return { status: 'ok' }
}

export async function addObjectToRows(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const kind = args.kind ?? 'Attribute' // "Attribute" | "Metric"
  const typeLabel = kind === 'Metric' ? 'Metrics' : 'Attributes'
  const shortcut = kind === 'Metric' ? 'Shortcut, Metrics.' : 'Shortcut, Attributes.'

  const scoped = await scopeToType(ctx, run, typeLabel, shortcut)
  if (scoped.status !== 'ok') return scoped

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
  if (res !== 'ok') return { status: 'fail', actual: `add "${aria}" via dblclick failed (${res})` }
  run(['wait', '1500'])
  return { status: 'ok' }
}

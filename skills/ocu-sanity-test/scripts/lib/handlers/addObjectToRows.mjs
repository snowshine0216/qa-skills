// Report editor: add an attribute/metric to the grid via the ALL OBJECTS panel.
// Live-walked on stg-env-58397: drag is blocked and right-click only yields the report-level menu
// under synthetic input — the reliable path is search + invoking the row's React onDoubleClick
// (adds to Rows for attributes / Metrics for metrics, like a user double-click).
//   1. click "Shortcut, Attributes." (or Metrics) to scope the panel.
//   2. fill the panel search (`aria-label="Type text and hit enter to search."`) + Enter.
//   3. invoke React onDoubleClick on `.object-item-container[aria-label="Attribute, <field>."]`.
// Default project on this env is "Consolidated Education Project" (Year lives under Forecasting).
import { evalValue } from './domHelpers.mjs'

const SEARCH_INPUT = 'input[aria-label="Type text and hit enter to search."]'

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

export async function addObjectToRows(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const kind = args.kind ?? 'Attribute' // "Attribute" | "Metric"
  const shortcut = kind === 'Metric' ? 'Shortcut, Metrics.' : 'Shortcut, Attributes.'

  // The shortcut tile only exists at the panel ROOT; if the panel is already scoped (e.g. resume
  // mid-state shows the attribute folder list), skip the click — search works at any level.
  const atRoot = evalValue(ctx, `[...document.querySelectorAll('[role=button],button')].some(e=>(e.getAttribute('aria-label')||'')===${JSON.stringify(shortcut)})`)
  if (atRoot === true) {
    if (run(['find', 'role', 'button', 'click', '--name', shortcut]).status !== 0) {
      return { status: 'fail', actual: `${shortcut} not found` }
    }
    run(['wait', '1200'])
  }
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

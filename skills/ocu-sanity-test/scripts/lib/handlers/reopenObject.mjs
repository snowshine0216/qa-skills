// Reopen a saved object via quick-search. A freshly-saved dashboard is NOT in the "Date Viewed" home
// grid, so the old home-grid dossier-link walk never finds it. Instead type the name into the Library
// search box and click the matching `.mstrd-QuickSearchShortcutItem` result (its enclosing shortcut
// row carries the navigation handler). Live-confirmed on stg-env-58397. See BRINGUP-NOTES.
import { evalValue } from './domHelpers.mjs'

const SEARCH_INPUT = 'input[placeholder="Search"]'

// Click the quick-search result whose name === `name`. The clickable element is the enclosing
// `.mstrd-QuickSearchShortcutItem` row, not the `.mstrd-QuickSearchShortcutItem-name` label.
function clickSearchResultExpr(name) {
  return `(function(){
    const norm=s=>(s||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();
    const want=${JSON.stringify(name)};
    for(const el of document.querySelectorAll('.mstrd-QuickSearchShortcutItem-name')){
      if(norm(el.textContent)===want){
        let row=el;while(row&&!(row.classList&&row.classList.contains('mstrd-QuickSearchShortcutItem')))row=row.parentElement;
        (row||el).click();return true;}}
    return false;})()`
}

export async function reopenObject(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  const filled = run(['fill', SEARCH_INPUT, args.name])
  if (filled.status !== 0) return { status: 'fail', actual: `search box not found: ${filled.stderr}` }

  let opened = false
  for (let i = 0; i < 12; i++) {
    if (evalValue(ctx, clickSearchResultExpr(args.name)) === true) { opened = true; break }
    run(['wait', '600'])
  }
  if (!opened) return { status: 'fail', actual: `could not find search result "${args.name}" to reopen` }
  run(['wait', '--load', 'networkidle'])
  run(['wait', '2500'])
  return { status: 'ok' }
}

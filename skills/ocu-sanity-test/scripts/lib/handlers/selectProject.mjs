// Select the target project in the New Dashboard / New Report creation dialog.
// The dialog's project picker is an Ant Select (`.ant-select.project-selector`); clicking its
// `.ant-select-selector` opens a dropdown of `.ant-select-item-option` rows — one per project on the
// environment. Idempotent: if the picker already shows `name`, it's a no-op (a fresh dialog defaults
// to the last-used project, which may or may not already be the target). Live-walked on
// tec-l-1265449 (26.x): projects were "MicroStrategy Tutorial" (default), "Platform Analytics",
// "多语言 测试 project". Selecting a project reloads the dialog's dataset list for that project.
import { evalValue } from './domHelpers.mjs'

const PICKER = '.ant-select.project-selector'
const PROJECT_ALIASES = {
  'Platform Analysis': 'Platform Analytics',
}
// Normalize NBSP + collapse whitespace (MSTR labels use  ), matching domHelpers' __norm — an
// exact `=== name` against a raw trim() can miss when the selection item carries an NBSP or badge.
const SELECTED = `(() => { const e = document.querySelector('${PICKER} .ant-select-selection-item'); return e ? e.textContent.replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim() : null; })()`
const DROPDOWN_OPEN = `!!document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')`

const clickOptionExpr = (name) => `(() => {
  const dd = document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
  if (!dd) return 'no-dropdown';
  const o = [...dd.querySelectorAll('.ant-select-item-option')].find(e => e.textContent.trim() === ${JSON.stringify(name)});
  if (!o) return 'no-option';
  o.click(); return 'ok';
})()`

export async function selectProject(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const name = args.name
  if (!name) return { status: 'fail', actual: 'selectProject: no project name given' }
  const targetName = PROJECT_ALIASES[name] || name

  // Already on the target project — nothing to do.
  if (evalValue(ctx, SELECTED) === targetName) return { status: 'ok' }

  if (run(['click', `${PICKER} .ant-select-selector`]).status !== 0) {
    return { status: 'fail', actual: 'project picker not found' }
  }

  let open = false
  for (let i = 0; i < 8 && !open; i++) {
    open = evalValue(ctx, DROPDOWN_OPEN) === true
    if (!open) run(['wait', '300'])
  }
  if (!open) return { status: 'fail', actual: 'project dropdown did not open' }

  // Options can render a beat after the dropdown container opens — retry the click, don't single-shot.
  let clicked = false
  for (let i = 0; i < 8 && !clicked; i++) {
    clicked = evalValue(ctx, clickOptionExpr(targetName)) === 'ok'
    if (!clicked) run(['wait', '300'])
  }
  if (!clicked) return { status: 'fail', actual: `project option "${targetName}" not found` }

  let ok = false
  for (let i = 0; i < 8 && !ok; i++) {
    ok = evalValue(ctx, SELECTED) === targetName
    if (!ok) run(['wait', '300'])
  }
  if (!ok) return { status: 'fail', actual: `project did not switch to "${targetName}"` }

  run(['wait', '1000']) // the dialog reloads its dataset list for the newly selected project
  return { status: 'ok' }
}

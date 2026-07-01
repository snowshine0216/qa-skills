// Create a blank report from Library home. The Create New menu's "Report" row opens a click-triggered
// flyout (NOT plain menuitem like Dashboard). Live-walked chain on stg-env-58397 (26.x):
//   1. Create New (role button) -> dropdown menu.
//   2. REAL-mouse click the "Report" row at LEFT+30% of its text-wrapper (center/menuitem clicks do
//      NOT open the flyout; the trigger zone is the text side). Flyout = `.…-report-submenu` appears.
//      Flaky under menu-state drift -> retry loop, reopening the menu if a miss dismissed it.
//   3. DOM-click the flyout option whose `-submenu-item-title` === "Report" (plain .click() works
//      here — React handler; template picker renders SLOWLY, poll for it).
//   4. Click `button.blank-dossier-btn` (same stable class as Part 1's dashboard modal) -> editor.
//   Success = URL gains `isNew=true` (server-generated report GUID; not pre-constructable).
import { evalValue, mouseClickAt } from './domHelpers.mjs'
import { selectProject } from './selectProject.mjs'

const MENU_OPEN = `!!document.querySelector('.mstrd-DropdownMenu-main')`
const FLYOUT_OPEN = `!!document.querySelector('.mstrd-CreateDossierDropdownMenuContainer-report-submenu')`

// Left+30% point of the "Report" row text-wrapper (the flyout's trigger zone).
const REPORT_ROW_PT = `(() => {
  const n=s=>(s||'').replace(/\\s+/g,' ').trim();
  for(const e of document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-text-wrapper')){
    if(n(e.textContent)==='Report'&&e.getBoundingClientRect().width>0){
      const r=e.getBoundingClientRect();
      return {x:Math.round(r.x+r.width*0.3),y:Math.round(r.y+r.height/2)};}}
  return null;})()`

const CLICK_REPORT_OPTION = `(() => {
  const n=s=>(s||'').replace(/\\s+/g,' ').trim();
  for(const t of document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-submenu-item-title')){
    if(n(t.textContent)==='Report'){
      const c=t.closest('.mstrd-CreateDossierDropdownMenuContainer-report-submenu-item');
      (c||t).click();return true;}}
  return false;})()`

export async function createBlankReport(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  // 1+2. open the menu and the Report flyout (retry: a missed click can dismiss the menu).
  let flyout = false
  for (let i = 0; i < 5 && !flyout; i++) {
    if (evalValue(ctx, MENU_OPEN) !== true) {
      run(['find', 'role', 'button', 'click', '--name', 'Create New'])
      run(['wait', '1200'])
    }
    const pt = evalValue(ctx, REPORT_ROW_PT)
    if (!pt) continue
    mouseClickAt(ctx, pt.x, pt.y)
    for (let j = 0; j < 5 && !flyout; j++) {
      run(['wait', '400'])
      flyout = evalValue(ctx, FLYOUT_OPEN) === true
    }
  }
  if (!flyout) return { status: 'fail', actual: 'Report flyout did not open after retries' }

  // 3. DOM-click the "Report" option -> template picker (slow render).
  if (evalValue(ctx, CLICK_REPORT_OPTION) !== true) return { status: 'fail', actual: 'Report flyout option not found' }
  if (run(['wait', '.blank-dossier-btn']).status !== 0) {
    return { status: 'fail', actual: 'report template picker (.blank-dossier-btn) did not appear' }
  }

  // 3b. The "New Report" dialog holds a project picker (`.ant-select.project-selector`) alongside the
  //     Blank Report button. Point the report at the configured project (default "MicroStrategy
  //     Tutorial") BEFORE opening the editor. args.project falls back to ctx.config.webProject.
  const project = args.project ?? ctx.config?.webProject
  if (project) {
    const picked = await selectProject({ name: project }, ctx)
    if (picked.status !== 'ok') return { status: 'fail', actual: `project selection failed: ${picked.actual}` }
  }

  // 4. Blank Report -> editor.
  if (run(['click', '.blank-dossier-btn']).status !== 0) return { status: 'fail', actual: 'Blank Report click failed' }
  if (run(['wait', '--fn', `/isNew=true/.test(location.href)`]).status !== 0) {
    return { status: 'fail', actual: 'report editor did not open (no isNew=true in URL)' }
  }
  run(['wait', '--load', 'networkidle'])

  // 5. the editor body can intermittently render BLANK (chrome only — File/Format/View menus but no
  //    panels; observed live). Wait for real editor content ("Shortcut, Attributes." in ALL OBJECTS);
  //    if it never shows, one reload recovers it (confirmed live).
  const CONTENT = `[...document.querySelectorAll('[role=button],button')].some(e=>(e.getAttribute('aria-label')||'')==='Shortcut, Attributes.')`
  for (let attempt = 0; attempt < 2; attempt++) {
    let present = false
    for (let i = 0; i < 15 && !present; i++) {
      present = evalValue(ctx, CONTENT) === true
      if (!present) run(['wait', '1000'])
    }
    if (present) return { status: 'ok' }
    run(['reload'])
    run(['wait', '--load', 'networkidle'])
  }
  return { status: 'fail', actual: 'report editor content (ALL OBJECTS panel) never rendered, even after reload' }
}

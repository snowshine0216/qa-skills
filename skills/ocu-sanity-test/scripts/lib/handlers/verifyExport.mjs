import { rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { evalValue } from './domHelpers.mjs'
// Export a dashboard to Excel/PDF and capture the download. On this env (consumption view) the flow
// is: Share icon -> "Export to Excel"/"Export to PDF" -> an Export Settings dialog with a single
// "hot" Export button. agent-browser's `download <sel> <path>` clicks that button and saves the
// triggered download into the run's download dir (the browser's default dir is NOT the run dir, so
// this capture is required). For action:openObject, navigate to an object by name and read content.
// strategy-test refs: interaction-skills/ (downloads), domain-skills/bi-web/ (open object).

const SHARE_ICON = '[class*=icon-tb_share]'

// Is the named Share-menu item currently visible? (Used to avoid toggling an already-open menu shut.)
const menuItemVisibleExpr = (label) => `(() => {
  const norm=s=>(s||'').replace(/\\s+/g,' ').trim();
  for(const el of document.querySelectorAll('*')){ if(el.children.length) continue;
    if(norm(el.textContent)===${JSON.stringify(label)} && el.getBoundingClientRect().width>0) return true; }
  return false;
})()`
// The Export Settings dialog's commit button is the large hot/primary one. The PDF dialog also has a
// hot orientation toggle (no --lg), so require --lg to disambiguate (Excel + PDF both use --hot --lg).
const EXPORT_BTN = '.mstrd-Button--hot.mstrd-Button--lg'

export async function verifyExport(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  if (args.action === 'openObject') {
    const out = run(['find', 'text', args.name, 'click'])
    if (out.status !== 0) return { status: 'fail', actual: `object not found: ${args.name}` }
    run(['wait', '--load', 'networkidle'])
    const t = run(['get', 'text', 'body'])
    return { status: 'ok', text: t.stdout }
  }

  // 1. ensure the Share menu is OPEN with the export item visible. A previous export (back-to-back
  //    Excel->PDF) can leave the Share menu open, and a blind Share-icon click would TOGGLE it shut —
  //    so only click Share when the item isn't already visible.
  //    The menu's export section is populated asynchronously and can be slow (live on 10.23.39.109 it
  //    renders an "Exporting ... / Loading..." placeholder for ~10s first). Click Share exactly ONCE
  //    and then poll: re-clicking to "retry" toggles the menu shut and restarts that load, so the
  //    retry is what prevents the item from ever appearing.
  let menuOpen = evalValue(ctx, menuItemVisibleExpr(args.menu)) === true
  if (!menuOpen) {
    if (run(['click', SHARE_ICON]).status !== 0) return { status: 'fail', actual: 'Share icon not found' }
    for (let i = 0; i < 30 && !menuOpen; i++) {
      run(['wait', '1000'])
      menuOpen = evalValue(ctx, menuItemVisibleExpr(args.menu)) === true
    }
  }
  if (!menuOpen) return { status: 'fail', actual: `Share menu did not open (item "${args.menu}" not visible)` }

  // 2. choose the export type -> opens the Export Settings dialog.
  if (run(['find', 'text', args.menu, 'click']).status !== 0) return { status: 'fail', actual: `menu not found: ${args.menu}` }

  // 3. wait for the dialog's Export button, then click it AND capture the triggered download.
  if (run(['wait', EXPORT_BTN]).status !== 0) return { status: 'fail', actual: 'Export settings dialog did not appear' }
  // Name the file per part: every part shares one downloadDir, so a fixed name let part2's export
  // land on part1's file. Clear any stale `dest` first (--resume reuses runDir) — otherwise a broken
  // export whose CLI still exits 0 statSyncs the leftover bytes and reports a PASS.
  const name = `${ctx.part}-${args.format}.${args.format}`
  const dest = join(ctx.downloadDir, name)
  rmSync(dest, { force: true })
  const dl = run(['download', EXPORT_BTN, dest])
  if (dl.status !== 0) return { status: 'fail', actual: `download failed: ${dl.stderr || dl.stdout}` }

  let size = 0
  try {
    size = statSync(dest).size
  } catch {
    return { status: 'fail', actual: `no .${args.format} file at ${dest}` }
  }
  ctx.lastDownload = { size, name }
  return { status: 'ok', download: ctx.lastDownload }
}

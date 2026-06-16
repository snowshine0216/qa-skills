// Datasets panel → New Data → Sample Files (row) → check sample → Import → Save the dataset.
//
// On shadow-DOM envs (e.g. stg-env-58397) the catalog/table are custom-rendered: the Sample Files
// row only reacts to a real row .click() (not a text click), the File Samples table is in shadow DOM
// with checkbox-based selection (invisible to `wait --text`), and Import/Save are mstrmojo
// generic-DIV buttons (`mstrmojo-Button-text`) that need real mouse events. There are TWO "Save"
// buttons on screen (the dashboard toolbar Save + the catalog Save) — disambiguate the catalog one
// by its `mstrmojo-Button-text` class. All handled via domHelpers (shadow-pierce). See BRINGUP-NOTES.
import { pierceDomClick, pierceCheckRow, pierceMouseClick } from './domHelpers.mjs'

const ok = (out) => out && out.status === 0

export async function importAirlineSampleData(args, ctx) {
  const cmd = (a) => ctx.runCommand(a, { cwd: ctx.runDir })
  const fail = (where) => ({ status: 'fail', actual: `import failed at ${where}` })

  // 1. Open the data catalog.
  if (!ok(cmd(['find', 'text', 'New Data', 'click']))) return fail('open New Data')
  if (!ok(cmd(['wait', '--text', 'Sample Files']))) return fail('wait for Sample Files')

  // 2. Open the Sample Files catalog row (real row click, not the inner text span).
  if (!pierceDomClick(ctx, { contains: 'Sample Files', cls: 'mstr-datasource-custom-row' }))
    return fail('click Sample Files row')

  // 3. Select the sample via its row checkbox — the File Samples table is shadow DOM and loads
  //    async, so poll pierceCheckRow (which clicks the checkbox once the row exists).
  let selected = false
  for (let i = 0; i < 12; i++) {
    if (pierceCheckRow(ctx, args.sample)) {
      selected = true
      break
    }
    cmd(['wait', '800'])
  }
  if (!selected) return fail(`check sample "${args.sample}"`)
  cmd(['wait', '500'])

  // 4. Import → returns to the catalog with the table staged.
  if (!pierceMouseClick(ctx, { text: 'Import', cls: 'mstrmojo-Button-text' })) return fail('click Import')
  if (!ok(cmd(['wait', '--load', 'networkidle']))) return fail('wait after Import')
  cmd(['wait', '1500'])

  // 5. Save the dataset into the dashboard (catalog Save, NOT the toolbar Save).
  if (!pierceMouseClick(ctx, { text: 'Save', cls: 'mstrmojo-Button-text' })) return fail('click Save (dataset)')
  if (!ok(cmd(['wait', '--load', 'networkidle']))) return fail('wait after Save')
  cmd(['wait', '1500'])

  return { status: 'ok' }
}

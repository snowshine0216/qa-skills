// Save a new dashboard/report via the SaveAs dialog. Live-confirmed (bring-up 2026-06-04):
//   - the toolbar Save and the dialog Save are generic DIVs (NOT role=button), so target their
//     stable classes by CSS: `.mstrmojo-VIToolbar .save-button` and `.okButton`.
//   - the name <input> is `input.mstrmojo-SaveAsEditor-nameInput`; use `fill` (native clear+type)
//     because Ctrl+A does NOT clear MicroStrategy inputs.
//   - "Save in" defaults to "Shared Reports", so no folder selection is needed in the default case.
//   - success signal: the editor URL drops `?isNew=true` once the object is persisted with an id.
// Only the SaveAs dialog (and thus this handler) applies to a NEW object; saving an already-saved
// object saves in place with no dialog.
// strategy-test refs: domain-skills/library/ (save dialog), interaction-skills/ (content-anchored waits).

import { pierceMouseClick } from './domHelpers.mjs'

const NAME_INPUT = 'input.mstrmojo-SaveAsEditor-nameInput'
const SAVED_URL = '!/isNew=true/.test(location.href)'

export async function saveObject(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  // 1. open the SaveAs dialog. Dashboard editor: `.mstrmojo-VIToolbar .save-button` (generic DIV).
  //    Report editor: `button.save-btn` (React toolbar). Both open the SAME mstrmojo SaveAs dialog.
  let open = run(['click', '.mstrmojo-VIToolbar .save-button'])
  if (open.status !== 0) open = run(['click', '.save-btn'])
  if (open.status !== 0) return { status: 'fail', actual: `save-button click failed: ${open.stderr}` }

  // 2. wait for the dialog name input to render. Use agent-browser's native element wait (pierces
  //    shadow, retries, ~30s default) — the Save dialog + its folder tree can be slow to render, and
  //    a tight eval-poll races the daemon and misses it.
  const appeared = run(['wait', NAME_INPUT])
  if (appeared.status !== 0) return { status: 'fail', actual: 'Save dialog name input did not appear' }

  // 3. set the object name (fill = native clear+type; Ctrl+A does NOT clear MSTR inputs).
  const fill = run(['fill', NAME_INPUT, args.name])
  if (fill.status !== 0) return { status: 'fail', actual: `name fill failed: ${fill.stderr}` }

  // 4+5. commit + verify, with retry. The dialog Save is a generic mstrmojo DIV button (`.okButton`)
  //    that only reacts to a REAL mouse click — a CSS/DOM `click` is a silent no-op. The first click
  //    can also land while the dialog is still settling (observed live in the report editor: first
  //    real-mouse click no-op, second committed), so re-click if the dialog stays open. Success =
  //    editor URL drops ?isNew=true. "Save in" defaults to Shared Reports, no folder step needed.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!pierceMouseClick(ctx, { cls: 'okButton' })) {
      return { status: 'fail', actual: 'Save (okButton) not found to click' }
    }
    run(['wait', '4000'])
    const dialogGone = run(['wait', '--fn', `!document.querySelector('input.mstrmojo-SaveAsEditor-nameInput')`])
    if (dialogGone.status === 0) break
  }
  // Saving a dashboard with dataset + filter + narrative can take >15s — generous native wait.
  const saved = run(['wait', '--fn', SAVED_URL])
  if (saved.status !== 0) return { status: 'fail', actual: 'save did not complete (URL still has isNew=true)' }
  return { status: 'ok' }
}

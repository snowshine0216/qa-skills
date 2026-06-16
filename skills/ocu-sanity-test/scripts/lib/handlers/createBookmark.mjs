// Create a bookmark in the reopened (consumption) view: Bookmark icon -> "Add New" -> name input
// -> Save. The bookmark panel + input render in shadow DOM and the Save button is a generic mstrd
// button scoped to the input box. User-guided, live-confirmed. See BRINGUP-NOTES.
import { evalValue } from './domHelpers.mjs'

const NAME_INPUT = 'input.mstrd-BookmarkInputBox-input'

// Click the Save button inside the bookmark input box (avoids matching any other "Save" on the page).
const clickBookmarkSaveExpr = `(function(){
  function* walk(root){const els=root.querySelectorAll('*');for(const el of els){yield el;if(el.shadowRoot)yield* walk(el.shadowRoot);}}
  const norm=s=>(s||'').replace(/\\s+/g,' ').trim();
  const own=el=>norm(Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(''));
  for(const el of walk(document)){if(own(el)==='Save'&&el.closest&&el.closest('.mstrd-BookmarkInputBox')){(el.closest('button')||el).click();return true;}}
  return false;})()`

export async function createBookmark(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const fail = (where) => ({ status: 'fail', actual: `createBookmark failed at ${where}` })

  // 1. open the Bookmarks panel.
  if (run(['click', '[class*=icon-tb_bookmark]']).status !== 0) return fail('open Bookmarks')
  run(['wait', '1200'])

  // 2. "Add New" -> the name input box.
  if (run(['find', 'text', 'Add New', 'click']).status !== 0) return fail('Add New')
  if (run(['wait', NAME_INPUT]).status !== 0) return fail('bookmark name input did not appear')

  // 3. set the bookmark name.
  if (run(['fill', NAME_INPUT, args.name]).status !== 0) return fail('fill name')
  run(['wait', '400'])

  // 4. Save.
  if (evalValue(ctx, clickBookmarkSaveExpr) !== true) return fail('Save bookmark')
  run(['wait', '--load', 'networkidle'])
  run(['wait', '1500'])

  // return the page text so a textPresent assert can confirm the bookmark now appears.
  const body = run(['get', 'text', 'body'])
  return { status: 'ok', text: body.stdout }
}

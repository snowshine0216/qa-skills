// Report editor: resume paused data retrieval. The Resume control is the `.btn-wrapper` enclosing
// `.single-icon-library-resume` (strategy-test hierarchy-browse contract). It is a TOGGLE — click it
// exactly ONCE with a real mouse (a DOM .click() + real click double-toggles back to paused; observed
// live on stg-env-58397). Success = "Data Retrieval Paused" text gone from the page.
import { evalValue, mouseClickAt } from './domHelpers.mjs'

const PAUSED = `/Data Retrieval Paused/.test(document.body.innerText||'')`
const RESUME_PT = `(() => {
  const i=document.querySelector('.single-icon-library-resume');
  if(!i) return null;
  const b=i.closest('.btn-wrapper')||i;
  const r=b.getBoundingClientRect();
  if(r.width<=0) return null;
  return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};})()`

export async function resumeDataRetrieval(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  if (evalValue(ctx, PAUSED) !== true) return { status: 'ok' } // already running

  const pt = evalValue(ctx, RESUME_PT)
  if (!pt) return { status: 'fail', actual: 'Resume button (.single-icon-library-resume) not found' }
  mouseClickAt(ctx, pt.x, pt.y)

  for (let i = 0; i < 15; i++) {
    run(['wait', '1000'])
    if (evalValue(ctx, PAUSED) !== true) return { status: 'ok' }
  }
  return { status: 'fail', actual: 'still paused after Resume click' }
}

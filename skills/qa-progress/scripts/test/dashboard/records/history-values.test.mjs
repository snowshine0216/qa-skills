import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { admitApplicationRecords, applicationPaths, correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'
import { artifact } from '../script-outcomes/fixtures.mjs'
import { runInNewContext } from 'node:vm'
const render = history => {
  const context={}
  for (const name of ['render.js','record-view.js']) runInNewContext(readFileSync(new URL(`../../../lib/dashboard/assets/${name}`,import.meta.url),'utf8'),context)
  return context.qaRecordView.detailHtml({id:'synthetic',key:'synthetic',kind:'pull-request',revision:3,conflict:{active:false},selection:{state:'selected'},history})
}
it('shows saved structured outcome, class, reason and note separately from the correction explanation after Clear',()=>{
  const html=render([{action:'save',value:{outcome:'not-fixed',class:'script',reason:'historical <reason>',note:'historical <img src=x onerror=alert(1)>'},reason:'Correction explanation',revision:2,committedAt:'2026-10-30T04:00:00Z'},
    {action:'clear',reason:'Restore source',revision:3,committedAt:'2026-10-30T05:00:00Z'}])
  expect(html).toContain('not-fixed');expect(html).toContain('script')
  expect(html).toContain('historical &lt;reason&gt;')
  expect(html).toContain('historical &lt;img src=x onerror=alert(1)&gt;')
  expect(html).not.toContain('<img')
  expect(html).toContain('Correction explanation');expect(html).toContain('Correction cleared')
  const history=html.slice(html.indexOf('<ol class="correction-history">'))
  expect(history.indexOf('revision 2')).toBeLessThan(history.indexOf('revision 3'))
})
it('keeps legacy string outcomes understandable',()=>{
  expect(render([{action:'save',value:'ai-verify-pass',reason:'Legacy explanation',revision:2,committedAt:'2026-10-30T04:00:00Z'}])).toContain('Effective value → Passed')
})

it('preserves Save/Clear structured history and raw effective values through actual SQLite and fresh-process reopen',async()=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'structured-history-'))),dbPath=applicationPaths(root).dbPath
  try {
    await admitApplicationRecords({root,dbPath,sources:[artifact(root)]})
    const recordId='script:["synthetic-job","10","TC-1"]'
    const value={outcome:'not-fixed',class:'script',reason:'saved <reason>',note:'saved <img src=x onerror=alert(1)>'}
    const saved=correctRetainedRecord({dbPath,recordId,expectedRevision:1,mutationId:'save',value,reason:'Correction explanation'})
    const cleared=clearRetainedCorrection({dbPath,recordId,expectedRevision:saved.revision,mutationId:'clear',reason:'Restore raw'})
    const module=new URL('../../../lib/dashboard/record-store.mjs',import.meta.url).href
    const child=spawnSync(process.execPath,['--input-type=module','-e',`import {readRetainedRecord} from ${JSON.stringify(module)};console.log(JSON.stringify(readRetainedRecord({dbPath:process.argv[1],recordId:process.argv[2]})))`,dbPath,recordId],{cwd:root,encoding:'utf8',timeout:NODE_TIMEOUT_MS})
    expect(child.status,child.stderr).toBe(0)
    const reopened=JSON.parse(child.stdout)
    expect(reopened).toEqual(cleared);expect(reopened.effectiveValue).toEqual(reopened.rawValue)
    expect(reopened.history[0].value).toEqual(value)
    const html=render(reopened.history)
    expect(html).toContain('saved &lt;reason&gt;');expect(html).toContain('saved &lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('Correction explanation');expect(html).toContain('Correction cleared')
  } finally {rmSync(root,{recursive:true,force:true})}
},NODE_TIMEOUT_MS+5000)

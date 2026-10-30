import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'

it.each([
  ['blocked','not-reproducible','unknown',0], ['failed','env-down','unknown',0],
  ['pass','env-down','unknown',0], ['failed','alien-code','unknown',0],
  ['blocked','regression-found','unknown',0], ['pass','unknown','unknown',0],
  ['pass',null,null,0], ['blocked',null,'unknown',0], ['failed',null,'unknown',0],
  ['blocked','ENV-DOWN','env-down',0], ['failed','regression-found','regression-found',0],
  ['pass','not-reproducible','not-reproducible',1],
])('admitted %s/%s retains evidence and derives %s',async(outcome,code,expected,subset)=>{
  const f=await refinedFixture()
  try {
    const before=readFileSync(join(f.root,f.complete.path))
    const source=f.normalized({item:{outcome:'ai-verify-'+outcome,code,note:'Raw reason remains inspectable'}})
    await f.admit([source])
    const view=f.query(), selected=view.rtt.selectedIssues[0]
    expect(view.rtt.components).toMatchObject({[outcome]:1,notReproducible:subset})
    expect(selected).toMatchObject({outcome,code:expected,rawCode:code??(outcome==='pass'?null:'unknown'),
      note:'Raw reason remains inspectable',eventTime:'2026-10-27T02:00:00.000Z'})
    expect(view.rtt.details.at(-1)).toMatchObject({code:code??(outcome==='pass'?null:'unknown'),selection:'selected'})
    expect(view.rtt.reasons).toEqual(view.rtt.days[0].reasons)
    expect(view.span.rtt.notReproducible).toBe(subset)
    expect(view.days[0].rtt.notReproducible).toBe(subset)
    expect(view.span.rtt.completeTotal).toBeNull()
    expect(readFileSync(join(f.root,f.complete.path))).toEqual(before)
    expect(f.record().sourceRevisions.at(-1).item.code).toBe(code)
    const record=f.record(); await f.admit([source]); expect(f.record()).toEqual(record)
  } finally { f.close() }
})

it('canonical reasons follow owner correction, refresh conflict and clear without changing raw proof',async()=>{
  const f=await refinedFixture()
  try {
    await f.admit([f.normalized({id:'pass-subset',item:{outcome:'ai-verify-pass',code:'not-reproducible'}})])
    expect(f.query().rtt.components.notReproducible).toBe(1)
    const correct=value=>correctRetainedRecord({dbPath:f.appDbPath,recordId:f.record().id,
      expectedRevision:f.record().revision,mutationId:value,value,reason:'Exact owner outcome only'})
    correct('ai-verify-blocked')
    expect(f.query().rtt.selectedIssues[0]).toMatchObject({outcome:'blocked',code:'unknown',rawCode:'not-reproducible'})
    await f.admit([f.normalized({id:'wrong-family-refresh',observedAt:'2026-11-01T00:00:00Z',
      item:{outcome:'ai-verify-failed',code:'env-down'}})])
    expect(f.record().conflict.active).toBe(true)
    expect(f.query().rtt.selectedIssues[0]).toMatchObject({outcome:'blocked',code:'unknown',rawCode:'env-down'})
    correct('ai-verify-pass')
    expect(f.query().rtt.selectedIssues[0]).toMatchObject({outcome:'pass',code:null,rawCode:'env-down'})
    clearRetainedCorrection({dbPath:f.appDbPath,recordId:f.record().id,expectedRevision:f.record().revision,
      mutationId:'clear-reason',reason:'Restore raw outcome'})
    expect(f.query().rtt.selectedIssues[0]).toMatchObject({outcome:'failed',code:'unknown',rawCode:'env-down'})
    expect(f.query().rtt.components.notReproducible).toBe(0)
    expect(f.record().history.map(row=>row.action)).toEqual(['correct','correct','clear'])
  } finally { f.close() }
})

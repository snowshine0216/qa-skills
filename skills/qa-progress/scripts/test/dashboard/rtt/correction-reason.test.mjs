import { it, expect } from 'vitest'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'

it.each([
  ['absent',undefined,null,0],['null',null,null,0],['blank','',null,0],
  ['valid subset','not-reproducible','not-reproducible',1],
  ['wrong family','env-down','unknown',0],['explicit unknown','unknown','unknown',0],
])('one selected current pass reason controls every corrected copy: %s',async(_,code,expected,subset)=>{
  const f=await refinedFixture()
  try {
    await f.admit([f.normalized({id:'historical-subset',item:{outcome:'ai-verify-pass',code:'not-reproducible'}})])
    const current=f.normalized({id:'current-pass',observedAt:'2026-11-01T00:00:00Z',
      item:{outcome:'ai-verify-pass',code,note:'Current selected raw note'}})
    await f.admit([current])
    correctRetainedRecord({dbPath:f.appDbPath,recordId:f.record().id,expectedRevision:f.record().revision,
      mutationId:'current-pass-reason',value:'ai-verify-pass',reason:'Use current selected raw reason only'})
    const view=f.query(), record=f.record()
    expect(view.rtt.selectedIssues[0]).toMatchObject({outcome:'pass',code:expected,
      rawCode:code??null,note:'Current selected raw note',eventTime:'2026-10-27T02:00:00.000Z'})
    expect(view.rtt.components).toEqual({pass:1,failed:0,blocked:0,notReproducible:subset})
    expect(record.rtt.events.every(event=>event.effective.code===(code??null))).toBe(true)
    expect(view.rtt.details.some(event=>event.code==='not-reproducible')).toBe(true)
    await f.admit([current]); expect(f.record()).toEqual(record)
    clearRetainedCorrection({dbPath:f.appDbPath,recordId:record.id,expectedRevision:record.revision,
      mutationId:'clear-current-pass',reason:'Restore selected source reason'})
    expect(f.query().rtt.selectedIssues[0]).toMatchObject({outcome:'pass',code:expected,rawCode:code??null})
    expect(f.query().rtt.components.notReproducible).toBe(subset)
  } finally {f.close()}
})

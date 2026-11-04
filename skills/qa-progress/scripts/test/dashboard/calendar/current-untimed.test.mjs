import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { refinedFixture } from '../rtt/fixtures/refined-normalized.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { eventId, site } from '../rtt/fixtures/provider.mjs'
import { correctRetainedRecord, clearRetainedCorrection, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'

const assertCurrentTimed=(view,outcome)=>{
  expect(view.untimed.map(record=>record.id)).not.toContain(eventId('e2'))
  expect(view.days.every(day=>day.rtt.reason!=='UNTIMED_POPULATION_MEMBER')).toBe(true)
  expect(view.span.rtt.components[outcome]).toBe(1)
  expect(view.rtt.selectedIssues[0].eventTime).toBe('2026-10-27T02:00:00.000Z')
  expect(view.span.rtt.recordIds).toEqual(view.days[0].rtt.recordIds)
  expect(view.span.rtt.completeTotal).toBeNull()
  // D6: the complete current-label read proves the day (the removed-labels limit is a card footnote).
  expect(view.days[0].rtt.coverage.reason).toBe('CURRENT_LABEL_READ_COMPLETE')
  expect(view.days[0].rtt.status).toBe('complete')
}

it.each([['a-partial-original',false],['a-partial-original',true],['z-partial-original',false],['z-partial-original',true]])(
  'keeps superseded partial out of current backlog for %s reverse=%s',async(partialId,reverse)=>{
    const f=await refinedFixture({partialId,reverse})
    try{
      const bytes=readFileSync(join(f.root,f.partial.path),'utf8')
      const before=f.query();assertCurrentTimed(before,'passed')
      const old=before.rtt.details.find(event=>event.selection==='superseded-partial-proof')
      expect(old.eventTime).toBeNull()
      await f.admit([f.normalized()])
      const after=f.query();assertCurrentTimed(after,'blocked')
      const retained=after.rtt.details.find(event=>event.selection==='superseded-partial-proof')
      expect(retained).toMatchObject({eventTime:null,original:old.original,proofRefs:old.proofRefs})
      expect(retained.gaps.some(gap=>gap.code==='comments-truncated')).toBe(true)
      expect(readFileSync(join(f.root,f.partial.path),'utf8')).toBe(bytes)
    }finally{f.close()}
  })

const changeComment=(data,transform)=>({...data,observations:data.observations.map(observation=>({...observation,
  comments:{...observation.comments,entries:observation.comments.entries.map(transform)},
  issue:{...observation.issue,fields:{...observation.issue.fields,
    comment:{...observation.issue.fields.comment,comments:observation.issue.fields.comment.comments.map(transform)}}}}))})

it.each(['complete-only','partial-only','unbound','edited','clock-conflict','identity-conflict','unknown-later'])(
  'preserves genuine %s qualification and an independent proved issue',async kind=>{
    const f=await refinedFixture({admitInitial:false})
    try{
      if(kind==='partial-only')await f.admit([f.partial])
      else if(kind==='complete-only')await f.admit([f.complete])
      else await f.admit([f.partial,f.complete])
      const independent=f.original('independent99',data=>({...data,observations:data.observations.map(observation=>({...observation,
        issue:{...observation.issue,id:'99',key:'INDEPENDENT-99',self:`https://${site}/rest/api/3/issue/99`}}))}))
      await f.admit([independent])
      if(kind==='unbound')await f.admit([f.normalized({inputs:[]})])
      if(kind==='identity-conflict')await f.admit([f.normalized({item:{metadata:{provider:site,issueId:'999'}}})])
      if(['edited','clock-conflict','unknown-later'].includes(kind)){
        const source=f.original('uncertain-'+kind,data=>changeComment(data,comment=>({...comment,
          ...(kind==='edited'?{body:'ai-verify: pass — materially edited note'}:
            kind==='clock-conflict'?{created:'2026-10-27T11:00:00+0800'}:{id:'later',created:null})})))
        await f.admit([source])
      }
      const result=f.query()
      expect(result.rtt.selectedIssues.some(event=>event.identity.issueId==='99')).toBe(true)
      expect(result.span.rtt.completeTotal).toBeNull()
      if(kind==='complete-only'){
        expect(result.untimed).toEqual([])
        expect(result.span.rtt.components.passed).toBe(2)
      }else{
        expect(result.span.rtt.components.passed).toBe(1)
        expect(result.rtt.gaps.length).toBeGreaterThan(0)
        if(kind!=='clock-conflict')expect(result.untimed.map(record=>record.id)).toContain(eventId(kind==='unknown-later'?'later':'e2'))
        else expect(result.rtt.details.some(event=>event.gaps.some(gap=>gap.code==='immutable-event-conflict'))).toBe(true)
      }
    }finally{f.close()}
  })

it('preserves current backlog membership through correction, bound refresh, clear, replay and fresh reopen',async()=>{
  const f=await refinedFixture()
  try{
    const duplicate=f.original('equivalent-complete');await f.admit([duplicate])
    const initial=f.record()
    correctRetainedRecord({dbPath:f.appDbPath,recordId:initial.id,expectedRevision:initial.revision,
      mutationId:'current-owner',value:'ai-verify-pass',reason:'Synthetic owner correction'})
    const normalized=f.normalized();await f.admit([normalized])
    assertCurrentTimed(f.query(),'passed')
    expect(f.record().conflict.active).toBe(true)
    const current=f.record()
    clearRetainedCorrection({dbPath:f.appDbPath,recordId:current.id,expectedRevision:current.revision,
      mutationId:'current-clear',reason:'Restore selected raw without changing clock'})
    const cleared=f.record();await f.admit([normalized])
    expect(f.record()).toEqual(cleared)
    assertCurrentTimed(f.query(),'blocked')
    expect(cleared.history.map(event=>event.action)).toEqual(['correct','clear'])
    const output=execFileSync(process.execPath,[fileURLToPath(new URL('../rtt/fixtures/reopen.mjs',import.meta.url)),f.appDbPath],
      {encoding:'utf8',timeout:NODE_TIMEOUT_MS})
    const reopened=JSON.parse(output)
    expect(reopened.untimed).toEqual([])
    expect(reopened.span.rtt.components.blocked).toBe(1)
    expect(reopened.days.every(day=>day.rtt.reason!=='UNTIMED_POPULATION_MEMBER')).toBe(true)
  }finally{f.close()}
},NODE_TIMEOUT_MS+5000)

it('keeps a proved outside family outside even though its superseded original detail has a null clock',async()=>{
  const f=await refinedFixture()
  try{
    await f.admit([f.normalized()])
    const result=projectCalendar({...readCalendarEvidence({dbPath:f.appDbPath}),range:calendarRange('2026-10-26','2026-10-26')})
    expect(result.span.rtt.retainedCount).toBe(0)
    expect(result.untimed).toEqual([])
    expect(result.rtt.details.every(event=>event.selection==='outside-range')).toBe(true)
    expect(result.rtt.details.some(event=>event.eventTime===null)).toBe(true)
  }finally{f.close()}
})

import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { site } from './fixtures/provider.mjs'
import { listRetainedRecords, correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'

const changed=f=>f.original('alternate-clock',data=>({...data,observedAt:'2026-10-30T00:00:00Z',
  observations:data.observations.map(observation=>({...observation,observedAt:'2026-10-30T00:00:00Z',
    comments:{...observation.comments,entries:observation.comments.entries.map(comment=>({...comment,created:'2026-10-27T11:00:00+0800'}))}}))}))
const records=f=>listRetainedRecords({dbPath:f.appDbPath})
const assertExcluded=record=>{
  expect(record.eligibility.state).toBe('excluded')
  expect(record.eligibility.reason).toMatch(/proof|identity|clock|conflict/i)
  expect(record.summary).toMatchObject({passed:0,failed:0,blocked:0,timed:0,excluded:1})
  expect(record.rtt.gaps.some(gap=>gap.code==='immutable-event-conflict')).toBe(true)
}
const reopen=f=>JSON.parse(execFileSync(process.execPath,
  [fileURLToPath(new URL('./fixtures/proof-reopen.mjs',import.meta.url)),f.appDbPath],
  {encoding:'utf8',timeout:NODE_TIMEOUT_MS}))

it.each([false,true])('immutable clock conflict survives recency/order, correction, clear and fresh process: %s',async reverse=>{
  const f=await refinedFixture({admitInitial:false})
  try {
    const alternate=changed(f), sources=reverse?[alternate,f.complete]:[f.complete,alternate]
    const raw=sources.map(source=>readFileSync(join(f.root,source.path)))
    for(const source of sources) await f.admit([source])
    assertExcluded(f.record()); expect(f.record().eventTime).toBeNull()
    expect(f.record().rtt.events.map(event=>event.clock.original)).toEqual(expect.arrayContaining([
      '2026-10-27T10:00:00+0800','2026-10-27T11:00:00+0800']))
    correctRetainedRecord({dbPath:f.appDbPath,recordId:f.record().id,expectedRevision:f.record().revision,
      mutationId:'proof-correct',value:'ai-verify-blocked',reason:'Correction cannot change immutable proof'})
    assertExcluded(f.record())
    clearRetainedCorrection({dbPath:f.appDbPath,recordId:f.record().id,expectedRevision:f.record().revision,
      mutationId:'proof-clear',reason:'Clear cannot change immutable proof'})
    const before=f.record(); assertExcluded(before)
    const reopened=reopen(f)
    expect(reopened.records[0]).toEqual(before)
    expect(reopened.view.span.rtt.retainedCount).toBe(0)
    for(const source of sources) await f.admit([source])
    expect(f.record()).toEqual(before)
    sources.forEach((source,index)=>expect(readFileSync(join(f.root,source.path))).toEqual(raw[index]))
  } finally { f.close() }
},NODE_TIMEOUT_MS+5000)

it('same key/distinct IDs qualifies both records but preserves an independent issue',async()=>{
  const f=await refinedFixture({admitInitial:false})
  try {
    const identity=(id,key)=>f.original('issue-'+id,data=>({...data,observations:data.observations.map(observation=>({...observation,
      issue:{...observation.issue,id,key,self:`https://${site}/rest/api/3/issue/${id}`}}))}))
    for(const source of [f.complete,identity('99','OLD-1'),identity('101','INDEPENDENT-101')]) await f.admit([source])
    for(const record of records(f).filter(row=>row.key==='OLD-1')) assertExcluded(record)
    expect(records(f).find(row=>row.key==='INDEPENDENT-101').eligibility.state).toBe('included')
    expect(f.query().rtt.selectedIssues.map(row=>row.identity.issueId)).toEqual(['101'])
  } finally { f.close() }
})

it.each(['original','alternate','equivalent','key-move','different-site','refined'])('positive record proof remains eligible: %s',async kind=>{
  const f=await refinedFixture({admitInitial:false})
  try {
    const other=f.original('control-'+kind,data=>({...data,observations:data.observations.map(observation=>({...observation,
      observedAt:'2026-10-30T00:00:00Z',
      ...(kind==='different-site'?{site:'other.atlassian.net'}:{}),
      issue:{...observation.issue,...(kind==='key-move'?{key:'NEW-2'}:{}),
        ...(kind==='different-site'?{key:'OTHER-2',self:'https://other.atlassian.net/rest/api/3/issue/42'}:{})},
      comments:{...observation.comments,entries:observation.comments.entries.map(comment=>({...comment,
        created:kind==='alternate'?'2026-10-27T11:00:00+0800':'2026-10-27T02:00:00Z'}))}}))}))
    const sources=kind==='refined'?[f.partial,f.complete]:kind==='original'?[f.complete]:kind==='alternate'?[other]:[f.complete,other]
    for(const source of sources) await f.admit([source])
    expect(records(f).every(row=>row.eligibility.state==='included'&&row.summary.timed===1)).toBe(true)
    if(kind==='refined') expect(f.query().rtt.details.some(row=>row.selection==='superseded-partial-proof')).toBe(true)
  } finally { f.close() }
})

it('both E1/E2 generic records stay eligible while the span selects one issue winner',async()=>{
  const f=await refinedFixture({admitInitial:false})
  try {
    const earlier=f.original('earlier-event',data=>({...data,observations:data.observations.map(observation=>({...observation,
      comments:{...observation.comments,entries:observation.comments.entries.map(comment=>({...comment,id:'e1',created:'2026-10-26T10:00:00+0800'}))}}))}))
    await f.admit([earlier,f.complete])
    expect(records(f)).toHaveLength(2)
    expect(records(f).every(row=>row.eligibility.state==='included'&&row.summary.timed===1)).toBe(true)
    expect(f.query().rtt.selectedIssues).toHaveLength(1)
    expect(f.query().rtt.details.some(row=>row.selection==='outside-range')).toBe(true)
  } finally { f.close() }
})

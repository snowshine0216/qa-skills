import { it,expect } from 'vitest'
import { selectRetainedSource } from '../../../lib/dashboard/record-selection.mjs'
it('keeps arbitrary generic snapshot metadata untrusted without breaking source selection',()=>{
 const item={id:'pr:generic',key:'generic',stream:'script-fix',kind:'pull-request',eventTime:'2026-10-30T00:00:00Z',observedAt:'2026-10-30T04:00:00Z',pr:{facts:{detail:{state:'ok'}},confirmation:{state:'confirmed'}}}
 const rows=[1,2].map(revision=>({source_revision:revision,source_id:`generic-${revision}`,source_path:`generic-${revision}.json`,source_sha256:'a'.repeat(64),item_json:JSON.stringify(item)}))
 expect(()=>selectRetainedSource(rows)).not.toThrow()
 expect(selectRetainedSource(rows).state).toBe('equivalent-latest')
})
import { prMeaning, preferPrAnswer } from '../../../lib/dashboard/records/pr-selection.mjs'
const base=()=>({id:'pr:1',key:'repo#1',stream:'script-fix',kind:'pull-request',eventTime:'2026-10-30T00:00:00Z',
  pr:{repository:'repo',number:1,state:'closed',draft:false,mergedAt:'2026-10-30T00:00:00Z',facts:{detail:{state:'unavailable'}},
    confirmation:{state:'confirmed',gap:null,answer:{confirmed:{humanAssisted:true}},revision:'answer-1',recordedAt:'2026-10-30T04:00:00Z'},confirmationHistory:[]}})
it('excludes only operational readGap from confirmation meaning, preserving authority and unknown fields',()=>{
 const item=base(),outage={...item,pr:{...item.pr,confirmation:{...item.pr.confirmation,readGap:'LEDGER_UNAVAILABLE'}}}
 expect(prMeaning(outage)).toBe(prMeaning(item))
 for(const change of [{state:'unavailable'},{gap:'HUMAN_REVIEWER_REQUIRED'},{revision:'new'},{recordedAt:'new'},{answer:null},{futureAuthority:'unknown'}])
  expect(prMeaning({...outage,pr:{...outage.pr,confirmation:{...outage.pr.confirmation,...change}}})).not.toBe(prMeaning(item))
})
it('orders validated append prefixes but leaves divergent histories unordered in either input order',()=>{
 const first=base(),a={revisionId:'a'},b={revisionId:'b'},c={revisionId:'c'}
 const revisions=[[a],[a,b]].map(confirmationHistory=>({item:{...first,pr:{...first.pr,confirmationHistory}}}))
 expect(preferPrAnswer(revisions)).toEqual([revisions[1]])
 const fork={item:{...first,pr:{...first.pr,confirmationHistory:[a,c]}}}
 expect(preferPrAnswer([revisions[1],fork])).toEqual([revisions[1],fork])
 expect(preferPrAnswer([fork,revisions[1]])).toEqual([fork,revisions[1]])
})
it('separates only no-answer operational ledger availability from owner-answer meaning',()=>{
 const item=base(),confirmation={state:'none',gap:null,answer:null,revision:null,recordedAt:null}
 const absent={...item,pr:{...item.pr,confirmation,confirmationHistory:[]}}
 for(const gap of ['PR_SOURCE_LEDGER_UNAVAILABLE','PR_LEDGER_INVALID','PR_LEDGER_FAMILY_INVALID']){
  const outage={...absent,pr:{...absent.pr,confirmation:{...confirmation,state:'unavailable',gap}}}
  expect(prMeaning(outage)).toBe(prMeaning(absent))
  expect(outage.pr.confirmation).toMatchObject({state:'unavailable',gap})
  expect(prMeaning({...outage,pr:{...outage.pr,confirmationHistory:[{revisionId:'real-history'}]}})).not.toBe(prMeaning(absent))
  expect(prMeaning({...outage,pr:{...outage.pr,confirmation:{...outage.pr.confirmation,unknownAuthority:'preserved'}}})).not.toBe(prMeaning(absent))
 }
 for(const gap of ['HUMAN_REVIEWER_REQUIRED','INVALID_PR_ANSWER','INVALID_REQUEST','unknown'])
  expect(prMeaning({...absent,pr:{...absent.pr,confirmation:{...confirmation,state:'unavailable',gap}}})).not.toBe(prMeaning(absent))
})
import {selectHistory} from '../../../lib/dashboard/pr-measures/history.mjs'
it('compares every sanitized history field and never resolves a same-revision fork by time or source order',()=>{
 const original={snapshot:{value:'safe'},revisionId:'same',recordedAt:'2026-10-30T04:00:00Z',actor:'owner',digest:'digest'}
 for(const changes of [{snapshot:{value:'different'}},{recordedAt:'2026-10-30T05:00:00Z'},{actor:'other'},{digest:'different'}]){
  const candidates=[{sourceId:'z',history:[original]},{sourceId:'a',history:[{...original,...changes}]}]
  const before=JSON.stringify(candidates)
  expect(selectHistory(candidates)).toMatchObject({history:[],selection:{state:'ambiguous',sources:[]}})
  expect(selectHistory([...candidates].reverse()).history).toEqual([])
  expect(JSON.stringify(candidates)).toBe(before)
 }
})
it('partitions proven scopes without priority, retaining foreign branches and unbound candidates (pure internal comparator)', () => {
 const item=base(),a={revisionId:'a'},b={revisionId:'b'},c={revisionId:'c'}
 const revision=(scope,confirmationHistory)=>({scope,item:{...item,pr:{...item.pr,confirmationHistory}}})
 const a1=revision('A',[a]),a2=revision('A',[a,b]),b1=revision('B',[a]),b2=revision('B',[a,c])
 const scopeOf=revision=>revision.scope
 for(const inputs of [[a1,a2,b1],[b1,a2,a1]]) expect(preferPrAnswer(inputs,scopeOf)).toEqual(inputs.filter(row=>row!==a1))
 expect(preferPrAnswer([a1,a2,b1,b2],scopeOf)).toEqual([a2,b2])
 const fork=revision('A',[a,c])
 expect(preferPrAnswer([a1,a2,fork],scopeOf)).toEqual([a1,a2,fork])
 const unbound=revision(null,[a])
 expect(preferPrAnswer([a1,a2,unbound],scopeOf)).toEqual([a1,a2,unbound])
 expect(preferPrAnswer([a1,a2,b1])).toEqual([a2])
})

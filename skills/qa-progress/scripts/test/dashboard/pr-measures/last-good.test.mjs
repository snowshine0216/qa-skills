import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { liveSearchPage } from '../../../lib/sources/github-adapters.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { confirmationRecordId } from '../../../lib/confirm/records.mjs'
import { ledger, ledgerBytes, github, settled, providerRows, pull } from './fixtures.mjs'
async function scenario(run) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-last-good-'))), sourceRoot=join(root,'ledger'), requests=[]
  await ledger(sourceRoot)
  const state={title:'Changed successfully read PR facts',updatedAt:'2026-10-30T05:00:00Z',failed:false}
  const transport=github(sourceRoot,requests,{searchPage:liveSearchPage(args=>{
    requests.push(args)
    if(args.includes('search/issues'))return JSON.stringify({total_count:5,items:providerRows().map(item=>item.number===1?{...item,title:state.title,updated_at:state.updatedAt}:item)})
    const number=Number(args.at(-1).split('/').at(-1))
    if(state.failed && number===1)throw Object.assign(new Error('unavailable'),{stderr:'HTTP 503'})
    return JSON.stringify(pull(number))
  })})
  const dbPath=applicationPaths(root).dbPath,executor=createSyncExecutor({root,appDbPath:dbPath,sync:{rtt:null,github:transport}})
  const sync=async mutationId=>{
    executor.start({mutationId,syncStart:'2026-10-30',syncEnd:'2026-10-30',sourceIds:['github-automation-prs']})
    await settled(executor)
    return projectCalendar({...readCalendarEvidence({dbPath}),range:calendarRange('2026-10-30','2026-10-30')})
  }
  try {await run({state,sync,sourceRoot,dbPath,requests})}
  finally {executor.close();rmSync(root,{recursive:true,force:true})}
}
const firstPr=data=>data.pr.details.find(entry=>entry.number===1)
it('changed successful facts remain stale with original age and integer components after detail 503 and fresh-process reopen',async()=>{
  await scenario(async({state,sync,sourceRoot,dbPath,requests})=>{
    const before=ledgerBytes(sourceRoot),first=await sync('changed')
    expect(firstPr(first).confirmation.state).toBe('stale')
    expect(first.pr.span.tcFixRate).toMatchObject({k:1,n:2})
    expect(first.pr.span.confirmationCoverage).toMatchObject({k:3,n:5})
    state.failed=true;state.updatedAt='2026-10-30T06:00:00Z'
    const failed=await sync('failed')
    expect(firstPr(failed)).toMatchObject({facts:firstPr(first).facts,confirmation:firstPr(first).confirmation,
      observedAt:'2026-10-30T05:00:00Z',lastGoodObservedAt:'2026-10-30T05:00:00Z',readState:'unavailable'})
    expect(failed.pr.span.tcFixRate).toMatchObject({k:1,n:2})
    expect(failed.pr.span.confirmationCoverage).toMatchObject({k:3,n:5})
    expect(ledgerBytes(sourceRoot)).toEqual(before)
    expect(requests.every(args=>args.slice(0,3).join(' ')==='api -X GET')).toBe(true)
    const source=new URL('../../../lib/dashboard/record-store.mjs',import.meta.url).href
    const child=spawnSync(process.execPath,['--input-type=module','-e',`import {readCalendarEvidence} from ${JSON.stringify(source)};console.log(JSON.stringify(readCalendarEvidence({dbPath:process.argv[1]})))`,dbPath],{encoding:'utf8',timeout:NODE_TIMEOUT_MS})
    expect(child.status,child.stderr).toBe(0)
    const reopened=projectCalendar({...JSON.parse(child.stdout),range:calendarRange('2026-10-30','2026-10-30')})
    expect(reopened.pr).toEqual(failed.pr)
  })
})
it('a valid retained confirmation survives failure, while only a genuine new matching answer reconfirms changed facts',async()=>{
  await scenario(async({state,sync,sourceRoot})=>{
    state.title='Synthetic PR 1'
    const valid=await sync('valid')
    state.failed=true;state.updatedAt='2026-10-30T06:00:00Z'
    const failed=await sync('valid-failed')
    expect(firstPr(failed).confirmation.state).toBe('confirmed')
    expect(firstPr(failed).observedAt).toBe(firstPr(valid).observedAt)
    expect(failed.pr.span.tcFixRate).toMatchObject({k:4,n:6})
    state.failed=false;state.title='Changed successfully read PR facts';state.updatedAt='2026-10-30T07:00:00Z'
    const changed=await sync('changed')
    expect(firstPr(changed).confirmation.state).toBe('stale')
    const store=createEvidenceStore({fixtureRoot:sourceRoot}),previous=await store.read(confirmationRecordId(1))
    const latest=await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:previous.revisionId,
      sourceKey:'new-matching-owner-answer',payload:{...previous.snapshot,factsDigest:firstPr(changed).facts.factsDigest},actor:'synthetic-reporter',recordedAt:'2026-10-30T08:00:00Z'})
    state.failed=true;state.updatedAt='2026-10-30T09:00:00Z'
    const reconfirmed=await sync('new-answer-on-failed-read')
    expect(firstPr(reconfirmed)).toMatchObject({confirmation:{state:'confirmed',revision:latest.revisionId},observedAt:'2026-10-30T07:00:00Z'})
    expect(reconfirmed.pr.span.tcFixRate).toMatchObject({k:4,n:6})
    expect(reconfirmed.pr.span.confirmationCoverage).toMatchObject({k:4,n:5})
  })
})
it('does not replace a retained unknown observation clock with an older ledger or newer search clock on failure',async()=>{
  await scenario(async({state,sync,dbPath})=>{
    state.updatedAt=null
    const first=await sync('unknown-observation')
    expect(firstPr(first).observedAt).toBeNull()
    state.failed=true;state.updatedAt='2026-10-30T06:00:00Z'
    await sync('failed-unknown-observation')
    const sources=readCalendarEvidence({dbPath}).sources
    const failed=sources.flatMap(source=>source.envelope?.prEvidence?.entries ?? []).find(entry=>entry.number===1 && entry.readState==='unavailable')
    expect(failed.observedAt).toBeNull()
    expect(failed.lastGoodObservedAt).toBeNull()
  })
})

import { renameSync, readFileSync, writeFileSync } from 'node:fs'
import { retainedPrs } from '../../../lib/dashboard/pr-measures/last-good.mjs'
import { acquirePrs } from '../../../lib/dashboard/pr-measures/acquire.mjs'
import { scenario as policyScenario, guardCases, changedEvidence } from './fixtures/policy-continuity.mjs'
import { histories, safeEntry, familyPath } from './fixtures/history-cases.mjs'
for(const policy of ['new-owner',null])for(const stale of policy===null?[false]:[false,true])
it(`requalifies only a genuine ${stale?'stale':'matching'} answer after separately synchronized policy ${policy}`,async()=>{
 await policyScenario(async({initial,current,sourceRoot,transport,sync,append,bytes,dbPath})=>{
  expect(current.pr.span.confirmationCoverage).toMatchObject({k:0,n:5})
  expect(histories(current)).toEqual(histories(initial))
  expect(firstPr(current).confirmation.state).toBe('ambiguous')
  transport.approvedReviewer='new-owner'
  const original=firstPr(initial),next=await append({reviewer:'new-owner',
   ...(stale?{factsDigest:'genuine-stale-answer-digest'}:{}),confirmed:{...original.confirmation.answer.confirmed,humanAssisted:false}})
  const before=bytes(),answer=await sync('approved-answer'),entry=firstPr(answer)
  expect(answer.pr.span.confirmationCoverage).toMatchObject({k:stale?0:1,n:5})
  expect(answer.pr.span.tcFixRate).toMatchObject({k:stale?0:3,n:stale?0:4})
  expect(answer.pr.days[0].confirmationCoverage).toEqual(answer.pr.span.confirmationCoverage)
  expect(entry.confirmation).toMatchObject({state:stale?'stale':'confirmed',revision:next.revisionId,recordedAt:next.recordedAt})
  expect(entry.confirmationHistory).toEqual([...original.confirmationHistory,safeEntry(next)])
  expect(entry.suggestionHistory).toEqual(original.suggestionHistory)
  expect(entry.facts).toEqual(original.facts);expect(entry.observedAt).toBe('2026-10-30T04:00:00Z')
  renameSync(sourceRoot,`${sourceRoot}.preserved`);const outage=await sync('outage')
  expect(histories(outage)).toEqual(histories(answer))
  expect(outage.pr.span).toEqual({...answer.pr.span,exclusions:answer.pr.span.exclusions.map(value=>
   value.recordId===answer.pr.details.find(pr=>pr.number===5).recordId?{...value,state:'unavailable'}:value)})
  expect(firstPr(outage).currentRead.confirmation.readGap).toBe('PR_SOURCE_LEDGER_UNAVAILABLE')
  renameSync(`${sourceRoot}.preserved`,sourceRoot);const restored=await sync('restored')
  expect(histories(restored)).toEqual(histories(answer));expect(firstPr(restored).currentRead.confirmation).toEqual(entry.currentRead.confirmation)
  expect(bytes()).toEqual(before)
  const module=new URL('../../../lib/dashboard/record-store.mjs',import.meta.url).href
  const child=spawnSync(process.execPath,['--input-type=module','-e',`import {readCalendarEvidence} from ${JSON.stringify(module)};console.log(JSON.stringify(readCalendarEvidence({dbPath:process.argv[1]})))`,dbPath],{encoding:'utf8',timeout:NODE_TIMEOUT_MS})
  expect(child.status,child.stderr).toBe(0)
  expect(projectCalendar({...JSON.parse(child.stdout),range:calendarRange('2026-10-30','2026-10-30')}).pr).toEqual(restored.pr)
 },policy)
},NODE_TIMEOUT_MS+5000)
it('exposes only bound identified histories from agreed authority-only ambiguity without mutating inputs',async()=>{
 await policyScenario(async({evidence,descriptor,initial})=>{
  const input=evidence(),before=structuredClone(input),value=retainedPrs(input,descriptor).find(pr=>pr.number===1)
  expect(value).toEqual({repository:'mstr-kiai/web-dossier',number:1,
   suggestionHistory:firstPr(initial).suggestionHistory,confirmationHistory:firstPr(initial).confirmationHistory})
  expect(input).toEqual(before)
 })
})
for(const guard of guardCases)for(const candidate of [0,1])it(`rejects history continuity when candidate ${candidate} has ${guard}`,async()=>{
 await policyScenario(async({evidence,descriptor,append,transport,initial})=>{
  const input=changedEvidence(evidence(),guard,candidate)
  expect(retainedPrs(input,descriptor).some(pr=>pr.number===1)).toBe(false)
  const next=await append({reviewer:'new-owner',confirmed:firstPr(initial).confirmation.answer.confirmed})
  const acquired=await acquirePrs(transport,descriptor,input),entry=acquired.entries.find(pr=>pr.number===1)
  expect(entry.confirmationHistory).toEqual([safeEntry(next)])
  expect(entry.confirmation).toMatchObject({state:'confirmed',revision:next.revisionId})
  expect(entry.observedAt).toBe('2026-10-30T04:00:00Z')
 })
})

it('keeps acknowledged confirmation forks unresolved after policy ambiguity and a real suffix on one branch',async()=>{
 const {scenario}=await import('./fixtures/equal-clock.mjs')
 await scenario(async({sync,append,sourceRoot,transport,evidence})=>{
  const initial=await sync('initial'),original=firstPr(initial),path=familyPath(sourceRoot,'confirmation',1),bytes=readFileSync(path)
  const a=await append({confirmed:{...original.confirmation.answer.confirmed,humanAssisted:false}})
  await sync('branch-a');writeFileSync(path,bytes)
  const b=await append({confirmed:{...original.confirmation.answer.confirmed,tcsFixedCount:2}})
  const fork=await sync('branch-b')
  expect(fork.pr.span.confirmationCoverage).toMatchObject({k:3,n:5})
  transport.approvedReviewer='new-owner';await sync('policy-only')
  const c=await append({reviewer:'new-owner'})
  const current=await sync('one-branch-suffix'),entry=firstPr(current)
  expect(current.pr.span.confirmationCoverage).toMatchObject({k:0,n:5})
  expect(current.pr.span.tcFixRate).toMatchObject({k:0,n:0})
  expect(entry.confirmation.state).toBe('ambiguous')
  expect(entry.historySelection.confirmation.state).toBe('ambiguous')
  const retained=evidence().sources.flatMap(source=>source.envelope.prEvidence.entries).filter(pr=>pr.number===1)
  for(const revision of [a,b,c])expect(retained.some(pr=>pr.confirmationHistory.some(e=>e.revisionId===revision.revisionId))).toBe(true)
  expect(retained.every(pr=>!pr.confirmationHistory.some(e=>e.revisionId===a.revisionId) ||
   !pr.confirmationHistory.some(e=>e.revisionId===b.revisionId))).toBe(true)
 })
})

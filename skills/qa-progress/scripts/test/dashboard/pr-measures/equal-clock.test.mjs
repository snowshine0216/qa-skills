import { it, expect } from 'vitest'
import { renameSync, writeFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { confirmationRecordId } from '../../../lib/confirm/records.mjs'
import { captureGithub, assertCapturedGithub } from '../../../lib/dashboard/pr-measures/capability.mjs'
import { github } from './fixtures.mjs'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { scenario, calendar, captureInto } from './fixtures/equal-clock.mjs'
const components = (value,k=4,n=5,tcK=4,tcN=6) => {
  expect(value.pr.span.confirmationCoverage).toMatchObject({k,n})
  expect(value.pr.span.tcFixRate).toMatchObject({k:tcK,n:tcN})
  expect(value.pr.days[0].confirmationCoverage).toMatchObject({k,n})
  expect(value.pr.days[0].tcFixRate).toMatchObject({k:tcK,n:tcN})
}
function exactStates(value,evidence,outage=false) {
  for(const entry of value.pr.details){
    const record=evidence.records.find(record=>record.id===entry.recordId)
    expect(record.selection.state).not.toBe('ambiguous')
    expect(record.selection.currentRevision).not.toBeNull()
    expect(entry.confirmation.state).toBe(entry.number<5?'confirmed':outage?'unavailable':'none')
    expect(entry.confirmation.gap).toBe(entry.number===5 && outage?'PR_SOURCE_LEDGER_UNAVAILABLE':null)
    expect(entry.confirmation.readGap).toBe(entry.number<5 && outage?'PR_SOURCE_LEDGER_UNAVAILABLE':undefined)
  }
}
const originals = value => value.pr.details.map(({number,facts,observedAt,confirmationHistory,suggestionHistory,confirmation})=>
  ({number,facts,observedAt,confirmationHistory,suggestionHistory,answer:confirmation.answer,revision:confirmation.revision,recordedAt:confirmation.recordedAt}))
it('retains unchanged-clock facts, answers and complete histories through ledger outage, restoration and a fresh process',async()=>{
  await scenario(async({sync,sourceRoot,bytes,dbPath,attempt,evidence})=>{
    const before=bytes(),initial=await sync('initial'),saved=originals(initial)
    components(initial);exactStates(initial,evidence());expect(initial.pr.details).toHaveLength(5)
    renameSync(sourceRoot,`${sourceRoot}.preserved`)
    const outage=await sync('outage')
    components(outage);exactStates(outage,evidence(),true);expect(originals(outage)).toEqual(saved)
    expect(outage.pr.details.every(entry=>entry.currentRead.confirmation.readGap==='PR_SOURCE_LEDGER_UNAVAILABLE' || entry.currentRead.confirmation.gap==='PR_SOURCE_LEDGER_UNAVAILABLE')).toBe(true)
    expect(attempt().sources[0].receipt.action).toContain('Confirmation source unavailable')
    expect(attempt().sources[0].state).toBe('partial')
    renameSync(`${sourceRoot}.preserved`,sourceRoot)
    const restored=await sync('restored')
    components(restored);exactStates(restored,evidence());expect(originals(restored)).toEqual(saved)
    expect(restored.pr.details.every(entry=>!entry.currentRead.confirmation.readGap && !entry.currentRead.confirmation.gap)).toBe(true)
    expect(attempt().sources[0].receipt.action).not.toContain('Confirmation source unavailable')
    expect(attempt().sources[0].state).toBe('succeeded')
    expect(evidence().sources.some(source=>source.envelope.prEvidence.entries.some(entry=>entry.confirmation.readGap))).toBe(true)
    expect(bytes()).toEqual(before)
    const module=new URL('../../../lib/dashboard/record-store.mjs',import.meta.url).href
    const child=spawnSync(process.execPath,['--input-type=module','-e',`import {readCalendarEvidence} from ${JSON.stringify(module)};console.log(JSON.stringify(readCalendarEvidence({dbPath:process.argv[1]})))`,dbPath],{cwd:sourceRoot,encoding:'utf8',timeout:NODE_TIMEOUT_MS})
    expect(child.status,child.stderr).toBe(0)
    const reopenedEvidence=JSON.parse(child.stdout),reopened=calendar(reopenedEvidence)
    exactStates(reopened,reopenedEvidence);expect(reopened.pr).toEqual(restored.pr)
    components(await sync('replay'));expect(originals(await sync('replay-again'))).toEqual(saved)
  })
},NODE_TIMEOUT_MS+5000)

for (const input of ['record','unconfirmed-record','malformed','unreadable','family','repository','number','owner','attestation','typed'])
it(`quarantines ${input} at an unchanged provider clock without erasing trusted histories`,async()=>{
  await scenario(async({sync,sourceRoot,append,attempt,state})=>{
    const initial=await sync('initial'),saved=originals(initial),path=join(sourceRoot,`${confirmationRecordId(input==='unconfirmed-record'?5:1)}.json`)
    if (input==='record') renameSync(path,`${path}.preserved`)
    else if (input==='unconfirmed-record') expect(existsSync(path)).toBe(false)
    else if (input==='malformed') writeFileSync(path,'{malformed')
    else if (input==='unreadable') {renameSync(path,`${path}.preserved`);mkdirSync(path)}
    else await append({family:{type:'wrong-family'},repository:{repository:'wrong/repository'},number:{number:99},owner:{reviewer:'wrong'},attestation:{sourceRef:''},typed:{confirmed:{kind:'ai-fix'}}}[input])
    const current=await sync('quarantine')
    components(current);expect(originals(current)).toEqual(saved);expect(current.pr.details).toHaveLength(5)
    if (input!=='unconfirmed-record') {
      expect(current.pr.details.find(entry=>entry.number===1).currentRead.confirmation.readGap).toBeTruthy()
      expect(attempt().sources[0].receipt.action).toContain('Confirmation source unavailable')
    }
    state.title='Genuinely changed current facts';state.updatedAt='2026-10-30T06:00:00Z'
    const changed=await sync('changed-facts')
    components(changed,3,5,1,2)
    expect(changed.pr.details.find(entry=>entry.number===1).confirmationHistory).toEqual(saved[0].confirmationHistory)
    expect(changed.pr.details.find(entry=>entry.number===1).observedAt).toBe(state.updatedAt)
  })
})
for (const stale of [false,true]) it(`orders a genuine ${stale?'stale':'matching humanAssisted-only'} append at the same facts clock`,async()=>{
  await scenario(async({sync,append,bytes})=>{
    const initial=await sync('initial'),original=initial.pr.details.find(entry=>entry.number===1)
    const changes=stale?{factsDigest:'different-valid-digest'}:{confirmed:{...original.confirmation.answer.confirmed,humanAssisted:false}}
    const next=await append(changes),before=bytes(),current=await sync('new-answer'),entry=current.pr.details.find(entry=>entry.number===1)
    components(current,stale?3:4,5,stale?1:4,stale?2:6)
    expect(entry.confirmation).toMatchObject({state:stale?'stale':'confirmed',answer:next.snapshot,revision:next.revisionId,recordedAt:next.recordedAt})
    expect(entry.confirmationHistory).toEqual([...original.confirmationHistory,{snapshot:next.snapshot,revisionId:next.revisionId,recordedAt:next.recordedAt,actor:next.actor,digest:next.digest}])
    expect(entry.observedAt).toBe(original.observedAt)
    if(!stale)expect(current.pr.span.aiFix.assistance).toMatchObject({k:0,n:2})
    expect((await sync('replay')).pr.span).toEqual(current.pr.span);expect(bytes()).toEqual(before)
  })
})
for (const policy of ['different-owner',null]) it(`keeps known population and originals but excludes all answers under current policy ${policy}`,async()=>{
  await scenario(async({sync,transport})=>{
    const initial=await sync('initial');transport.approvedReviewer=policy
    const current=await sync('new-primary-capture');components(current,0,5,0,0)
    expect(current.pr.span.tcFixRate).toMatchObject({rate:null,interval:null,display:'Unavailable'})
    expect(current.pr.details).toHaveLength(5)
    for(const original of initial.pr.details){
      const entry=current.pr.details.find(entry=>entry.number===original.number)
      expect(entry.confirmationHistory).toEqual(original.confirmationHistory)
      expect(entry.observedAt).toBe(original.observedAt)
      if(original.number<5){
        expect(entry.currentRead.confirmation).toMatchObject({state:'unavailable',gap:'HUMAN_REVIEWER_REQUIRED'})
        expect(entry.confirmation.state).toBe('ambiguous')
        expect(entry.candidates.some(candidate=>candidate.pr.confirmation.answer?.reviewer==='synthetic-owner')).toBe(true)
      }
    }
  })
})
it('keeps captured policy scope bound instead of substituting changed current configuration',()=>{
  const context=github('/never-created-equal-clock-policy',[]),captured=captureGithub(context)
  context.approvedReviewer='different-owner'
  expect(()=>assertCapturedGithub(captured,context)).toThrow('GITHUB_SCOPE_CHANGED')
  expect(captureGithub(context).fingerprint).not.toBe(captured.fingerprint)
})
for (const conflict of ['facts','membership']) it(`keeps genuine equal-clock ${conflict} conflicts unresolved`,async()=>{
  await scenario(async({sync,state,evidence})=>{
    const initial=await sync('initial')
    if(conflict==='facts')state.title='Genuinely conflicting same-clock facts'
    else state.mergedAt='2026-10-30T16:00:00Z'
    const current=await sync('conflict');components(current,3,conflict==='facts'?5:4,1,2)
    const record=evidence().records.find(record=>record.key.endsWith('#1'))
    expect(record.selection.state).toBe('ambiguous');expect(record.selection.candidates).toHaveLength(2)
    expect(record.sourceRevisions[0].item.pr.confirmationHistory).toEqual(initial.pr.details[0].confirmationHistory)
    if(conflict==='facts'){
      const entry=current.pr.details.find(entry=>entry.number===1)
      expect(entry.confirmation.state).toBe('ambiguous');expect(entry.facts).toBeNull()
      expect(entry.candidates.map(candidate=>candidate.pr.facts.title).sort()).toEqual(['Genuinely conflicting same-clock facts','Synthetic PR 1'])
    }else expect(current.pr.membershipUncertain).toContain(record.id)
  })
})
it('retains both genuine divergent histories with known membership and no arbitrary answer winner',async()=>{
  await scenario(async context=>{
    const {sync,sourceRoot,append}=context,initial=await sync('initial')
    const path=join(sourceRoot,`${confirmationRecordId(1)}.json`),original=readFileSync(path)
    const a=await append({confirmed:{...initial.pr.details[0].confirmation.answer.confirmed,humanAssisted:false}})
    await captureInto(context)
    writeFileSync(path,original)
    const b=await append({confirmed:{...initial.pr.details[0].confirmation.answer.confirmed,tcsFixedCount:2}})
    const current=await captureInto(context);components(current,3,5,1,2)
    const entry=current.pr.details.find(entry=>entry.number===1)
    expect(entry.confirmation.state).toBe('ambiguous')
    expect(entry.candidates).toHaveLength(3)
    const forks=entry.candidates.filter(candidate=>candidate.pr.confirmationHistory.length===2)
    expect(forks.map(candidate=>candidate.pr.confirmationHistory.at(-1).revisionId).sort()).toEqual([a.revisionId,b.revisionId].sort())
    for(const candidate of forks)expect(candidate.pr.confirmationHistory.slice(0,-1)).toEqual(initial.pr.details[0].confirmationHistory)
  })
})
for(const invalid of ['owner','family'])it(`excludes quarantined ${invalid} revision from a later valid unchanged-clock history`,async()=>{
 await scenario(async({sync,append})=>{
  const initial=await sync('initial'),original=initial.pr.details[0]
  const bad=await append(invalid==='owner'?{reviewer:'wrong'}:{type:'wrong-family'});await sync('invalid')
  const next=await append({...original.confirmation.answer,confirmed:{...original.confirmation.answer.confirmed,humanAssisted:false}})
  const current=await sync('later-valid'),entry=current.pr.details[0];components(current)
  expect(entry.confirmation).toMatchObject({state:'confirmed',revision:next.revisionId,recordedAt:next.recordedAt,answer:next.snapshot})
  expect(entry.confirmationHistory.slice(0,-1)).toEqual(original.confirmationHistory)
  expect(entry.confirmationHistory.at(-1).revisionId).toBe(next.revisionId)
  expect(entry.confirmationHistory.some(event=>event.revisionId===bad.revisionId)).toBe(false)
 })
})
it('keeps no-prior unavailable truth without permanent ambiguity after valid ledger recovery',async()=>{
 await scenario(async({sync,sourceRoot,evidence})=>{
  for(const number of [1,2,3,4])unlinkSync(join(sourceRoot,`${confirmationRecordId(number)}.json`))
  renameSync(sourceRoot,`${sourceRoot}.preserved`)
  const unavailable=await sync('no-prior-unavailable');components(unavailable,0,5,0,0)
  expect(unavailable.pr.details.every(entry=>entry.confirmation.state==='unavailable' && entry.confirmation.gap==='PR_SOURCE_LEDGER_UNAVAILABLE')).toBe(true)
  renameSync(`${sourceRoot}.preserved`,sourceRoot)
  const recovered=await sync('no-prior-recovered');components(recovered,0,5,0,0)
  expect(evidence().records.every(record=>record.selection.state!=='ambiguous')).toBe(true)
  for(const entry of recovered.pr.details){
   expect(entry.confirmation).toEqual({state:'none',gap:null,answer:null,revision:null,recordedAt:null})
   expect(entry.confirmationHistory).toEqual([])
  }
 })
})

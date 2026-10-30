import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { confirmationRecordId } from '../../../lib/confirm/records.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { acquirePrs } from '../../../lib/dashboard/pr-measures/acquire.mjs'
import { captureGithub } from '../../../lib/dashboard/pr-measures/capability.mjs'
import { ledger, github, providerRows, pull, settled } from './fixtures.mjs'
async function scenario(run) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-ledger-absence-'))),sourceRoot=join(root,'ledger')
  await ledger(sourceRoot)
  const state={updatedAt:'2026-10-30T04:00:00Z',title:'Synthetic PR 1'}
  const transport=github(sourceRoot,[],{searchPage:Object.assign(async()=>({total_count:5,items:providerRows().map(item=>({...item,title:item.number===1?state.title:item.title,updated_at:state.updatedAt}))}),{pullDetail:async number=>pull(number)})})
  const dbPath=applicationPaths(root).dbPath,executor=createSyncExecutor({root,appDbPath:dbPath,sync:{rtt:null,github:transport}})
  const sync=async mutationId=>{
    executor.start({mutationId,syncStart:'2026-10-30',syncEnd:'2026-10-30',sourceIds:['github-automation-prs']})
    await settled(executor)
    return projectCalendar({...readCalendarEvidence({dbPath}),range:calendarRange('2026-10-30','2026-10-30')})
  }
  try {await run({state,sourceRoot,sync,transport,dbPath,attempt:()=>executor.list()[0]})}
  finally {executor.close();rmSync(root,{recursive:true,force:true})}
}
for (const absent of ['directory','individual record']) it(`retains acknowledged confirmation through missing ${absent} with separate fresh facts clock`,async()=>{
  await scenario(async({state,sourceRoot,sync,attempt})=>{
    const first=await sync('first'),original=first.pr.details.find(entry=>entry.number===1)
    const path=absent==='directory'?sourceRoot:join(sourceRoot,`${confirmationRecordId(1)}.json`)
    renameSync(path,`${path}.preserved`)
    state.updatedAt='2026-10-30T05:00:00Z'
    const failed=await sync('absent'),retained=failed.pr.details.find(entry=>entry.number===1)
    expect(failed.pr.span.confirmationCoverage).toMatchObject({k:4,n:5})
    expect(failed.pr.span.tcFixRate).toMatchObject({k:4,n:6})
    expect(retained.confirmation).toMatchObject({...original.confirmation,readGap:absent==='directory'?'PR_SOURCE_LEDGER_UNAVAILABLE':'PR_CONFIRMATION_RECORD_MISSING'})
    expect(retained.confirmationHistory).toEqual(original.confirmationHistory)
    expect(retained.observedAt).toBe('2026-10-30T05:00:00Z')
    expect(attempt().sources[0].receipt.action).toContain('Confirmation source unavailable')
    expect(attempt().sources[0].receipt.action).toContain(original.confirmation.recordedAt)
    state.title='Genuinely changed facts';state.updatedAt='2026-10-30T06:00:00Z'
    const changed=await sync('changed')
    expect(changed.pr.details.find(entry=>entry.number===1).confirmation.state).toBe('stale')
    expect(changed.pr.span.tcFixRate).toMatchObject({k:1,n:2})
    renameSync(`${path}.preserved`,path)
  })
})

it('accepts a genuinely later matching answer after restoration without refreshing the retained answer during absence',async()=>{
  await scenario(async({state,sourceRoot,sync})=>{
    const first=await sync('initial'),original=first.pr.details.find(entry=>entry.number===1)
    renameSync(sourceRoot,`${sourceRoot}.preserved`)
    state.title='Changed facts';state.updatedAt='2026-10-30T05:00:00Z'
    const stale=await sync('stale-absent'),old=stale.pr.details.find(entry=>entry.number===1)
    expect(old.confirmation.recordedAt).toBe(original.confirmation.recordedAt)
    expect(old.confirmation.revision).toBe(original.confirmation.revision)
    renameSync(`${sourceRoot}.preserved`,sourceRoot)
    const store=createEvidenceStore({fixtureRoot:sourceRoot}),previous=await store.read(confirmationRecordId(1))
    const next=await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:previous.revisionId,
      sourceKey:'later-matching-answer',payload:{...previous.snapshot,factsDigest:old.facts.factsDigest},actor:'synthetic-reporter',recordedAt:'2026-10-30T06:00:00Z'})
    state.updatedAt='2026-10-30T07:00:00Z'
    const restored=await sync('restored')
    expect(restored.pr.details.find(entry=>entry.number===1).confirmation).toMatchObject({state:'confirmed',revision:next.revisionId,recordedAt:next.recordedAt})
    expect(restored.pr.span.confirmationCoverage).toMatchObject({k:4,n:5})
  })
})
for (const invalid of ['owner','repository','number','family','attestation','typed','malformed']) it(`quarantines incoming ${invalid} while preserving acknowledged answer and history`,async()=>{
  await scenario(async({state,sourceRoot,sync,attempt})=>{
    const original=(await sync('initial')).pr.details.find(entry=>entry.number===1)
    const path=join(sourceRoot,`${confirmationRecordId(1)}.json`)
    if (invalid==='malformed') writeFileSync(path,'{invalid JSON')
    else {
      const store=createEvidenceStore({fixtureRoot:sourceRoot}),previous=await store.read(confirmationRecordId(1))
      const changes={owner:{reviewer:'unapproved'},repository:{repository:'wrong/repository'},number:{number:99},family:{type:'wrong-family'},attestation:{sourceRef:''},typed:{confirmed:{kind:'ai-fix'}}}
      await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:previous.revisionId,
        sourceKey:`invalid-${invalid}`,payload:{...previous.snapshot,...changes[invalid]},actor:'synthetic-reporter',recordedAt:'2026-10-30T05:00:00Z'})
    }
    state.updatedAt='2026-10-30T06:00:00Z'
    const current=await sync('invalid'),retained=current.pr.details.find(entry=>entry.number===1)
    expect(current.pr.span.confirmationCoverage).toMatchObject({k:4,n:5})
    expect(current.pr.span.tcFixRate).toMatchObject({k:4,n:6})
    expect(retained.confirmation).toMatchObject(original.confirmation)
    expect(retained.confirmation.readGap).toBeTruthy()
    expect(retained.confirmationHistory).toEqual(original.confirmationHistory)
    expect(retained.readState).toBe('ok');expect(retained.observedAt).toBe(state.updatedAt)
    expect(attempt().sources[0].receipt.action).toContain('Confirmation source unavailable')
    state.title='Changed current facts';state.updatedAt='2026-10-30T07:00:00Z'
    const changed=(await sync('changed')).pr
    expect(changed.details.find(entry=>entry.number===1).confirmation).toMatchObject({...original.confirmation,state:'stale'})
    expect(changed.span.confirmationCoverage).toMatchObject({k:3,n:5})
    expect(changed.span.tcFixRate).toMatchObject({k:1,n:2})
  })
})
it('a valid newer stale answer supersedes an older matching answer',async()=>{
  await scenario(async({state,sourceRoot,sync})=>{
    const original=(await sync('initial')).pr.details.find(entry=>entry.number===1)
    const store=createEvidenceStore({fixtureRoot:sourceRoot}),previous=await store.read(confirmationRecordId(1))
    const next=await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:previous.revisionId,
      sourceKey:'valid-newer-stale',payload:{...previous.snapshot,factsDigest:'different-valid-facts-digest'},actor:'synthetic-reporter',recordedAt:'2026-10-30T05:00:00Z'})
    state.updatedAt='2026-10-30T06:00:00Z'
    const current=(await sync('new-stale')).pr,entry=current.details.find(entry=>entry.number===1)
    expect(entry.confirmation).toMatchObject({state:'stale',answer:next.snapshot,revision:next.revisionId,recordedAt:next.recordedAt})
    expect(entry.confirmationHistory.slice(0,-1)).toEqual(original.confirmationHistory)
    expect(entry.confirmationHistory.at(-1).revisionId).toBe(next.revisionId)
    expect(current.span.confirmationCoverage).toMatchObject({k:3,n:5});expect(current.span.tcFixRate).toMatchObject({k:1,n:2})
  })
})
for (const policy of ['different-owner',null]) it(`retains inspectable history but removes eligibility under current policy ${policy}`,async()=>{
  await scenario(async({state,sourceRoot,sync,transport,dbPath})=>{
    const original=(await sync('initial')).pr.details.find(entry=>entry.number===1)
    renameSync(sourceRoot,`${sourceRoot}.preserved`)
    transport.approvedReviewer=policy
    const acquired=await acquirePrs(transport,captureGithub(transport).descriptor,readCalendarEvidence({dbPath}))
    expect(acquired.entries.every(entry=>entry.confirmation.state!=='confirmed')).toBe(true)
    expect(acquired.entries.find(entry=>entry.number===1).confirmationHistory).toEqual(original.confirmationHistory)
    state.updatedAt='2026-10-30T06:00:00Z'
    const current=await sync('new-owner')
    expect(current.pr.span.confirmationCoverage).toMatchObject({k:0,n:5})
    expect(current.pr.details.find(entry=>entry.number===1).confirmationHistory).toEqual(original.confirmationHistory)
    expect(current.pr.details.find(entry=>entry.number===1).confirmation).toMatchObject({...original.confirmation,state:'unavailable',gap:'HUMAN_REVIEWER_REQUIRED'})
  })
})

for (const input of ['missing-directory','missing-records','malformed','unapproved']) it(`does not mint a confirmation without acknowledged prior evidence: ${input}`,async()=>{
  await scenario(async({sourceRoot,sync})=>{
    for (const number of [1,2,3,4]) unlinkSync(join(sourceRoot,`${confirmationRecordId(number)}.json`))
    if (input==='missing-directory') renameSync(sourceRoot,`${sourceRoot}.preserved`)
    if (input==='malformed') writeFileSync(join(sourceRoot,`${confirmationRecordId(1)}.json`),'{malformed')
    if (input==='unapproved') {
      const store=createEvidenceStore({fixtureRoot:sourceRoot})
      await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:null,sourceKey:'no-prior-invalid',
        payload:{schema:'qa-progress/v1',type:'pr-confirmation',repository:'mstr-kiai/web-dossier',number:1,reviewer:'wrong',sourceRef:'chat:invalid',confirmed:{kind:'ai-fix',humanAssisted:false,tcsFixedCount:3,tcsNotFixedCount:1}},actor:'synthetic-reporter',recordedAt:'2026-10-30T04:00:00Z'})
    }
    const current=(await sync('no-prior')).pr
    expect(current.span.confirmationCoverage).toMatchObject({k:0,n:5});expect(current.span.tcFixRate.n).toBe(0)
    expect(current.details.every(entry=>entry.confirmation.answer===null && entry.confirmationHistory.length===0)).toBe(true)
  })
})
it('retained quarantine answer/history survives a real fresh-process store reopen',async()=>{
  await scenario(async({state,sourceRoot,sync,dbPath})=>{
    const original=(await sync('initial')).pr.details.find(entry=>entry.number===1)
    writeFileSync(join(sourceRoot,`${confirmationRecordId(1)}.json`),'{malformed')
    state.updatedAt='2026-10-30T05:00:00Z'
    const current=await sync('quarantined')
    const module=new URL('../../../lib/dashboard/record-store.mjs',import.meta.url).href
    const child=spawnSync(process.execPath,['--input-type=module','-e',`import {readCalendarEvidence} from ${JSON.stringify(module)};console.log(JSON.stringify(readCalendarEvidence({dbPath:process.argv[1]})))`,dbPath],{cwd:sourceRoot,encoding:'utf8',timeout:NODE_TIMEOUT_MS})
    expect(child.status,child.stderr).toBe(0)
    const reopened=projectCalendar({...JSON.parse(child.stdout),range:calendarRange('2026-10-30','2026-10-30')})
    expect(reopened.pr).toEqual(current.pr)
    expect(reopened.pr.details.find(entry=>entry.number===1).confirmationHistory).toEqual(original.confirmationHistory)
  })
},NODE_TIMEOUT_MS+5000)
for (const invalid of ['owner','family']) it(`never promotes quarantined ${invalid} history when a genuine valid later answer arrives`,async()=>{
  await scenario(async({state,sourceRoot,sync})=>{
    const original=(await sync('original')).pr.details.find(entry=>entry.number===1)
    const store=createEvidenceStore({fixtureRoot:sourceRoot}),previous=await store.read(confirmationRecordId(1))
    const bad=await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:previous.revisionId,sourceKey:'invalid-intermediate',
      payload:{...previous.snapshot,...(invalid==='owner'?{reviewer:'unapproved'}:{type:'wrong-family'})},actor:'synthetic-reporter',recordedAt:'2026-10-30T05:00:00Z'})
    state.updatedAt='2026-10-30T06:00:00Z';await sync('quarantine')
    const next=await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:bad.revisionId,sourceKey:'genuine-later-valid',
      payload:previous.snapshot,actor:'synthetic-reporter',recordedAt:'2026-10-30T07:00:00Z'})
    state.updatedAt='2026-10-30T08:00:00Z'
    const current=(await sync('later-valid')).pr.details.find(entry=>entry.number===1)
    expect(current.confirmation).toMatchObject({state:'confirmed',answer:next.snapshot,revision:next.revisionId,recordedAt:next.recordedAt})
    expect(current.confirmationHistory.slice(0,-1)).toEqual(original.confirmationHistory)
    expect(current.confirmationHistory.at(-1).revisionId).toBe(next.revisionId)
    expect(current.confirmationHistory.some(event=>event.revisionId===bad.revisionId)).toBe(false)
  })
})

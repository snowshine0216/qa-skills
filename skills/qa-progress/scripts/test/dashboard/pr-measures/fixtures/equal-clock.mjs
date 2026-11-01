import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createSyncExecutor } from '../../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
import { createEvidenceStore } from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import { confirmationRecordId } from '../../../../lib/confirm/records.mjs'
import { ledger, ledgerBytes, github, providerRows, pull, settled } from '../fixtures.mjs'
export const range = () => calendarRange('2026-10-30','2026-10-30')
export const calendar = evidence => projectCalendar({...evidence,range:range()})
export async function scenario(run) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-equal-clock-'))),sourceRoot=join(root,'ledger')
  await ledger(sourceRoot)
  const state={updatedAt:'2026-10-30T04:00:00Z',title:'Synthetic PR 1',mergedAt:pull(1).merged_at}
  const transport=github(sourceRoot,[],{searchPage:Object.assign(async()=>({total_count:5,
    items:providerRows().map(item=>({...item,title:item.number===1?state.title:item.title,updated_at:state.updatedAt}))}),
    {pullDetail:async number=>({...pull(number),merged_at:number===1?state.mergedAt:pull(number).merged_at})})})
  const dbPath=applicationPaths(root).dbPath,executor=createSyncExecutor({root,appDbPath:dbPath,sync:{rtt:null,github:transport}})
  const evidence=()=>readCalendarEvidence({dbPath})
  const sync=async mutationId=>{
    executor.start({mutationId,syncStart:'2026-10-30',syncEnd:'2026-10-30',sourceIds:['github-automation-prs']})
    await settled(executor)
    return calendar(evidence())
  }
  const append=async changes=>{
    const store=createEvidenceStore({fixtureRoot:sourceRoot}),previous=await store.read(confirmationRecordId(1))
    return store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:previous?.revisionId ?? null,
      sourceKey:JSON.stringify(changes),payload:{...previous?.snapshot,...changes},actor:'synthetic-reporter',recordedAt:'2026-10-30T05:00:00Z'})
  }
  try {await run({root,sourceRoot,state,transport,dbPath,sync,evidence,append,bytes:()=>ledgerBytes(sourceRoot),attempt:()=>executor.list()[0]})}
  finally {executor.close();rmSync(root,{recursive:true,force:true})}
}

// Independent genuine captures preserve forks instead of combining their trusted histories.
export async function captureInto({root,transport,dbPath}) {
  const {readPrSource}=await import('../../../../lib/dashboard/pr-measures/evidence.mjs')
  const {startAttempt}=await import('../../../../lib/dashboard/sync/start.mjs')
  const {markRunning,completeSource}=await import('../../../../lib/dashboard/sync/transition.mjs')
  const {registerExecutor,closeExecutor}=await import('../../../../lib/dashboard/sync/owner.mjs')
  const context={root,dbPath,github:transport,rtt:null,executorId:randomUUID(),clock:()=>new Date().toISOString()}
  registerExecutor(context)
  try {
    const {attempt}=startAttempt(context,{mutationId:randomUUID(),syncStart:'2026-10-30',syncEnd:'2026-10-30',sourceIds:['github-automation-prs']})
    const captured=attempt.request.requestedSources[0],row=markRunning(context,attempt.attemptId,captured.sourceKey)
    const result=await readPrSource({root,github:transport,captured,request:attempt.request})
    completeSource(context,{attemptId:attempt.attemptId,sourceKey:captured.sourceKey,expectedRevision:row.revision,
      state:result.partial?'partial':'succeeded',source:result.source,receipt:result.receipt})
    return calendar(readCalendarEvidence({dbPath}))
  } finally {closeExecutor(context)}
}

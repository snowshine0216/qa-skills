import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence, correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { ledger, ledgerBytes, github, settled } from './fixtures.mjs'
it('installed GitHub Sync reads existing confirmed history without writes and separates merged cohorts and TC units', async () => {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-measures-'))), sourceRoot=join(root,'ledger'), requests=[]
  await ledger(sourceRoot)
  const before=ledgerBytes(sourceRoot), appDbPath=applicationPaths(root).dbPath
  const executor=createSyncExecutor({root,appDbPath,sync:{rtt:null,github:github(sourceRoot,requests)}})
  try {
    expect(executor.catalog().map(source=>source.id)).toContain('github-automation-prs')
    executor.start({mutationId:'github-first',syncStart:'2026-10-30',syncEnd:'2026-11-01',sourceIds:['github-automation-prs']})
    const attempt=await settled(executor)
    expect(attempt.state).toBe('succeeded')
    const data=projectCalendar({...readCalendarEvidence({dbPath:appDbPath}),range:calendarRange('2026-10-30','2026-11-01')})
    expect(data.pr.span.aiFix.assistance).toMatchObject({k:1,n:2,display:'50.0%'})
    expect(data.pr.span.newAutomation.assistance).toMatchObject({k:1,n:1,display:'100.0%'})
    expect(data.pr.span.tcFixRate).toMatchObject({k:4,n:6,display:'66.7%',unit:'PR-reported TC observations'})
    expect(data.pr.span.tcFixRate.note).toContain('may be too narrow')
    expect(data.pr.span.confirmationCoverage).toEqual({k:4,n:5,rate:0.8,unit:'retained in-scope merged PRs'})
    expect(data.pr.days).toHaveLength(3)
    expect(data.pr.days[1].tcFixRate).toMatchObject({k:0,n:0,rate:null,interval:null})
    expect(ledgerBytes(sourceRoot)).toEqual(before)
    expect(requests).toHaveLength(6)
    expect(requests.every(args=>args.slice(0,3).join(' ')==='api -X GET')).toBe(true)
    expect(requests[0]).toContain('q=repo:mstr-kiai/web-dossier is:pr label:"Test Automation" author:xuyin_mstr')
    const record=readCalendarEvidence({dbPath:appDbPath}).records[0]
    expect(()=>correctRetainedRecord({dbPath:appDbPath,recordId:record.id,expectedRevision:1,mutationId:'forbidden',value:'ai-verify-pass',reason:'Cannot mint answer'})).toThrow('UNSUPPORTED_VALUE')
  } finally {executor.close();rmSync(root,{recursive:true,force:true})}
})
it('missing source ledgers are an explicit gap and never created by Sync', async () => {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-missing-'))), sourceRoot=join(root,'missing'), requests=[]
  const executor=createSyncExecutor({root,appDbPath:applicationPaths(root).dbPath,sync:{rtt:null,github:github(sourceRoot,requests)}})
  try {
    executor.start({mutationId:'missing',syncStart:'2026-10-30',syncEnd:'2026-10-30',sourceIds:['github-automation-prs']})
    expect((await settled(executor)).state).toBe('partial')
    expect(existsSync(sourceRoot)).toBe(false)
  } finally {executor.close();rmSync(root,{recursive:true,force:true})}
})
it('qualifies exact aggregate components beyond the supported interval integer range without losing the calendar',async()=>{
 const {createEvidenceStore}=await import('../../../../../../lib/q4-workflow/evidence/store.mjs')
 const {confirmationRecordId}=await import('../../../lib/confirm/records.mjs')
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-large-'))),sourceRoot=join(root,'ledger'),requests=[]
 await ledger(sourceRoot)
 const store=createEvidenceStore({fixtureRoot:sourceRoot})
 for(const number of [1,2]){
  const previous=await store.read(confirmationRecordId(number))
  await store.append({id:confirmationRecordId(number),kind:'qa-progress-pr-confirmation',expectedRevision:previous.revisionId,sourceKey:`large-${number}`,payload:{...previous.snapshot,confirmed:{...previous.snapshot.confirmed,tcsFixedCount:9007199254740990,tcsNotFixedCount:0}},actor:'synthetic',recordedAt:'2026-10-30T05:00:00Z'})
 }
 const appDbPath=applicationPaths(root).dbPath,executor=createSyncExecutor({root,appDbPath,sync:{rtt:null,github:github(sourceRoot,requests)}})
 try{
  executor.start({mutationId:'large',syncStart:'2026-10-30',syncEnd:'2026-10-30',sourceIds:['github-automation-prs']});await settled(executor)
  const result=projectCalendar({...readCalendarEvidence({dbPath:appDbPath}),range:calendarRange('2026-10-30','2026-10-30')})
  expect(result.pr.span.tcFixRate).toMatchObject({rate:null,interval:null,reason:'COMPONENTS_EXCEED_SUPPORTED_INTERVAL_RANGE',exactComponents:{k:'18014398509481980',n:'18014398509481980'}})
  expect(result.pr.span.confirmationCoverage).toMatchObject({k:4,n:5})
 }finally{executor.close();rmSync(root,{recursive:true,force:true})}
})

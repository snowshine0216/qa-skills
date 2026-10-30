import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { projectPrEvidence } from '../../../lib/dashboard/pr-measures/normalize.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { ledger, ledgerBytes, github, settled, providerRows, pull } from './fixtures.mjs'
const command = mutationId => ({ mutationId, syncStart:'2026-10-30',syncEnd:'2026-11-01',sourceIds:['github-automation-prs'] })
it('failed detail rereads preserve last-good confirmed components and source age; replay does not change immutable identities',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-continuity-'))), sourceRoot=join(root,'ledger'), requests=[]
 await ledger(sourceRoot)
 const transport=github(sourceRoot,requests);let failure=false
 const original=transport.searchPage.pullDetail
 transport.searchPage.pullDetail=number=>failure?Promise.reject(Object.assign(new Error('unavailable'),{status:503})):original(number)
 const dbPath=applicationPaths(root).dbPath,executor=createSyncExecutor({root,appDbPath:dbPath,sync:{rtt:null,github:transport}})
 try{
  const before=ledgerBytes(sourceRoot)
  executor.start(command('first'));await settled(executor)
  const ids=readCalendarEvidence({dbPath}).sources.map(source=>source.id)
  executor.start(command('replay'));await settled(executor)
  expect(readCalendarEvidence({dbPath}).sources.map(source=>source.id)).toEqual(ids)
  failure=true;executor.start(command('failed-read'));expect((await settled(executor)).state).toBe('partial')
  const result=projectCalendar({...readCalendarEvidence({dbPath}),range:calendarRange('2026-10-30','2026-11-01')})
  expect(result.pr.span.tcFixRate).toMatchObject({k:4,n:6})
  expect(result.pr.span.confirmationCoverage).toMatchObject({k:4,n:5})
  expect(result.pr.details[0]).toMatchObject({readState:'unavailable',lastGoodObservedAt:'2026-10-30T04:00:00Z'})
  expect(ledgerBytes(sourceRoot)).toEqual(before)
 }finally{executor.close();rmSync(root,{recursive:true,force:true})}
})
it('recomputes confirmation authority and never accepts imported derived confirmation flags',()=>{
 const facts={title:'Synthetic',headRef:'fix/demo',loc:0,resultsBlock:{state:'absent'},suggested:{kind:'ai-fix'},factsDigest:'fake'}
 const entry={repository:'mstr-kiai/web-dossier',number:8,state:'closed',draft:false,mergedAt:'2026-10-30T00:00:00Z',facts,
  confirmation:{state:'confirmed',answer:{confirmed:{kind:'ai-fix',humanAssisted:true,tcsFixedCount:100,tcsNotFixedCount:0}}},confirmationHistory:[],suggestionHistory:[]}
 const data={schema:'qa-progress-github-pr-evidence/v1',entries:[entry],search:{status:'complete'},gaps:[],acquisition:{sourceReader:{approvedReviewer:'owner'}}}
 expect(projectPrEvidence(data).items[0].pr.confirmation.state).toBe('none')
})
it('retains eligibility across normalized re-reads and selects the latest genuine answer history with unchanged provider clock',async()=>{
 const {createEvidenceStore}=await import('../../../../../../lib/q4-workflow/evidence/store.mjs')
 const {confirmationRecordId}=await import('../../../lib/confirm/records.mjs')
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-answer-order-'))),sourceRoot=join(root,'ledger'),requests=[]
 await ledger(sourceRoot)
 const context=github(sourceRoot,requests),original=context.searchPage;let whitespace=false
 context.searchPage=Object.assign(async args=>whitespace?{total_count:5,items:providerRows().map(item=>({...item,title:item.number===1?'  Synthetic   PR 1  ':item.title}))}:original(args),{pullDetail:original.pullDetail})
 const dbPath=applicationPaths(root).dbPath,executor=createSyncExecutor({root,appDbPath:dbPath,sync:{rtt:null,github:context}})
 const projection=()=>projectCalendar({...readCalendarEvidence({dbPath}),range:calendarRange('2026-10-30','2026-11-01')})
 try{
  executor.start(command('initial'));await settled(executor)
  whitespace=true;executor.start(command('whitespace'));await settled(executor)
  expect(projection().pr.span.aiFix.assistance).toMatchObject({k:1,n:2})
  const store=createEvidenceStore({fixtureRoot:sourceRoot}),previous=await store.read(confirmationRecordId(1))
  const latest=await store.append({id:confirmationRecordId(1),kind:'qa-progress-pr-confirmation',expectedRevision:previous.revisionId,sourceKey:'owner-answer-r2',payload:{...previous.snapshot,confirmed:{...previous.snapshot.confirmed,humanAssisted:false}},actor:'synthetic-reporter',recordedAt:'2026-10-30T05:00:00Z'})
  executor.start(command('new-answer'));await settled(executor)
  expect(projection().pr.span.aiFix.assistance).toMatchObject({k:0,n:2})
  expect(projection().pr.span.tcFixRate).toMatchObject({k:4,n:6})
  expect(projection().pr.details.find(entry=>entry.number===1).confirmation.revision).toBe(latest.revisionId)
 }finally{executor.close();rmSync(root,{recursive:true,force:true})}
})

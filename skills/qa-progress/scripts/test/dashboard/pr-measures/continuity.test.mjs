import { it, expect } from 'vitest'
import {spawnSync} from 'node:child_process'
import {NODE_TIMEOUT_MS} from '../../../../../../test-support/childTimeouts.mjs'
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
import {renameSync,readFileSync,writeFileSync,unlinkSync,mkdirSync} from 'node:fs'
import {scenario as historyScenario} from './fixtures/equal-clock.mjs'
import {familyPath,appendFamily,histories,safeEntry} from './fixtures/history-cases.mjs'
const entryOf=(value,number=1)=>value.pr.details.find(entry=>entry.number===number)
const exactCounts=(value,k=4,n=5,tk=4,tn=6)=>{
 expect(value.pr.span.confirmationCoverage).toMatchObject({k,n})
 expect(value.pr.span.tcFixRate).toMatchObject({k:tk,n:tn})
}
for(const family of ['suggestion','confirmation'])for(const number of [1,5])
it(`retains both independent original histories with missing ${family} record ${number}`,async()=>{
 await historyScenario(async({sourceRoot,sync,evidence,attempt})=>{
  const initial=await sync('initial'),path=familyPath(sourceRoot,family,number)
  if(family!=='confirmation' || number!==5)renameSync(path,`${path}.preserved`)
  const current=await sync('missing-family');exactCounts(current);expect(histories(current)).toEqual(histories(initial))
  const latest=evidence().sources.find(source=>source.id===attempt().sources[0].receipt.source.id).envelope.prEvidence
  for(const e of latest.entries){
   const original=entryOf(initial,e.number)
   expect(e.suggestionHistory).toEqual(original.suggestionHistory);expect(e.confirmationHistory).toEqual(original.confirmationHistory)
  }
  expect(entryOf(current,5).confirmation.answer).toBeNull()
  if(family==='suggestion')expect(entryOf(current,number).confirmation.readGap).toBe('PR_SUGGESTION_RECORD_MISSING')
 })
})
for(const invalid of ['malformed','unreadable','family','repository','number'])
it(`quarantines ${invalid} suggestion input independently of owner-answer history`,async()=>{
 await historyScenario(async({sourceRoot,sync})=>{
  const initial=await sync('initial'),path=familyPath(sourceRoot,'suggestion',5)
  if(invalid==='malformed')writeFileSync(path,'{malformed')
  else if(invalid==='unreadable'){renameSync(path,`${path}.preserved`);mkdirSync(path)}
  else await appendFamily(sourceRoot,'suggestion',5,{family:{type:'wrong'},repository:{repository:'wrong/repo'},number:{number:99}}[invalid],`invalid-${invalid}`)
  const current=await sync('invalid-suggestion');exactCounts(current);expect(histories(current)).toEqual(histories(initial))
  expect(entryOf(current,5).confirmation.answer).toBeNull()
 })
})
it('projects a genuine suggestion extension with source provenance and never regresses a valid shorter prefix',async()=>{
 await historyScenario(async({sourceRoot,sync,evidence,bytes})=>{
  const initial=await sync('initial'),original=entryOf(initial,5),path=familyPath(sourceRoot,'suggestion',5),old=readFileSync(path)
  const next=await appendFamily(sourceRoot,'suggestion',5,{reviewNote:'safe annotation'},'suggestion-extension')
  const current=await sync('extended');exactCounts(current)
  expect(entryOf(current,5).suggestionHistory).toEqual([...original.suggestionHistory,safeEntry(next)])
  expect(entryOf(current,5).historySelection.suggestion.state).toBe('complete')
  const proof=entryOf(current,5).historySelection.suggestion.sources
  expect(proof.some(ref=>evidence().sources.some(source=>source.id===ref.sourceId && source.sha256===ref.sourceSha256 && source.path===ref.sourcePath))).toBe(true)
  expect(entryOf(current,5).confirmation).toEqual(original.confirmation)
  writeFileSync(path,old);const before=bytes(),shorter=await sync('shorter')
  expect(entryOf(shorter,5).suggestionHistory).toEqual(entryOf(current,5).suggestionHistory)
  expect(entryOf(await sync('replay'),5).suggestionHistory).toEqual(entryOf(current,5).suggestionHistory);expect(bytes()).toEqual(before)
 })
})
it('never regresses a genuine newer owner answer when valid incoming history is a shorter prefix',async()=>{
 await historyScenario(async({sourceRoot,sync,append})=>{
  const initial=await sync('initial'),old=readFileSync(familyPath(sourceRoot,'confirmation',1))
  const next=await append({confirmed:{...entryOf(initial).confirmation.answer.confirmed,humanAssisted:false}})
  const current=await sync('extended');writeFileSync(familyPath(sourceRoot,'confirmation',1),old)
  const shorter=await sync('shorter');exactCounts(shorter)
  expect(entryOf(shorter).confirmation.revision).toBe(next.revisionId)
  expect(histories(shorter)).toEqual(histories(current));expect(shorter.pr.span.aiFix.assistance).toMatchObject({k:0,n:2})
 })
})
for(const family of ['suggestion','confirmation'])it(`keeps actual retained-input ${family} forks separate instead of inventing a combined chain`,async()=>{
 await historyScenario(async({sourceRoot,sync,append,evidence})=>{
  const initial=await sync('initial'),number=family==='suggestion'?5:1,original=entryOf(initial,number),path=familyPath(sourceRoot,family,number),old=readFileSync(path)
  const first=family==='suggestion'?await appendFamily(sourceRoot,family,number,{reviewNote:'branch-b'},'branch-b'):await append({confirmed:{...original.confirmation.answer.confirmed,humanAssisted:false}})
  await sync('branch-b');writeFileSync(path,old)
  const second=family==='suggestion'?await appendFamily(sourceRoot,family,number,{reviewNote:'branch-c'},'branch-c'):await append({confirmed:{...original.confirmation.answer.confirmed,tcsFixedCount:2}})
  const current=await sync('branch-c'),entry=entryOf(current,number),field=`${family}History`
  exactCounts(current,family==='confirmation'?3:4,5,family==='confirmation'?1:4,family==='confirmation'?2:6)
  expect(entry[field]).toEqual(original[field]);expect(entry.historySelection[family].state).toBe('ambiguous')
  const branches=entry.historySelection[family].candidates.filter(candidate=>candidate.history.length===2)
  expect(branches.map(candidate=>candidate.history.at(-1).revisionId).sort()).toEqual([first.revisionId,second.revisionId].sort())
  for(const source of evidence().sources)for(const e of source.envelope.prEvidence.entries)expect(e[field].length).toBeLessThanOrEqual(2)
  expect(entry.confirmation.state).toBe(family==='confirmation'?'ambiguous':'none')
  if(family==='suggestion')expect(entry.confirmationHistory).toEqual([])
 })
})
it('reopens newly recovered safe suggestions after no-prior unavailable input without minting owner answers',async()=>{
 await historyScenario(async({sourceRoot,sync,dbPath})=>{
  for(const number of [1,2,3,4])unlinkSync(familyPath(sourceRoot,'confirmation',number))
  renameSync(sourceRoot,`${sourceRoot}.preserved`);const unavailable=await sync('unavailable');exactCounts(unavailable,0,5,0,0)
  expect(unavailable.pr.details.every(entry=>!entry.suggestionHistory.length && !entry.confirmationHistory.length)).toBe(true)
  renameSync(`${sourceRoot}.preserved`,sourceRoot);const recovered=await sync('recovered');exactCounts(recovered,0,5,0,0)
  expect(recovered.pr.details.every(entry=>entry.suggestionHistory.length===1 && entry.confirmationHistory.length===0 && entry.confirmation.state==='none')).toBe(true)
  const module=new URL('../../../lib/dashboard/record-store.mjs',import.meta.url).href
  const child=spawnSync(process.execPath,['--input-type=module','-e',`import {readCalendarEvidence} from ${JSON.stringify(module)};console.log(JSON.stringify(readCalendarEvidence({dbPath:process.argv[1]})))`,dbPath],{encoding:'utf8',timeout:NODE_TIMEOUT_MS})
  expect(child.status,child.stderr).toBe(0)
  const reopened=projectCalendar({...JSON.parse(child.stdout),range:calendarRange('2026-10-30','2026-10-30')})
  expect(reopened.pr).toEqual(recovered.pr)
 })
},NODE_TIMEOUT_MS+5000)
it('a quarantined suggestion cannot erase or block a later genuine owner answer',async()=>{
 await historyScenario(async({sourceRoot,sync,append})=>{
  const initial=await sync('initial'),original=entryOf(initial)
  await appendFamily(sourceRoot,'suggestion',1,{type:'wrong-family'},'quarantined-suggestion')
  const next=await append({confirmed:{...original.confirmation.answer.confirmed,humanAssisted:false}})
  const current=await sync('valid-answer');exactCounts(current)
  expect(entryOf(current).suggestionHistory).toEqual(original.suggestionHistory)
  expect(entryOf(current).confirmationHistory).toEqual([...original.confirmationHistory,safeEntry(next)])
  expect(entryOf(current).confirmation).toMatchObject({state:'confirmed',revision:next.revisionId})
 })
})
it('a genuine newly approved owner answer extends acknowledged history after current reviewer policy changes',async()=>{
 await historyScenario(async({sync,transport,append})=>{
  const initial=await sync('initial'),original=entryOf(initial)
  transport.approvedReviewer='new-owner'
  const next=await append({reviewer:'new-owner',confirmed:{...original.confirmation.answer.confirmed,humanAssisted:false}})
  const current=await sync('new-approved-answer');exactCounts(current,1,5,3,4)
  expect(entryOf(current).confirmation).toMatchObject({state:'confirmed',revision:next.revisionId})
  expect(entryOf(current).confirmationHistory).toEqual([...original.confirmationHistory,safeEntry(next)])
  expect(entryOf(current).suggestionHistory).toEqual(original.suggestionHistory)
 })
})

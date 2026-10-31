import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { registerSources, appendIntake, rebuildDashboard, reviewPaths } from '../../../lib/dashboard/registry.mjs'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { forged, supplied, retainLegacy } from './fixtures/admission-authority.mjs'
import { settled } from './fixtures.mjs'
import { openRecordStore } from '../../../lib/dashboard/record-schema.mjs'
const project = dbPath => projectCalendar({...readCalendarEvidence({dbPath}),range:calendarRange('2026-10-30','2026-10-30')})
async function scenario(run) {
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-admission-')))
 try { await run(root,join(root,'metrics.sqlite')) } finally { rmSync(root,{recursive:true,force:true}) }
}
for(const route of ['registration','intake','rebuild','application','existing-catalog'])
it(`rejects internal PR authority through public ${route} with actual store/calendar observation`,async()=>{
 await scenario(async(root,dbPath)=>{
  const descriptor=supplied(root),sources=[descriptor]
  if(route==='registration')expect(await registerSources({root,sources})).toMatchObject({status:'rejected',rejected:[{code:'PR_ACQUISITION_REQUIRED'}]})
  if(route==='intake')expect(await appendIntake({root,sources,appDbPath:dbPath,dbPath:join(root,'review.sqlite')})).toMatchObject({accepted:0,rejected:[{code:'PR_ACQUISITION_REQUIRED'}]})
  if(route==='application')expect(await admitApplicationRecords({root,sources,dbPath})).toMatchObject({accepted:0,rejected:[{code:'PR_ACQUISITION_REQUIRED'}]})
  if(route==='rebuild'){
   const manifestPath=join(root,'manifest.json');writeFileSync(manifestPath,JSON.stringify({schema:'qa-progress-dashboard-intake/v1',sources}))
   expect(await rebuildDashboard({root,manifestPath,dbPath:join(root,'review.sqlite')})).toMatchObject({accepted:0,rejected:[{code:'PR_ACQUISITION_REQUIRED'}]})
  }
  if(route==='existing-catalog'){
   const path=reviewPaths(root).registryPath;mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify({schema:'qa-progress-dashboard-intake/v1',sources}))
   const executor=createSyncExecutor({root,appDbPath:dbPath,sync:{rtt:null,github:null}})
   try {executor.start({mutationId:'legacy-sync',syncStart:'2026-10-30',syncEnd:'2026-10-30',sourceIds:[descriptor.id]});
    expect(await settled(executor)).toMatchObject({state:'failed',sources:[{receipt:{reason:'PR_ACQUISITION_REQUIRED'}}]})
   }finally{executor.close()}
  }
  if (!existsSync(dbPath)) openRecordStore(dbPath).close()
  expect(project(dbPath).pr.span.confirmationCoverage).toMatchObject({k:0,n:0,rate:null})
  expect(project(dbPath).pr.details).toEqual([])
 })
})
it('excludes prior local PR envelopes on store reads while preserving exact raw originals',async()=>{
 await scenario(async(root,dbPath)=>{
  const input=forged(),descriptor=supplied(root,input);retainLegacy(root,dbPath,descriptor,input)
  const evidence=readCalendarEvidence({dbPath}),calendar=project(dbPath)
  expect(evidence.sources[0].envelope.prEvidence).toEqual(input)
  expect(evidence.records[0].sourceRevisions).toHaveLength(1)
  expect(calendar.pr.span.confirmationCoverage).toMatchObject({k:0,n:0,rate:null})
  expect(calendar.pr.span.tcFixRate).toMatchObject({k:0,n:0,rate:null})
  expect(calendar.pr.details).toEqual([])
 })
})

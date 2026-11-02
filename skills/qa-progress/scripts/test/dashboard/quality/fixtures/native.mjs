import { existsSync,mkdirSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nativeFixture,writeRun,settle,request } from '../../feature-execution/fixtures/native.mjs'
import { writeCandidate } from '../../../../../../qa-test-run/scripts/lib/candidates/write.mjs'
import { createSyncExecutor } from '../../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
export function qualityFixture(cleanup) {
 const f=nativeFixture();cleanup.push(f.dispose)
 let clock='2026-10-30T00:00:00Z'
 const executor=createSyncExecutor({...f,sync:{rtt:null,github:null,rca:null,feature:f.feature,attribution:null,clock:()=>clock}});cleanup.push(executor.close)
 const dir=name=>join(f.plansRoot,'BCIN-1/runs',name)
 const add=async(id,verdict,at,{name='run-a',start='2026-10-26 00:00',reason=verdict==='false-alarm'?'env: synthetic':''}={})=>{
  const runDir=dir(name)
  if(!existsSync(runDir))writeRun(f.plansRoot,{name,start,candidates:[]})
  mkdirSync(join(runDir,'findings/issues'),{recursive:true});writeFileSync(join(runDir,`findings/issues/I-${id}.md`),`# I-${id}: synthetic\n- Kind: product (confirmed)\n- Seen: 3 of 3\n`)
  return writeCandidate({root:f.plansRoot,runDir,id:`DC-${id}`,finding:`[I-${id}](findings/issues/I-${id}.md)`,changes:{verdict,reason}},{clock:()=>at})
 }
 const sync=async(id,at='2026-10-30T00:00:00Z')=>{clock=at;executor.start(request(id));return settle(executor)}
 const evidence=()=>readCalendarEvidence({dbPath:f.appDbPath})
 const project=(start='2026-10-27',end=start)=>projectCalendar({...evidence(),range:calendarRange(start,end),now:clock})
 return {...f,dir,add,sync,evidence,project,executor}
}

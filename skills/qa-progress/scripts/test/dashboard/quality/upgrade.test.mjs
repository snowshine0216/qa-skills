import {afterEach,expect,test} from 'vitest'
import {nativeFixture,writeRun,request,settle} from '../feature-execution/fixtures/native.mjs'
import {captureFeature} from '../../../lib/dashboard/feature-execution/capability.mjs'
import {readFeatureSource} from '../../../lib/dashboard/feature-execution/acquire.mjs'
import {openRecordStore} from '../../../lib/dashboard/record-schema.mjs'
import {retainApplicationSource,readCalendarEvidence} from '../../../lib/dashboard/record-store.mjs'
import {createSyncExecutor} from '../../../lib/dashboard/sync/executor.mjs'
import {calendarRange} from '../../../lib/dashboard/calendar/dates.mjs'
import {projectCalendar} from '../../../lib/dashboard/calendar/projection.mjs'
const cleanup=[]
afterEach(()=>cleanup.splice(0).reverse().forEach(close=>close()))
test('new typed projection does not rewrite an acknowledged1.20 source envelope or refresh unchanged native observation age',async()=>{
 const f=nativeFixture();cleanup.push(f.dispose);writeRun(f.plansRoot,{start:'2026-10-27 14:05'})
 const result=await readFeatureSource({root:f.root,captured:captureFeature(f.feature),request:{window:calendarRange('2026-10-27','2026-10-27')},feature:f.feature,clock:()=>'2026-10-30T00:00:00Z'})
 // Synthetic predecessor acknowledgement uses the exact released1.20 projection shape over real captured bytes.
 const {candidateGaps,sourceId:projectionSourceId,...featureEvidence}=result.source.featureEvidence
 const items=result.source.items.filter(item=>item.kind==='feature-execution')
 const legacy={...result.source,id:`feature-capture:${featureEvidence.captureId}`,featureEvidence:{...featureEvidence,recordIds:items.map(item=>item.id)},items}
 const db=openRecordStore(f.appDbPath);try{db.exec('BEGIN');retainApplicationSource(db,legacy);db.exec('COMMIT')}finally{db.close()}
 const original=readCalendarEvidence({dbPath:f.appDbPath}).sources[0]
 const executor=createSyncExecutor({...f,sync:{rtt:null,github:null,rca:null,feature:f.feature,attribution:null,clock:()=>'2026-10-31T00:00:00Z'}});cleanup.push(executor.close)
 executor.start(request('upgrade'))
 expect((await settle(executor)).state).toBe('succeeded')
 const evidence=readCalendarEvidence({dbPath:f.appDbPath})
 expect(evidence.sources.find(source=>source.id===original.id)).toEqual(original)
 expect(evidence.sources).toHaveLength(2)
 expect(evidence.records.filter(row=>row.kind==='feature-candidate')).toHaveLength(1)
 expect(evidence.records.find(row=>row.kind==='feature-execution').observedAt).toBe('2026-10-30T00:00:00Z')
 expect(projectCalendar({...evidence,range:calendarRange('2026-10-27','2026-10-27')}).feature.span.runs.eligible).toBe(1)
})

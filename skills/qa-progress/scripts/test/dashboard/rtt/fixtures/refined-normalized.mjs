import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fixture, eventId, site } from './provider.mjs'
import { localSource } from '../../sync/fixtures/local.mjs'
import { readRttSource } from '../../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../../lib/dashboard/rtt/capability.mjs'
import { sha256 } from '../../../../lib/dashboard/source.mjs'
import { admitApplicationRecords, readCalendarEvidence, readRetainedRecord } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'

export async function refinedFixture({ partialId='a-partial-original', reverse=false, admitInitial=true }={}) {
  const f=fixture(), range=calendarRange('2026-10-27','2026-10-27')
  const acquired=await readRttSource({root:f.root,rtt:f.rtt,captured:captureRtt(f.rtt),request:{window:range}})
  const data=JSON.parse(readFileSync(join(f.root,acquired.source.path),'utf8'))
  const original=(id,transform=value=>value)=>{
    const value=transform(structuredClone(data)), bytes=JSON.stringify(value), path=`${id}.json`
    writeFileSync(join(f.root,path),bytes)
    return {id,type:'rtt-verification-evidence',path,sha256:sha256(bytes)}
  }
  const complete=original('complete-original')
  const partial=original(partialId,value=>({...value,observedAt:'2026-10-28T00:00:00Z',
    observations:value.observations.map(observation=>({...observation,observedAt:'2026-10-28T00:00:00Z',
      comments:{...observation.comments,status:'partial',terminalReached:false}}))}))
  const admit=sources=>admitApplicationRecords({root:f.root,dbPath:f.appDbPath,sources})
  if(admitInitial) for(const source of reverse?[complete,partial]:[partial,complete]) await admit([source])
  const normalized=({id='normalized-after-refinement',inputs=[complete],item={},observedAt='2026-10-30T00:00:00Z'}={})=>
    localSource(f,id,[{id:eventId('e2'),key:'OLD-1',stream:'rtt',kind:'verification',outcome:'ai-verify-blocked',
      eventTime:'2026-10-27T02:00:00.000Z',observedAt,metadata:{provider:site,issueId:'42'},...item}],
    {inputs:inputs.map(({path,sha256})=>({path,sha256}))})
  return {...f,range,complete,partial,data,original,normalized,admit,
    query:()=>projectCalendar({...readCalendarEvidence({dbPath:f.appDbPath}),range}),
    record:(recordId=eventId('e2'))=>readRetainedRecord({dbPath:f.appDbPath,recordId}),
    close:()=>rmSync(f.root,{recursive:true,force:true})}
}

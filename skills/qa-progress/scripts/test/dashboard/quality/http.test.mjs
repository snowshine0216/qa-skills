import {afterEach,expect,test} from 'vitest'
import {writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {startServer} from '../../../lib/dashboard/server.mjs'
import {readCalendarEvidence} from '../../../lib/dashboard/record-store.mjs'
import {sha256} from '../../../lib/dashboard/source.mjs'
import {qualityFixture} from './fixtures/native.mjs'
const cleanup=[]
afterEach(async()=>{for(const close of cleanup.splice(0).reverse())await close()})
const post=(url,path,body)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
async function settle(url){for(let i=0;i<100;i+=1){const {attempts}=await(await fetch(url+'/api/sync-attempts')).json();if(attempts.every(a=>!['queued','running'].includes(a.state)))return attempts[0];await new Promise(r=>setTimeout(r,10))}throw new Error('SYNC_TIMEOUT')}
test('actual HTTP Sync/API/SQLite match; lost-response mutation retry, stale and immutable rejection retain every original input hash',async()=>{
 const f=qualityFixture(cleanup);await f.add(1,'false-alarm','2026-10-27T00:00:00Z');f.executor.close()
 const running=await startServer({...f,port:0,sync:{rtt:null,github:null,rca:null,feature:f.feature,attribution:null,clock:()=>'2026-10-30T00:00:00Z'}});cleanup.push(()=>new Promise(r=>running.server.close(r)))
 expect((await(await fetch(running.url+'/api/records')).json()).records).toEqual([])
 await post(running.url,'/api/sync-attempts',{mutationId:'http-source',syncStart:'2026-10-27',syncEnd:'2026-10-27',sourceIds:['local-feature-execution']})
 expect((await settle(running.url)).state).toBe('succeeded')
 const read=async()=> (await(await fetch(running.url+'/api/records')).json()).records
 const records=await read();expect(records).toEqual(readCalendarEvidence({dbPath:f.appDbPath}).records)
 const row=records.find(row=>row.kind==='feature-candidate'),path=`/api/record-identities/v1-${encodeURIComponent(row.id)}/corrections`
 const body={action:'correct',expectedRevision:row.revision,mutationId:'lost-response',reason:'synthetic HTTP owner',value:{verdict:'real',reason:'owner'}}
 await post(running.url,path,body) // Response is deliberately not used; retry goes through the real endpoint.
 const retry=await post(running.url,path,body);expect(retry.status).toBe(200);const saved=await retry.json();expect(saved.history).toHaveLength(1)
 expect((await post(running.url,path,{...body,value:{verdict:'duplicate',reason:'changed'}})).status).toBe(409)
 expect((await post(running.url,path,{...body,mutationId:'stale'})).status).toBe(409)
 expect((await post(running.url,path,{...body,mutationId:'immutable',expectedRevision:saved.revision,value:{verdict:'real',reason:'owner',firstRecordedAt:'2099-01-01T00:00:00Z'}})).status).toBe(400)
 const calendar=await(await fetch(running.url+'/api/calendar?start=2026-10-27&end=2026-10-27')).json();expect(calendar.quality.span).toMatchObject({k:1,n:1})
 for(const source of calendar.sources){
  const original=await fetch(`${running.url}/api/evidence?id=${encodeURIComponent(source.id)}`);expect(sha256(Buffer.from(await original.arrayBuffer()))).toBe(source.sha256)
  for(const [i,input] of source.envelope.inputs.entries()){
   const result=await fetch(`${running.url}/api/evidence?id=${encodeURIComponent(source.id)}&input=${i}`)
   expect(result.status).toBe(200);expect(sha256(Buffer.from(await result.arrayBuffer()))).toBe(input.sha256)
  }
 }
 expect(await read()).toEqual(readCalendarEvidence({dbPath:f.appDbPath}).records)
 const before=f.project().quality.span
 writeFileSync(join(f.dir('run-a'),'findings/issues/I-1.md'),readFileSync(join(f.dir('run-a'),'findings/issues/I-1.md'),'utf8')+'\npassword = synthetic\n')
 await post(running.url,'/api/sync-attempts',{mutationId:'unsafe-source',syncStart:'2026-10-27',syncEnd:'2026-10-27',sourceIds:['local-feature-execution']})
 expect((await settle(running.url)).state).toBe('failed')
 expect(f.project().quality.span).toEqual(before)
})

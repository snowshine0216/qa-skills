import {afterEach,expect,test} from 'vitest'
import {readFileSync,writeFileSync,cpSync} from 'node:fs'
import {join} from 'node:path'
import {qualityFixture} from './fixtures/native.mjs'
const cleanup=[]
afterEach(()=>cleanup.splice(0).reverse().forEach(close=>close()))
test('real producer cohorts preserve3/4+2awaiting and exact Shanghai half-open endpoints independent from execution',async()=>{
 const f=qualityFixture(cleanup),at='2026-10-26T16:00:00Z'
 for(const [i,verdict] of ['real','real','duplicate','false-alarm','','needs-info'].entries())await f.add(i+1,verdict,at)
 await f.add(7,'real','2026-10-27T16:00:00Z')
 await f.sync('six')
 expect(f.project().quality.span).toMatchObject({k:3,n:4,awaiting:2,display:'75.0%',interval:{display:'30.1–95.4%'}})
 expect(f.project().feature.span.runs.eligible).toBe(0)
 expect(f.project('2026-10-28').quality.span).toMatchObject({k:1,n:1})
})
test('span sums k/n once rather than averaging daily rates; untimed legacy remains visible beside a new candidate',async()=>{
 const f=qualityFixture(cleanup)
 await f.add(1,'real','2026-10-27T00:00:00Z')
 for(const id of [2,3,4])await f.add(id,'false-alarm','2026-10-28T00:00:00Z')
 await f.sync('daily')
 expect(f.project('2026-10-27','2026-10-28').quality).toMatchObject({span:{k:1,n:4,display:'25.0%'},days:[{k:1,n:1},{k:0,n:3}]})
})
test('retained immutable clock conflict rejects the incoming source without replacing acknowledged originals',async()=>{
 const f=qualityFixture(cleanup),at='2026-10-27T00:00:00Z'
 await f.add(1,'real',at);await f.sync('first')
 const before=f.evidence(),path=join(f.dir('run-a'),'test-results.md')
 writeFileSync(path,readFileSync(path,'utf8').replaceAll(at,'2026-10-28T00:00:00Z'))
 expect((await f.sync('clock-conflict')).state).toBe('failed')
 expect(f.evidence().records).toEqual(before.records)
 expect(f.project().quality.span).toMatchObject({k:1,n:1})
})
test('explicit original-candidate linkage collapses only proven reclassification views; same-number reruns stay distinct',async()=>{
 const f=qualityFixture(cleanup),at='2026-10-27T00:00:00Z'
 await f.add(1,'real',at)
 cpSync(f.dir('run-a'),f.dir('reclassified'),{recursive:true})
 writeFileSync(join(f.dir('reclassified'),'run-context.json'),JSON.stringify({lineage:{relation:'reclassification',originalRun:'run-a'},candidateOrigins:{'DC-1':{run:'BCIN-1/run-a',id:'DC-1'}}}))
 await f.add(1,'duplicate',at,{name:'rerun',start:'2026-10-28 00:00'})
 writeFileSync(join(f.dir('rerun'),'run-context.json'),JSON.stringify({parentCampaignRun:'run-a'}))
 await f.sync('views')
 const result=f.project().quality.span
 expect(result).toMatchObject({k:2,n:2})
 expect(result.rows.find(row=>row.run==='BCIN-1/run-a').views).toHaveLength(2)
 expect(result.rows.find(row=>row.run==='BCIN-1/rerun').lineage.parentRun).toBe('run-a')
})
test('mixed legacy and new native rows remain separately reviewable without retroactive clock authority',async()=>{
 const f=qualityFixture(cleanup)
 await f.add(1,'real','2026-10-27T00:00:00Z')
 const path=join(f.dir('run-a'),'test-results.md'),text=readFileSync(path,'utf8')
 const withoutProof=text.replace(/<!-- qa-candidates\/v1 [^\n]+ -->/,'')
 writeFileSync(path,withoutProof);await f.sync('legacy')
 expect(f.project().quality.untimed).toHaveLength(1)
 await f.add(2,'duplicate','2026-10-27T01:00:00Z');await f.sync('new','2026-10-31T00:00:00Z')
 expect(f.project().quality.span).toMatchObject({k:1,n:1})
 expect(f.project().quality.untimed[0]).toMatchObject({id:'DC-1',firstRecordedAt:null})
})

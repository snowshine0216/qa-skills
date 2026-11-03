import {afterEach,expect,test} from 'vitest'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {correctRetainedRecord,clearRetainedCorrection,readRetainedRecord} from '../../../lib/dashboard/record-store.mjs'
import {qualityFixture} from './fixtures/native.mjs'
const cleanup=[]
afterEach(()=>cleanup.splice(0).reverse().forEach(close=>close()))
test('candidate override survives newer raw conflict, exact replay and stale/rejected changes; clear restores current source',async()=>{
 const f=qualityFixture(cleanup);await f.add(1,'false-alarm','2026-10-27T00:00:00Z');await f.sync('a')
 const record=f.evidence().records.find(row=>row.kind==='feature-candidate')
 const options={dbPath:f.appDbPath,recordId:record.id,expectedRevision:record.revision,mutationId:'candidate-owner',reason:'synthetic owner review',value:{verdict:'real',reason:'owner'}}
 const corrected=correctRetainedRecord(options);expect(correctRetainedRecord(options)).toEqual(corrected)
 expect(()=>correctRetainedRecord({...options,value:{verdict:'duplicate',reason:'changed'}})).toThrow('MUTATION_ID_CONFLICT')
 await f.add(1,'needs-info','2026-11-01T00:00:00Z');await f.sync('b','2026-10-31T00:00:00Z')
 const reopened=readRetainedRecord({dbPath:f.appDbPath,recordId:record.id})
 expect(reopened).toMatchObject({effectiveValue:{verdict:'real'},rawValue:{verdict:'needs-info'},conflict:{active:true}})
 expect(f.project().quality.span).toMatchObject({k:1,n:1})
 expect(()=>correctRetainedRecord({...options,mutationId:'stale'})).toThrow('STALE_REVISION')
 clearRetainedCorrection({...options,expectedRevision:reopened.revision,mutationId:'clear'})
 expect(f.project().quality.span).toMatchObject({k:0,n:0,awaiting:1})
})
test('changing native finding association under an acknowledged candidate identity rejects incoming source',async()=>{
 const f=qualityFixture(cleanup);await f.add(1,'real','2026-10-27T00:00:00Z');await f.add(2,'duplicate','2026-10-27T01:00:00Z');await f.sync('a')
 const before=f.evidence().records,path=join(f.dir('run-a'),'test-results.md')
 writeFileSync(path,readFileSync(path,'utf8').replaceAll('[I-1](findings/issues/I-1.md)','[I-2](findings/issues/I-2.md)'))
 expect((await f.sync('identity','2026-10-31T00:00:00Z')).state).toBe('failed')
 expect(f.evidence().records).toEqual(before)
})
test('typed owner verdict remains effective over equal-observation raw ambiguity with invariant native cohort proof',async()=>{
 const f=qualityFixture(cleanup);await f.add(1,'false-alarm','2026-10-27T00:00:00Z');await f.sync('a')
 const row=f.evidence().records.find(row=>row.kind==='feature-candidate')
 correctRetainedRecord({dbPath:f.appDbPath,recordId:row.id,expectedRevision:row.revision,mutationId:'ambiguous-owner',reason:'synthetic owner review',value:{verdict:'real',reason:'owner'}})
 await f.add(1,'needs-info','2026-11-01T00:00:00Z');await f.sync('b')
 expect(f.evidence().records.find(row=>row.kind==='feature-candidate').selection.state).toBe('ambiguous')
 expect(f.evidence().records.find(row=>row.kind==='feature-candidate').effectiveValue.verdict).toBe('real')
 expect(f.project().quality.span).toMatchObject({k:1,n:1,status:'partial'})
 expect(f.project().quality.span.qualifications).toContainEqual(expect.objectContaining({code:'CANDIDATE_OBSERVATION_AMBIGUOUS'}))
 const current=readRetainedRecord({dbPath:f.appDbPath,recordId:row.id})
 expect(current).toMatchObject({rawValue:null,conflict:{active:false},selection:{state:'ambiguous'}})
 clearRetainedCorrection({dbPath:f.appDbPath,recordId:row.id,expectedRevision:current.revision,mutationId:'clear-ambiguous',reason:'owner clear'})
 expect(f.project().quality.span).toMatchObject({k:0,n:0,rate:null})
 expect(readRetainedRecord({dbPath:f.appDbPath,recordId:row.id}).history.at(-1).action).toBe('clear')
})

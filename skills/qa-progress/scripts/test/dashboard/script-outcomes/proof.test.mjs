import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { artifact, row, proof } from './fixtures.mjs'
const window={start:'2026-10-29T16:00:00Z',end:'2026-10-30T16:00:00Z'}
const cases=[['two runs',value=>({...value,runs:value.runs.slice(0,2)})],['four runs',value=>({...value,runs:[...value.runs,{...value.runs[0],id:'fourth',result:'fail'}]})],
 ['duplicate',value=>({...value,runs:[value.runs[0],value.runs[0],value.runs[2]]})],['candidate mismatch',value=>({...value,candidateRevision:'different'})],
 ['wrong TC',value=>({...value,runs:value.runs.map(run=>({...run,tc:'OTHER'}))})],['wrong spec',value=>({...value,runs:value.runs.map(run=>({...run,specFile:'other.js'}))})],
 ['future',value=>({...value,runs:value.runs.map(run=>({...run,at:'2026-10-31T00:00:00Z'}))})],['retry',value=>({...value,runs:value.runs.map(run=>({...run,retries:1}))})],
 ['visible failure',value=>({...value,runs:value.runs.map(run=>({...run,visibleFailures:1}))})],['naked count',()=>({cleanCount:3})]]
it.each(cases)('keeps safe fixed claims unsupported: %s',async(name,change)=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'script-proof-')))
 try{
  const supplied=artifact(root,'claim',[row('TC-fixed',{outcome:'fixed',rerunEvidence:change(proof(root))})])
  const result=await readLocalSource({root,captured:{descriptor:supplied},request:{window}})
  expect(result.source.items[0]).toMatchObject({outcome:'fixed',script:{proof:{state:'unsupported'}}})
 }finally{rmSync(root,{recursive:true,force:true})}
})
it('accepts enclosing job/build context while rejecting explicit referenced scope mismatch',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'script-context-')))
 try{
  const evidence=proof(root)
  const runs=evidence.runs.map(run=>{
   const {job,build,...fact}=JSON.parse(readFileSync(join(root,run.evidence.path),'utf8'))
   const bytes=JSON.stringify(fact);writeFileSync(join(root,run.evidence.path),bytes)
   const {job:ignoredJob,build:ignoredBuild,...assertion}=run
   return {...assertion,evidence:{path:run.evidence.path,sha256:sha256(bytes)}}
  })
  const source=artifact(root,'context',[row('TC-fixed',{outcome:'fixed',rerunEvidence:{...evidence,runs}})])
  const result=await readLocalSource({root,captured:{descriptor:source},request:{window}})
  expect(result.source.items[0].script.proof.state).toBe('qualified')
 }finally{rmSync(root,{recursive:true,force:true})}
})

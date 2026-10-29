import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { eventId, site } from './fixtures/provider.mjs'
import { correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'

it.each(['complete','partial','none','edited'])('preserves owner correction/clear and independent issue for %s proof',async kind=>{
  const f=await refinedFixture({partialId:'a-partial-original',reverse:true})
  try{
    const independent=f.original('independent99',data=>({...data,observations:data.observations.map(observation=>({...observation,
      issue:{...observation.issue,id:'99',key:'INDEPENDENT-99',self:`https://${site}/rest/api/3/issue/99`}}))}))
    await f.admit([independent])
    const initial=f.record()
    correctRetainedRecord({dbPath:f.appDbPath,recordId:initial.id,expectedRevision:initial.revision,
      mutationId:'proof-owner',value:'ai-verify-pass',reason:'Synthetic original owner correction'})
    if(kind==='edited'){
      const edited=f.original('material-note-edit',data=>({...data,observations:data.observations.map(observation=>({...observation,
        comments:{...observation.comments,entries:observation.comments.entries.map(comment=>({...comment,body:'ai-verify: pass — changed verification note'}))}}))}))
      await f.admit([edited])
    }
    const normalized=f.normalized({inputs:kind==='none'?[]:kind==='partial'?[f.partial]:[f.complete]})
    await f.admit([normalized])
    const current=f.record(), eligible=kind==='complete'
    expect(current).toMatchObject({id:eventId('e2'),rawValue:'ai-verify-blocked',effectiveValue:'ai-verify-pass',conflict:{active:true}})
    expect(current.history).toHaveLength(1)
    expect(f.query().span.rtt.components.passed).toBe(eligible?2:1)
    expect(current.eventTime).toBe(eligible?'2026-10-27T02:00:00.000Z':null)
    clearRetainedCorrection({dbPath:f.appDbPath,recordId:current.id,expectedRevision:current.revision,
      mutationId:'proof-clear',reason:'Synthetic clear restores current raw only'})
    const beforeReplay=f.record()
    expect(f.query().span.rtt.components).toEqual({passed:1,failed:0,blocked:eligible?1:0})
    await f.admit([normalized])
    expect(f.record()).toEqual(beforeReplay)
    expect(f.record().history.map(event=>event.action)).toEqual(['correct','clear'])
    if(eligible){
      const output=execFileSync(process.execPath,[fileURLToPath(new URL('./fixtures/reopen.mjs',import.meta.url)),f.appDbPath],
        {encoding:'utf8',timeout:NODE_TIMEOUT_MS})
      expect(JSON.parse(output).span.rtt.components).toEqual({passed:1,failed:0,blocked:1})
    }
  }finally{f.close()}
},NODE_TIMEOUT_MS+5000)

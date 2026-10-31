import { it, expect } from 'vitest'
import { trustedPrSource } from '../../../lib/dashboard/pr-measures/provenance.mjs'
import { qualifiedPr } from '../../../lib/dashboard/pr-measures/retained.mjs'
import { retainedPrs } from '../../../lib/dashboard/pr-measures/last-good.mjs'
import { scenario } from './fixtures/equal-clock.mjs'
const changes = {
 absent: read => {read.provenance=[]},
 failed: read => {read.provenance[0].state='failed'},
 interrupted: read => {read.provenance[0].state='interrupted'},
 superseded: read => {read.provenance[0].state='superseded'},
 local: read => {read.provenance[0].captured.adapter='retained-local/v1'},
 key: read => {read.provenance[0].captured.sourceKey='wrong'},
 type: read => {read.provenance[0].captured.descriptor.type='item-snapshot'},
 contract: read => {read.provenance[0].captured.descriptor.contract='wrong'},
 fingerprint: read => {read.provenance[0].captured.fingerprint='0'.repeat(64)},
 capture: read => {read.provenance[0].captured.descriptor.sourceReader.id='wrong'},
 id: read => {read.provenance[0].receipt.source.id='wrong'},
 path: read => {read.provenance[0].receipt.source.path='wrong'},
 hash: read => {read.provenance[0].receipt.source.sha256='0'.repeat(64)},
 scope: read => {read.provenance[0].receipt.actualScope={}},
 malformed: read => {read.provenance=[{state:'succeeded',captured:null,receipt:null}]},
}
it('binds every genuine retained source to its exact committed captured run and leaves inputs immutable',async()=>{
 await scenario(async({sync,evidence})=>{
  await sync('initial');const value=evidence(),before=structuredClone(value)
  expect(value.records).toHaveLength(5)
  for(const record of value.records){expect(trustedPrSource(value.sources[0],record.prRead)).toBe(true);expect(qualifiedPr(record,value.sources).bound).toBe(true)}
  for(const change of Object.values(changes)){
   const input=structuredClone(value);for(const record of input.records)change(record.prRead)
   expect(input.records.every(record=>!qualifiedPr(record,input.sources).bound)).toBe(true)
   expect(retainedPrs(input)).toEqual([])
  }
  expect(value).toEqual(before)
 })
})
it('rejects output/envelope/acquisition mismatches without borrowing an unrelated successful run',async()=>{
 await scenario(async({sync,evidence,transport})=>{
  await sync('initial');transport.approvedReviewer='new-owner';await sync('policy');const value=evidence()
  for(const index of [0,1])for(const field of ['path','sha256','id','acquisition']){
   const input=structuredClone(value),source=input.sources[index]
   if(field==='acquisition')source.envelope.prEvidence.acquisition.sourceReader.root='wrong'
   else source[field]='wrong'
   const record=input.records[0]
   expect(trustedPrSource(source,record.prRead)).toBe(false)
   expect(retainedPrs(input).some(pr=>pr.number===1)).toBe(false)
  }
 })
})

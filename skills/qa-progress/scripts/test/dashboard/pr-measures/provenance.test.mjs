import { it, expect } from 'vitest'
import { trustedPrSource, acquiredPrSelection } from '../../../lib/dashboard/pr-measures/provenance.mjs'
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
const rows = record => record.sourceRevisions.map(revision => ({ source_revision: revision.revision,
  source_id: revision.sourceId, source_path: revision.sourcePath, source_sha256: revision.sourceSha256,
  item_json: JSON.stringify(revision.item) }))
it('derives the acquired domain from original envelopes and committed captures without trusting a caller kind or prefix', async () => {
  await scenario(async ({ sync, evidence }) => {
    await sync('initial')
    const input = evidence(), before = structuredClone(input), record = input.records[0]
    expect(acquiredPrSelection(record.id, rows(record), input.sources, record.prRead)).toMatchObject({ kind: 'pull-request' })
    expect(acquiredPrSelection('pr:["mstr-kiai/web-dossier",999]', rows(record), input.sources, record.prRead)).toBeNull()
    for (const change of Object.values(changes)) {
      const read = structuredClone(record.prRead)
      change(read)
      expect(acquiredPrSelection(record.id, rows(record), input.sources, read)).toBeNull()
    }
    for (const field of ['id', 'path', 'sha256']) {
      const sources = structuredClone(input.sources)
      sources[0][field] = 'wrong'
      expect(acquiredPrSelection(record.id, rows(record), sources, record.prRead)).toBeNull()
    }
    expect(input).toEqual(before)
  })
})
it('keeps every damaged participating acquired candidate in selection instead of promoting another binding', async () => {
  await scenario(async ({ sync, evidence, transport }) => {
    await sync('initial')
    transport.approvedReviewer = 'new-owner'
    await sync('policy')
    const input = evidence(), record = input.records[0], candidates = rows(record)
    candidates[0] = { ...candidates[0], source_path: 'damaged', item_json: JSON.stringify({
      ...record.sourceRevisions[0].item, observedAt: null }) }
    const selected = acquiredPrSelection(record.id, candidates, input.sources, record.prRead)
    expect(selected.state).toBe('ambiguous')
    expect(selected.candidates).toHaveLength(2)
    expect(selected.candidates.some(candidate => candidate.sourcePath === 'damaged')).toBe(true)
  })
})

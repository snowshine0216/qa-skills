import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { eventId } from './fixtures/provider.mjs'

it.each([['a-partial-original',false],['a-partial-original',true],['z-partial-original',false],['z-partial-original',true]])(
  'inherits exact complete proof, independent of partial source ID %s and reverse=%s', async (partialId,reverse)=>{
    const f=await refinedFixture({partialId,reverse})
    try{
      const before=readFileSync(join(f.root,f.complete.path),'utf8')
      expect(f.query().span.rtt.components.passed).toBe(1)
      await f.admit([f.normalized()])
      expect(f.record().rawValue).toBe('ai-verify-blocked')
      const result=f.query()
      expect(result.span.rtt.components).toEqual({passed:0,failed:0,blocked:1})
      expect(result.days[0].rtt.recordIds).toEqual([eventId('e2')])
      expect(result.span.rtt.reasons[0]).toMatchObject({outcome:'blocked',count:1,recordIds:[eventId('e2')]})
      const normalized=result.rtt.details.find(event=>event.proofRefs.some(ref=>ref.kind==='normalized-raw-revision'))
      expect(normalized).toMatchObject({eventTime:'2026-10-27T02:00:00.000Z',original:{observedAt:'2026-10-29T00:00:00Z'}})
      expect(normalized.proofRefs).toContainEqual(expect.objectContaining({sourceId:f.complete.id,path:f.complete.path,sha256:f.complete.sha256}))
      expect(result.rtt.details.some(event=>event.selection==='superseded-partial-proof')).toBe(true)
      expect(readFileSync(join(f.root,f.complete.path),'utf8')).toBe(before)
    }finally{f.close()}
  })

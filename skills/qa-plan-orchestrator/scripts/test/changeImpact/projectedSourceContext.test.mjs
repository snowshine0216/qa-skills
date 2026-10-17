import { expect, it } from 'vitest'
import { changeFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { buildProjectedChangeSourceContext } from '../../lib/changeImpact/projectedSourceContext.mjs'
import { buildProjectedChangeCoverage } from '../../lib/changeImpact/projectedChangeCoverage.mjs'
it('rejects unbound trace/diff narratives, aliased manifests and duplicate trace IDs',()=>{
 const x=changeFixture()
 for (const alter of [y=>{delete y.sourceBytesById['github:traceability']},y=>{y.sourceBytesById['github:diff']='invented'},y=>{y.sourceManifest.feature_id='wrong'},y=>{y.obligationLedger.obligations[0].source_refs[0].source_id='github:PR-2'}]) {
  const y=structuredClone(x.verifiedInputs);alter(y);expect(buildProjectedChangeSourceContext({verifiedInputs:y}).ok).toBe(false)
 }
})
it('does not reuse a passing map/plan view after one original target is removed',()=>{
 const x=changeFixture();const view=buildProjectedChangeCoverage({...x,spineEvidence:x.verifiedInputs})
 expect(view.ok).toBe(true)
 const broken=buildProjectedChangeCoverage({...x,mapping:{[x.rowId]:['Copy remains private','Unproved target']},spineEvidence:x.verifiedInputs})
 expect(broken.ok).toBe(false)
})
it('rejects stale receipt and dependency digests even when parsed values match',()=>{
 const x=changeFixture()
 for (const key of ['bindings_sha256','obligations_sha256','spine_sha256','decisions_sha256']) {
  const y=structuredClone(x.verifiedInputs);y.receipt[key]='f'.repeat(64);y.receiptBytes=JSON.stringify(y.receipt)
  expect(buildProjectedChangeSourceContext({verifiedInputs:y}).ok).toBe(false)
 }
})
it('returns independent source-group failures and never mutates frozen evidence inputs',async()=>{
 const {readFile}=await import('node:fs/promises')
 const {deepFreeze}=await import('../spineEvidence/fixtures/projectionFixture.mjs')
 const code=await readFile(new URL('../../lib/changeImpact/projectedSourceContext.mjs',import.meta.url),'utf8')
 expect(code).not.toMatch(/function sourceGroup\([^)]*\bfailures\b/)
 const input=structuredClone(changeFixture().verifiedInputs)
 input.obligationLedger.obligations=[]
 input.dependencyBytes.obligations=JSON.stringify(input.obligationLedger)
 deepFreeze(input)
 const before=JSON.stringify(input)
 const result=buildProjectedChangeSourceContext({verifiedInputs:input})
 expect(result.ok).toBe(false)
 expect(result.failures).toContain('empty source obligation group: PR-1')
 expect(JSON.stringify(input)).toBe(before)
})
it('rejects stale raw decisions rather than reusing a matching snapshot digest',()=>{
 const input=structuredClone(changeFixture().verifiedInputs)
 input.decisions={injected:{status:'accepted'}}
 input.dependencyBytes.raw_decisions=JSON.stringify(input.decisions)
 expect(buildProjectedChangeSourceContext({verifiedInputs:input}).ok).toBe(false)
})

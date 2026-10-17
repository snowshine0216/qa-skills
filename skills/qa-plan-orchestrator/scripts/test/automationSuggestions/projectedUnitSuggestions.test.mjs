import { expect,it } from 'vitest'
import { componentChangeFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { buildProjectedChangeCoverage } from '../../lib/changeImpact/projectedChangeCoverage.mjs'
import { projectedUnitSuggestions } from '../../lib/automationSuggestions/projectedUnitSuggestions.mjs'
import { deriveProjectedSuggestions } from '../../lib/automationSuggestions/projectedSuggestions.mjs'
it('uses only exact referenced hunk path, planned typed cases and matching PR repo',()=>{
 const x=componentChangeFixture();const changeCoverage=buildProjectedChangeCoverage({...x,spineEvidence:x.verifiedInputs});expect(changeCoverage.failures).toEqual([])
 const result=deriveProjectedSuggestions({changeCoverage,sourceContext:x.sourceContext})
 expect(result.unitRows).toEqual([expect.objectContaining({repo:'owner/repo',path:'src/copy.ts',function:'—',cases:expect.stringContaining('check-component')})])
 expect(result.unmintable).toEqual([])
 expect(result.lineage.unit[0]).toMatchObject({check_id:'check-component',row_id:x.rowId})
})
it('records unattributable checks without guessing target prose and rejects known-path missing repo',()=>{
 const x=componentChangeFixture();const coverage=buildProjectedChangeCoverage({...x,spineEvidence:x.verifiedInputs})
 const unknown=structuredClone(coverage);unknown.strictProof.projection.rows[0].planned_technical_checks[0].source_refs[0].locator='line:9999'
 expect(projectedUnitSuggestions(unknown,x.sourceContext)).toMatchObject({unitRows:[],unmintable:[{check_id:'check-component',row_id:x.rowId,reason:expect.stringContaining('No exact attributable')}]})
 const context=structuredClone(x.sourceContext);context.repoByChangeId['PR-1']=''
 expect(()=>projectedUnitSuggestions(coverage,context)).toThrow(/AUTOMATION_PROVENANCE_INVALID/)
})

import { createHash } from 'node:crypto'
import { refreshChangeFixtureBytes } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { buildProjectedChangeSourceContext } from '../../lib/changeImpact/projectedSourceContext.mjs'

function rangedPatchCoverage(patch, locator, quote) {
 const x=componentChangeFixture()
 const hash=createHash('sha256').update(patch).digest('hex')
 x.verifiedInputs.sourceBytesById['github:PR-1']=patch
 const seen=new Set()
 function update(value) {
  if(!value||typeof value!=='object'||seen.has(value))return
  seen.add(value)
  if(value.source_id==='github:PR-1') {
   value.sha256=hash
   if(Object.hasOwn(value,'quote')) {value.locator=locator;value.quote=quote}
  }
  for(const item of Object.values(value))update(item)
 }
 update(x)
 x.planText=x.planText.replace(/```json\n[\s\S]*?\n```/,'```json\n'+JSON.stringify({schema:'qpo-planned-technical-checks/v1',checks:[x.check]})+'\n```')
 refreshChangeFixtureBytes(x.verifiedInputs)
 const sourceContext=buildProjectedChangeSourceContext({verifiedInputs:x.verifiedInputs})
 const changeCoverage=buildProjectedChangeCoverage({...x,spineEvidence:x.verifiedInputs,sourceContext})
 expect(changeCoverage.ok).toBe(true)
 expect(changeCoverage.strictProof.status).toBe('pass')
 return {x,hash,changeCoverage,sourceContext}
}
const crossFilePatch=(first,second)=>`diff --git a/src/a.ts b/src/a.ts\n@@ -1 +1 @@\n${first}\ndiff --git a/src/b.ts b/src/b.ts\n@@ -1 +1 @@\n${second}\n`

it('attributes a legal cross-file range to the hunk actually containing the quote',()=>{
 const patch=crossFilePatch('+unrelated()','+required()')
 const {changeCoverage,sourceContext,hash}=rangedPatchCoverage(patch,'line:3-6','+required()')
 const result=deriveProjectedSuggestions({changeCoverage,sourceContext})
 expect(result.unitRows).toEqual([expect.objectContaining({path:'src/b.ts',function:'—'})])
 expect(result.lineage.unit[0]).toMatchObject({path:'src/b.ts',source_ref:{source_id:'github:PR-1',sha256:hash,locator:'line:3-6',quote:'+required()'}})
 expect(result.unmintable).toEqual([])
 expect(changeCoverage.strictProof.projection.rows[0].planned_technical_checks[0].status).toBe('planned')
})

it('retains ambiguous duplicate quotes in the audit instead of choosing a file',()=>{
 const {changeCoverage,sourceContext}=rangedPatchCoverage(crossFilePatch('+required()','+required()'),'line:3-6','+required()')
 const result=deriveProjectedSuggestions({changeCoverage,sourceContext})
 expect(result.unitRows).toEqual([])
 expect(result.lineage.unit).toEqual([])
 expect(result.unmintable).toEqual([{check_id:'check-component',row_id:'copy:service.copyFilter replaces all predicates',reason:expect.stringContaining('ambiguous quote')}])
})

it('accepts an unambiguous single-file quoted hunk and refuses mismatched source lineage',()=>{
 const patch='diff --git a/src/only.ts b/src/only.ts\n@@ -1 +1 @@\n+required()\n'
 const {changeCoverage,sourceContext,hash}=rangedPatchCoverage(patch,'line:1-3','+required()')
 const result=deriveProjectedSuggestions({changeCoverage,sourceContext})
 expect(result.unitRows[0].path).toBe('src/only.ts')
 expect(result.lineage.unit[0].source_ref.sha256).toBe(hash)
 const stale=structuredClone(sourceContext)
 stale.sourceGroups[0].sha256='0'.repeat(64)
 expect(projectedUnitSuggestions(changeCoverage,stale).unitRows).toEqual([])
})

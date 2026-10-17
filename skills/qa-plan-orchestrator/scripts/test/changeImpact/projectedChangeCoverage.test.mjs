import { describe, expect, it } from 'vitest'
import { changeFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { buildProjectedChangeSourceContext, buildProjectedChangeCoverage } from '../../lib/changeImpact/projectedChangeCoverage.mjs'
import { scoreFindings } from '../../lib/changeImpact/scoreFindings.mjs'


describe('source-accounted change coverage', () => {
  it('accounts exact fresh atoms with current all-target proof and no runtime claim', () => {
    const x = changeFixture(); expect(x.sourceContext.failures).toEqual([])
    const view = buildProjectedChangeCoverage({ ...x, spineEvidence: x.verifiedInputs })
    expect(view.failures).toEqual([])
    expect(scoreFindings(x.sourceContext.atoms, x.planText, { changeCoverage: view })).toEqual(x.sourceContext.atoms.map(atom => expect.objectContaining({ ...atom, status: 'covered', reason: expect.stringContaining('[source-accounted]') })))
    expect(view.atomAudits[0]).toMatchObject({ runtime_execution: 'not_claimed', obligation_ids: ['o-copy'], row_ids: [x.rowId] })
  })
  it('rejects injected same-PR tuples, invalid present views and stale plan text', () => {
    const x = changeFixture(); const view = buildProjectedChangeCoverage({ ...x, spineEvidence: x.verifiedInputs })
    for (const atoms of [[{ ...x.sourceContext.atoms[0], subject: 'invented' }], [{ ...x.sourceContext.atoms[0], state: 'open' }]]) expect(()=>scoreFindings(atoms,x.planText,{changeCoverage:view})).toThrow(/CHANGE_IMPACT_PROJECTION_INVALID/)
    expect(()=>scoreFindings(x.sourceContext.atoms,x.planText+'stale',{changeCoverage:view})).toThrow(/CHANGE_IMPACT_PROJECTION_INVALID/)
    expect(()=>scoreFindings([],x.planText,{changeCoverage:undefined})).toThrow(/CHANGE_IMPACT_PROJECTION_INVALID/)
  })
  it('rejects hash drift, duplicate trace changes, empty groups and failed UI/map proof', () => {
    const x = changeFixture()
    for (const alter of [y=>{ y.sourceBytesById['github:PR-1']+='drift' },y=>{y.obligationLedger.obligations=[]},y=>{y.sourceManifest.sources.push({...y.sourceManifest.sources[2]})}]) {
      const y=structuredClone(x.verifiedInputs); alter(y); expect(buildProjectedChangeSourceContext({verifiedInputs:y}).ok).toBe(false)
    }
    for (const patch of [{ planText:x.planText.replace('editable private copy.','missing.') },{mapping:{}}]) expect(buildProjectedChangeCoverage({...x,...patch,spineEvidence:x.verifiedInputs}).ok).toBe(false)
  })
})

it('retains mixed supporting context without inventing helper UI, and checks every source owner',async()=>{
 const {supportingFixture,refreshChangeFixtureBytes}=await import('../spineEvidence/fixtures/projectionFixture.mjs')
 const {deriveProjectedSuggestions}=await import('../../lib/automationSuggestions/projectedSuggestions.mjs')
 const x=changeFixture();const support=supportingFixture();const ref=x.row.source_bridges[0].source_refs[0]
 const raw='harness:waitForClient';const id='o-harness'
 const obligation={...support.obligationLedger.obligations[0],obligation_id:id,source_refs:[ref]}
 const row={...support.row,row_id:raw,obligation_ids:[id],source_bridges:[{obligation_id:id,source_refs:[ref],supports:['supporting-context']}],supporting_context:{...support.row.supporting_context,source_refs:[ref]}}
 x.obligationLedger.obligations.push(obligation)
 x.spine.dimensions.push({id:'harness',source:'fixture#line:1',values:[{value:'waitForClient',required_client_journey:obligation.required_client_journey}]})
 x.bindings.bindings.push({obligation_id:id,disposition:'represented',targets:[{dimension_id:'harness',value:'waitForClient'}]})
 x.bindings.execution_projection.rows.push(row)
 refreshChangeFixtureBytes(x.verifiedInputs)
 x.sourceContext=buildProjectedChangeSourceContext({verifiedInputs:x.verifiedInputs})
 const view=buildProjectedChangeCoverage({...x,spineEvidence:x.verifiedInputs})
 expect(view.failures).toEqual([])
 expect(view.atomAudits[0].disposition_counts).toMatchObject({executable:1,'supporting-context':1})
 expect(view.atomAudits[0].obligation_ids).toEqual(['o-copy','o-harness'])
 expect(deriveProjectedSuggestions({changeCoverage:view,sourceContext:x.sourceContext}).e2eRows).toHaveLength(1)
 const bad=structuredClone(x.verifiedInputs);bad.bindings.bindings.pop();bad.dependencyBytes.bindings=JSON.stringify(bad.bindings)
 expect(buildProjectedChangeCoverage({...x,spineEvidence:bad}).ok).toBe(false)
})

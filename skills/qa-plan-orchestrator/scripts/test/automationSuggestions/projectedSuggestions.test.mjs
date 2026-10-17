import { expect, it } from 'vitest'
import { changeFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { buildProjectedChangeCoverage } from '../../lib/changeImpact/projectedChangeCoverage.mjs'
import { deriveProjectedSuggestions } from '../../lib/automationSuggestions/projectedSuggestions.mjs'
it('derives only complete current assignments with real lineage and no invented client products',()=>{
 const x=changeFixture();const changeCoverage=buildProjectedChangeCoverage({...x,spineEvidence:x.verifiedInputs})
 const result=deriveProjectedSuggestions({changeCoverage,sourceContext:x.sourceContext})
 expect(result.e2eRows).toEqual([expect.objectContaining({change_id:'PR-1',surface:'Library-Report',mode:'authoring',oracle:x.row.contract.witnesses[0].oracle.text,skip:'—'})])
 expect(result.lineage.e2e[0].assignments[0]).toMatchObject({row_id:x.rowId,witness_id:'copy-private',source_id:'github:PR-1'})
 expect(result.unitRows).toEqual([])
 expect(()=>deriveProjectedSuggestions({changeCoverage:{...changeCoverage,ok:false},sourceContext:x.sourceContext})).toThrow(/CHANGE_IMPACT_PROJECTION_INVALID/)
})

it('rejects forged extra or edited live derived rows and stale proof generation',async()=>{
 const {renderFindings,insertChangeImpactSection}=await import('../../lib/changeImpact/renderFindings.mjs')
 const {scoreFindings}=await import('../../lib/changeImpact/scoreFindings.mjs')
 const {liveChangeImpactGaps}=await import('../../lib/generator/livePlanContract.mjs')
 const {liveAutomationGaps}=await import('../../lib/automationSuggestions/automationGaps.mjs')
 const {renderAutomationSuggestions,insertAutomationSuggestionsSection}=await import('../../lib/automationSuggestions/renderAutomationSuggestions.mjs')
 const x=changeFixture();const view=buildProjectedChangeCoverage({...x,spineEvidence:x.verifiedInputs})
 const first=insertChangeImpactSection(x.planText,renderFindings(scoreFindings(x.sourceContext.atoms,x.planText,{changeCoverage:view})))
 const final=insertAutomationSuggestionsSection(first,renderAutomationSuggestions(deriveProjectedSuggestions({changeCoverage:view,sourceContext:x.sourceContext})))
 const options={changeCoverage:view,sourceContext:x.sourceContext}
 expect(liveChangeImpactGaps(final,x.spine.platform_matrix,options)).toEqual([])
 expect(liveAutomationGaps(final,options)).toEqual([])
 expect(liveChangeImpactGaps(final.replace('Reviewed source facts','Forged pass'),[],options).length).toBeGreaterThan(0)
 expect(liveAutomationGaps(final.replace('| authoring |','| consumption |'),options).length).toBeGreaterThan(0)
 expect(liveAutomationGaps(final.replace('editable private copy.','injected oracle.'),options).length).toBeGreaterThan(0)
 x.mapping[x.rowId]='wrong'
 expect(liveChangeImpactGaps(final,[],options).length).toBeGreaterThan(0)
})

// Unsupported automation keeps the existing one-skip-per-change/surface table
// grain; complete source-proved assignments remain in the derived lineage.
function retainedSurfaceFixture(surface, multiple = false) {
 const x=changeFixture();const coordinate={token:surface,mode:'authoring'}
 x.spine.platform_matrix=[{token:surface,modes:['authoring']}]
 x.obligationLedger.obligations[0].required_client_journey.surfaces=[`${surface}/authoring`]
 x.row.required_coordinates=[coordinate]
 x.row.coordinate_requirements[0].raw_coordinate=`${surface}/authoring`
 x.row.coordinate_requirements[0].target_coordinates=[coordinate]
 x.row.contract.witnesses[0].coordinates=[coordinate]
 x.planText=x.planText.replaceAll('Library-Report',surface)
 if(multiple) {
  x.row.contract.witnesses.push({witness_id:'edit-private',coordinates:[coordinate],action_fragments:['Edit the copied filter.'],transition:{relation:'change',subject:'report filter'},oracle:{kind:'visible_state',subject:'report filter',expected:'edited private copy',text:'The report filter contains the edited private copy.'}})
  x.planText+='            - Edit the copied filter.\n                - The report filter contains the edited private copy.\n'
 }
 return x
}

async function refreshSuggestions(fixture) {
 let input=structuredClone(fixture)
 const {createHash}=await import('node:crypto')
 const {refreshChangeFixtureBytes}=await import('../spineEvidence/fixtures/projectionFixture.mjs')
 const {buildProjectedChangeSourceContext}=await import('../../lib/changeImpact/projectedSourceContext.mjs')
 const {renderFindings,insertChangeImpactSection}=await import('../../lib/changeImpact/renderFindings.mjs')
 const {scoreFindings}=await import('../../lib/changeImpact/scoreFindings.mjs')
 const {renderAutomationSuggestions,insertAutomationSuggestionsSection}=await import('../../lib/automationSuggestions/renderAutomationSuggestions.mjs')
 let x=input.verifiedInputs
 x.planText=input.planText;x.decisions=input.decisions
 x.sourceBytesById['github:traceability']=x.sourceBytesById['github:traceability'].replaceAll('Library-Report',input.spine.platform_matrix[0].token)
 for(const source of x.sourceManifest.sources) source.sha256=createHash('sha256').update(x.sourceBytesById[source.source_id]).digest('hex')
 input=refreshChangeFixtureBytes(input);x=input.verifiedInputs
 const sourceContext=buildProjectedChangeSourceContext({verifiedInputs:x})
 const changeCoverage=buildProjectedChangeCoverage({...input,spineEvidence:x,sourceContext})
 expect(changeCoverage.ok).toBe(true)
 expect(changeCoverage.strictProof.status).toBe('pass')
 const suggestions=deriveProjectedSuggestions({changeCoverage,sourceContext})
 const first=insertChangeImpactSection(input.planText,renderFindings(scoreFindings(sourceContext.atoms,input.planText,{changeCoverage})))
 const final=insertAutomationSuggestionsSection(first,renderAutomationSuggestions(suggestions))
 return {suggestions,final,options:{changeCoverage,sourceContext}}
}

it.each(['Workstation-Report','Webstation-Report','BIWeb-Report'])('keeps a proved retained %s assignment explicitly skipped',async(surface)=>{
 const {liveAutomationGaps}=await import('../../lib/automationSuggestions/automationGaps.mjs')
 const {suggestions,final,options}=await refreshSuggestions(retainedSurfaceFixture(surface))
 expect(liveAutomationGaps(final,options)).toEqual([])
 expect(suggestions.e2eRows).toHaveLength(1)
 expect(suggestions.e2eRows[0]).toMatchObject({change_id:'PR-1',surface,skip:expect.stringContaining('is not Library')})
 expect(suggestions.lineage.e2e[0].assignments[0]).toMatchObject({row_id:'copy:service.copyFilter replaces all predicates',witness_id:'copy-private',coordinate:{token:surface,mode:'authoring'}})
})

it('preserves distinct non-Library witnesses under one legacy-shaped skip without duplicate-skip gaps',async()=>{
 const {liveAutomationGaps}=await import('../../lib/automationSuggestions/automationGaps.mjs')
 const {suggestions,final,options}=await refreshSuggestions(retainedSurfaceFixture('Workstation-Report',true))
 expect(liveAutomationGaps(final,options)).toEqual([])
 expect(suggestions.e2eRows).toHaveLength(1)
 expect(suggestions.e2eRows[0]).toMatchObject({surface:'Workstation-Report',mode:'—',transition:'—',oracle:'—',skip:expect.stringContaining('is not Library')})
 const assignments=suggestions.lineage.e2e[0].assignments
 expect(assignments.map(row=>row.witness_id)).toEqual(['copy-private','edit-private'])
 expect(assignments.every(row=>row.coordinate.token==='Workstation-Report'&&row.coordinate.mode==='authoring')).toBe(true)
 expect(liveAutomationGaps(final.replace('| Workstation-Report |','| Library-Report |'),options).length).toBeGreaterThan(0)
})

it('mints no suggestion or skip for an explicitly excluded non-Library client',async()=>{
 const {excludedFixture}=await import('../spineEvidence/fixtures/projectionFixture.mjs')
 const x=retainedSurfaceFixture('Workstation-Report')
 const excluded=JSON.parse(JSON.stringify(excludedFixture()).replaceAll('Library-Report','Workstation-Report'))
 const ref=x.row.source_bridges[0].source_refs[0]
 const bindRefs=value=>Array.isArray(value)?value.map(bindRefs):value&&typeof value==='object'
  ?value.source_id==='fixture'?structuredClone(ref):Object.fromEntries(Object.entries(value).map(([key,item])=>[key,bindRefs(item)])):value
 x.row=bindRefs(excluded.row);x.bindings.execution_projection.rows=[x.row]
 x.decisions=excluded.decisions;x.mapping={};x.verifiedInputs.mapping=x.mapping
 const {suggestions,final,options}=await refreshSuggestions(x)
 expect(suggestions.e2eRows).toEqual([])
 expect(suggestions.lineage.e2e).toEqual([])
 const {liveAutomationGaps}=await import('../../lib/automationSuggestions/automationGaps.mjs')
 expect(liveAutomationGaps(final,options)).toEqual([])
})

it('retains different proved modes in lineage without inventing an executable non-Library row',async()=>{
 const x=retainedSurfaceFixture('Workstation-Report',true)
 const consumption={token:'Workstation-Report',mode:'consumption'}
 x.spine.platform_matrix[0].modes.push('consumption')
 x.obligationLedger.obligations[0].required_client_journey.surfaces.push('Workstation-Report/consumption')
 x.row.required_coordinates.push(consumption)
 x.row.coordinate_requirements.push({...structuredClone(x.row.coordinate_requirements[0]),requirement_id:'copy-consumption',raw_coordinate:'Workstation-Report/consumption',target_coordinates:[consumption]})
 x.row.contract.witnesses[1].coordinates=[consumption]
 x.planText+='        - <P1> Edited copy consumption\n            - Applies to: Workstation-Report/consumption\n            - Edit the copied filter.\n                - The report filter contains the edited private copy.\n'
 x.mapping[x.rowId]=['Copy remains private','Edited copy consumption']
 const {suggestions,final,options}=await refreshSuggestions(x)
 expect(suggestions.e2eRows).toHaveLength(1)
 expect(suggestions.e2eRows[0]).toMatchObject({mode:'—',skip:expect.stringContaining('is not Library')})
 expect(suggestions.lineage.e2e[0].assignments.map(row=>row.coordinate)).toEqual([{token:'Workstation-Report',mode:'authoring'},consumption])
 const {liveAutomationGaps}=await import('../../lib/automationSuggestions/automationGaps.mjs')
 expect(liveAutomationGaps(final,options)).toEqual([])
 expect(liveAutomationGaps(final)).toEqual([])
})

it('retains Library strictness and nonprojected skip uniqueness and eligibility',async()=>{
 const {liveAutomationGaps}=await import('../../lib/automationSuggestions/automationGaps.mjs')
 const {renderAutomationSuggestions}=await import('../../lib/automationSuggestions/renderAutomationSuggestions.mjs')
 const library=await refreshSuggestions(changeFixture())
 expect(library.suggestions.e2eRows[0]).toMatchObject({surface:'Library-Report',mode:'authoring',skip:'—'})
 const forged=library.final.replace('| — | merged |','| unsupported | merged |')
 expect(liveAutomationGaps(forged,library.options)).toContain('non-empty skip on Library')
 const {suggestions}=await refreshSuggestions(retainedSurfaceFixture('Workstation-Report',true))
 const duplicate=renderAutomationSuggestions({...suggestions,e2eRows:[...suggestions.e2eRows,...suggestions.e2eRows]})
 expect(liveAutomationGaps(duplicate)).toContain('duplicate skip (change_id, surface)')
 const eligible=renderAutomationSuggestions({...suggestions,e2eRows:suggestions.e2eRows.map(row=>({...row,skip:'—'}))})
 expect(liveAutomationGaps(eligible)).toContain('empty skip on non-Library Workstation-Report')
})

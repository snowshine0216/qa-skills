// Pure suggestions from complete current UI assignments and typed planned checks.
import { assertCurrentChangeCoverage, projectionError } from '../changeImpact/projectedChangeCoverage.mjs'
import { canonical } from '../spineEvidence/spineProjectionSchema.mjs'
import { projectedUnitSuggestions } from './projectedUnitSuggestions.mjs'
import { isLibraryAuthorable, skipReason } from './e2eSurfaces.mjs'
const coordinateKey=coordinate=>`${coordinate.token}/${coordinate.mode}`
function suggestionRow(coordinate,witness,group,context) {
  const library=isLibraryAuthorable(coordinate.token)
  return {change_id:group.change_id,surface:coordinate.token,mode:library?coordinate.mode:'—',
    transition:library?`${witness.action_fragments.join(' → ')}; ${witness.transition.subject} ${witness.transition.relation}`:'—',
    oracle:library?witness.oracle.text:'—',sentinel:'—',fixture_role:'—',skip:library?'—':skipReason(coordinate.token),
    state:context.traceRows.find(item=>item.change_id===group.change_id).state.toLowerCase()}
}
function uiItems(coverage,context) {
  return coverage.strictProof.projection.rows.filter(row=>row.disposition==='executable').flatMap(row=>{
    const groups=context.sourceGroups.filter(group=>group.obligation_ids.some(id=>row.obligation_ids.includes(id)))
    const allowed=new Set([...(coverage.strictProof.projection.requiredCoordinatesByRowId.get(row.row_id)??[]),...(coverage.strictProof.projection.alternativeCoordinateGroupsByRowId.get(row.row_id)??[]).flatMap(group=>group.coordinates)].map(coordinateKey))
    return coverage.strictProof.rowProofs.get(row.row_id).witnessAssignments.flatMap(assignment=>{
      const witness=row.contract.witnesses.find(item=>item.witness_id===assignment.witness_id)
      return assignment.coordinates.filter(coordinate=>allowed.has(coordinateKey(coordinate))).flatMap(coordinate=>groups.map(group=>({
        row:suggestionRow(coordinate,witness,group,context),
        assignment:{source_id:group.source_id,source_sha256:group.sha256,obligation_ids:group.obligation_ids.filter(id=>row.obligation_ids.includes(id)),row_id:row.row_id,...structuredClone(assignment),coordinate:structuredClone(coordinate)},
      })))
    })
  })
}
function mergeUi(items) {
  const groups=new Map()
  for (const item of items) {
    const key=item.row.skip==='—' ? canonical(['surface','mode','transition','oracle','sentinel'].map(field=>item.row[field]))
      : canonical([item.row.change_id,item.row.surface])
    groups.set(key,[...(groups.get(key)??[]),item])
  }
  return [...groups.values()].map(items=>{
    const ids=[...new Set(items.map(item=>item.row.change_id))].sort()
    return {row:{...items.find(item=>item.row.change_id===ids[0]).row,change_id:ids.join('; ')},assignments:items.map(item=>item.assignment)}
  })
}
export function deriveProjectedSuggestions({changeCoverage,sourceContext}) {
  const coverage=assertCurrentChangeCoverage(changeCoverage,changeCoverage?.corePlanText)
  const context=coverage.sourceContext
  if (!sourceContext?.ok || canonical(sourceContext.header)!==canonical(context.header)) throw projectionError(['suggestion source context generation mismatch'])
  const ui=mergeUi(uiItems(coverage,context));const unit=projectedUnitSuggestions(coverage,context)
  return {unitRows:unit.unitRows,e2eRows:ui.map(item=>item.row),lineage:{unit:unit.lineage,e2e:ui},unmintable:unit.unmintable}
}

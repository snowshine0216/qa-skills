import {canonicalJson} from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
const key=row=>canonicalJson([row.namespace,row.run,row.id])
const originKey=row=>row.lineage?.originalCandidate ? canonicalJson([row.namespace,row.lineage.originalCandidate.run,row.lineage.originalCandidate.id]) : key(row)
export function reconcileCandidates(rows) {
 const groups=[...new Set(rows.map(originKey))]
 return groups.map(id=>{
  const views=rows.filter(row=>originKey(row)===id),original=views.find(row=>key(row)===id)
  const base=original??views[0]
  const differingClock=views.some(view=>view.firstRecordedAt!==base.firstRecordedAt)
  const correction=base.history?.at(-1)?.action==='correct'
  const differingValue=!correction && new Set(views.map(view=>canonicalJson(view.value))).size>1
  const code=!original?'CANDIDATE_ORIGIN_UNPROVEN':differingClock?'CANDIDATE_VIEW_CLOCK_CONFLICT':
   views.find(view=>view.code)?.code??(differingValue?'CANDIDATE_VIEW_VERDICT_CONFLICT':null)
  return {...base,code,views,recordIds:views.map(view=>view.recordId)}
 })
}

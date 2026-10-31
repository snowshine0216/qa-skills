import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { qualifiedPr } from './retained.mjs'
import { projectPrEvidence } from './normalize.mjs'
import { selectHistory } from './history.mjs'
import { trustedPrSource, trustedPrRecord } from './provenance.mjs'

function readerScope(descriptor) {
  if (!descriptor) return null
  return { ...descriptor, sourceReader:{ ...descriptor.sourceReader, approvedReviewer:null } }
}
function continuityCandidate(record, candidate, sources, descriptor) {
  const revision=record.sourceRevisions.find(row=>row.revision===candidate.revision)
  if (!revision || ['sourceId','sourcePath','sourceSha256'].some(key=>candidate[key]!==revision[key])) return null
  const source=sources.find(source=>source.id===revision.sourceId && source.path===revision.sourcePath &&
    source.sha256===revision.sourceSha256 && source.envelope?.type==='github-pr-evidence' && trustedPrSource(source,record.prRead))
  if (!source || canonicalJson(readerScope(source.envelope.prEvidence?.acquisition))!==canonicalJson(readerScope(descriptor))) return null
  const item=projectPrEvidence(source.envelope.prEvidence).items.find(item=>item.id===record.id)
  return item && canonicalJson(item)===canonicalJson(revision.item) ? item : null
}
function continuityMeaning(item) {
  const {confirmation,suggestionHistory,confirmationHistory,...facts}=item.pr
  const {state,gap,readGap,...answer}=confirmation
  return canonicalJson({...item,pr:{...facts,confirmation:answer}})
}
function authorityOnly(items) {
  const confirmations=items.map(item=>item.pr.confirmation)
  return confirmations.some(value=>value.gap==='HUMAN_REVIEWER_REQUIRED') &&
    confirmations.some(value=>value.gap===null) && confirmations.every(value=>
      value.gap==='HUMAN_REVIEWER_REQUIRED' ? value.state==='unavailable' :
        value.gap===null && ['confirmed','stale'].includes(value.state)) &&
    items.every(item=>continuityMeaning(item)===continuityMeaning(items[0]))
}
function historyContinuity(record, sources, descriptor) {
  if (!descriptor) return null
  const items=record.selection.candidates.map(candidate=>continuityCandidate(record,candidate,sources,descriptor))
  if (!items.length || items.some(item=>!item) || !authorityOnly(items)) return null
  const families=['suggestion','confirmation'].map(family=>selectHistory(items.map(item=>({history:item.pr[`${family}History`]}))))
  if (families.some(family=>family.selection.state!=='complete')) return null
  // This input acknowledges history only. Ambiguous facts/answers cannot become a fallback.
  return {repository:items[0].pr.repository,number:items[0].pr.number,
    suggestionHistory:families[0].history,confirmationHistory:families[1].history}
}
// Reuse retained selection and envelope binding; never order facts by a failed read.
export function retainedPrs({ records = [], sources = [] } = {}, descriptor) {
  return records.filter(record => record.kind === 'pull-request').flatMap(record=>{
    const trusted=trustedPrRecord(record,sources)
    if (trusted.selection.state==='unavailable') return []
    record=trusted
    if (record.selection.state==='ambiguous') {
      const continuity=historyContinuity(record,sources,descriptor)
      return continuity ? [continuity] : []
    }
    if (descriptor && !sources.some(source => source.id === record.evidence.sourceId &&
      canonicalJson(readerScope(source.envelope?.prEvidence?.acquisition)) === canonicalJson(readerScope(descriptor)))) return []
    const retained=qualifiedPr(record,sources)
    return retained.bound ? [retained.pr] : []
  })
}

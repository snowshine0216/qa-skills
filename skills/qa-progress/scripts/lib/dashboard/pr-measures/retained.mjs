import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { projectPrEvidence } from './normalize.mjs'
import { selectHistory } from './history.mjs'
import { unansweredAvailability, prMeaning } from '../records/pr-selection.mjs'
import { trustedPrSource, trustedPrRecord } from './provenance.mjs'
function boundContext(record, revision, sources) {
  const source=sources.find(source=>source.id===revision?.sourceId && source.sha256===revision?.sourceSha256 &&
    source.path===revision?.sourcePath && source.envelope?.type==='github-pr-evidence' && trustedPrSource(source,record.prRead))
  const item=source && projectPrEvidence(source.envelope.prEvidence).items.find(item=>item.id===record.id)
  return item && canonicalJson(item)===canonicalJson(revision.item) ? {pr:item.pr,source,revision} : null
}
const boundCandidate=(record,revision,sources)=>boundContext(record,revision,sources)?.pr ?? null
const common = (values, read) => values.every(value=>canonicalJson(read(value))===canonicalJson(read(values[0]))) ? read(values[0]) : null
const membership = pr => ({repository:pr.repository,number:pr.number,state:pr.state,draft:pr.draft,mergedAt:pr.mergedAt})
function ambiguousPr(record, sources) {
  const revisions=record.selection.candidates.map(candidate=>record.sourceRevisions.find(row=>row.revision===candidate.revision))
  const candidates=revisions.map(revision=>boundCandidate(record,revision,sources))
  if (!candidates.length || candidates.some(candidate=>!candidate) || !common(candidates,membership)) return null
  // Agreement establishes only population membership, never an answer or fact winner.
  return {...common(candidates,membership),facts:common(candidates,pr=>pr.facts),
    observedAt:common(candidates,pr=>pr.observedAt),suggested:common(candidates,pr=>pr.suggested),
    confirmationHistory:common(candidates,pr=>pr.confirmationHistory) ?? [],
    suggestionHistory:common(candidates,pr=>pr.suggestionHistory) ?? [],
    confirmation:{state:'ambiguous',answer:null,revision:null,recordedAt:null,gap:record.selection.reason},
    candidates:candidates.map((pr,index)=>({pr,source:record.selection.candidates[index]}))}
}
function readerScope(source) {
  const acquisition=source.envelope.prEvidence.acquisition
  return {...acquisition,sourceReader:{...acquisition?.sourceReader,approvedReviewer:null}}
}
function withHistories(record, sources, selected) {
  if (!selected) return null
  const base=record.sourceRevisions.find(row=>row.revision===record.selection.currentRevision) ??
    record.sourceRevisions.find(row=>row.revision===record.selection.candidates[0]?.revision)
  const context=boundContext(record,base,sources)
  if (!context) return selected
  const pool=record.sourceRevisions.map(row=>boundContext(record,row,sources)).filter(Boolean)
    .filter(candidate=>canonicalJson(readerScope(candidate.source))===canonicalJson(readerScope(context.source)))
    .filter(candidate=>record.selection.state==='ambiguous' ? record.selection.candidates.some(row=>row.revision===candidate.revision.revision) :
      candidate.revision.item.observedAt===base.item.observedAt && prMeaning(candidate.revision.item,false)===prMeaning(base.item,false))
  const families=['suggestion','confirmation'].map(family=>[family,selectHistory(pool.map(({pr,source,revision})=>({
    history:pr[`${family}History`],sourceId:source.id,sourcePath:source.path,sourceSha256:source.sha256,revision:revision.revision})))])
  return {...selected,...Object.fromEntries(families.map(([family,value])=>[`${family}History`,value.history])),
    historySelection:Object.fromEntries(families.map(([family,value])=>[family,value.selection]))}
}
export function qualifiedPr(record, sources) {
  record=trustedPrRecord(record,sources)
  const revision=record.sourceRevisions.find(row=>row.revision===record.selection.currentRevision)
  const selected=withHistories(record,sources,record.selection.state==='ambiguous' ? ambiguousPr(record,sources) : boundCandidate(record,revision,sources))
  const currentSource=sources.find(source=>source.id===record.prRead?.sourceId && trustedPrSource(source,record.prRead))?.envelope?.prEvidence
  const latest=currentSource && projectPrEvidence(currentSource).items.find(item=>item.id===record.id)?.pr
  const status=currentSource?.entries.find(entry=>entry.number===selected?.number)
  const currentConfirmation=latest ? {...latest.confirmation,...(status?.confirmation.readGap ? {readGap:status.confirmation.readGap} : {})} : null
  const {readGap,...confirmation}=selected?.confirmation ?? {}
  const availability=unansweredAvailability(selected) && unansweredAvailability(latest) ?
    {state:latest.confirmation.state,gap:latest.confirmation.gap} : {}
  return {...record,pr:selected ? {...selected,
    confirmation:{...confirmation,...availability,...(currentConfirmation?.readGap ? {readGap:currentConfirmation.readGap} : {})},
    currentRead:currentConfirmation ? {confirmation:currentConfirmation} : null,
    readState:status?.readState ?? (record.prRead ? 'unavailable' : null),
    lastGoodObservedAt:status?.lastGoodObservedAt ?? null,lastRead:record.prRead} : null,bound:Boolean(selected)}
}

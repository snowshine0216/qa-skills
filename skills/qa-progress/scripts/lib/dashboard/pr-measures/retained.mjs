import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { projectPrEvidence } from './normalize.mjs'
import { selectHistory } from './history.mjs'
import { unansweredAvailability, prMeaning } from '../records/pr-selection.mjs'
import { confirmationAuthority } from './authority.mjs'
import { trustedPrSource, trustedPrRecord, currentPrPolicy, boundPrContext } from './provenance.mjs'
import { prReadStatus } from '../records/pr-read-status.mjs'
function boundContext(record, revision, sources) {
  return boundPrContext(record.id, revision, sources, record.prRead)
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
function sharedPrefix(left, right) {
  const mismatch = left.findIndex((entry, index) => canonicalJson(entry) !== canonicalJson(right[index]))
  return left.slice(0, mismatch < 0 ? left.length : mismatch)
}
function scopedHistory(pool, family) {
  const candidates = pool.map(({ pr, source, revision }) => ({ history: pr[`${family}History`],
    sourceId: source.id, sourcePath: source.path, sourceSha256: source.sha256, revision: revision.revision }))
  const scopes = [...new Set(pool.map(context => context.scope))]
  if (scopes.length === 1) return selectHistory(candidates)
  const branches = scopes.map(scope => selectHistory(candidates.filter((candidate, index) => pool[index].scope === scope)))
  const history = branches.map(branch => branch.history).reduce(sharedPrefix)
  const complete = branches.every(branch => branch.selection.state === 'complete' && canonicalJson(branch.history) === canonicalJson(history))
  return { history, selection: { state: complete ? 'complete' : 'ambiguous', candidates,
    sources: complete ? candidates.filter(candidate => canonicalJson(candidate.history) === canonicalJson(history))
      .map(({ history, ...source }) => source) : [] } }
}
function withHistories(record, sources, selected) {
  if (!selected) return null
  const base=record.sourceRevisions.find(row=>row.revision===record.selection.currentRevision) ??
    record.sourceRevisions.find(row=>row.revision===record.selection.candidates[0]?.revision)
  if (!base) return selected
  const pool=record.sourceRevisions.map(row=>boundContext(record,row,sources)).filter(Boolean)
    .filter(candidate=>record.selection.state==='ambiguous' ? record.selection.candidates.some(row=>row.revision===candidate.revision.revision) :
      candidate.revision.item.observedAt===base.item.observedAt && prMeaning(candidate.revision.item,false)===prMeaning(base.item,false))
  const families=['suggestion','confirmation'].map(family=>[family,scopedHistory(pool, family)])
  return {...selected,...Object.fromEntries(families.map(([family,value])=>[`${family}History`,value.history])),
    historySelection:Object.fromEntries(families.map(([family,value])=>[family,value.selection]))}
}
function policyConfirmation(selected, policy) {
  const confirmation = selected?.confirmation
  if (!policy || !confirmation?.answer || !['confirmed', 'stale', 'unavailable'].includes(confirmation.state)) return confirmation
  // Re-evaluate only the already selected answer; never search its history for a match.
  return confirmationAuthority({ ...selected, confirmationHistory: [{ snapshot: confirmation.answer,
    revisionId: confirmation.revision, recordedAt: confirmation.recordedAt }] }, policy.captured.descriptor)
}
function lastActualRead(record, sources, context) {
  if (!context) return null
  const readings = (record.prRead?.policyCandidates ?? []).flatMap(run => {
    const source = sources.find(source => source.id === run.receipt?.source?.id &&
      trustedPrSource(source, { provenance: [run] }) && canonicalJson(readerScope(source)) === canonicalJson(readerScope(context.source)))
    const entry = source?.envelope.prEvidence.entries.find(entry => entry.number === context.pr.number)
    return entry ? [{ generation: run.generation, source, entry }] : []
  })
  return readings.reduce((latest, read) => !latest || read.generation > latest.generation ? read : latest, null)
}
function readContext(record, sources, revision) {
  if (revision) return boundContext(record, revision, sources)
  if (record.selection.state !== 'ambiguous') return null
  const contexts = record.selection.candidates.map(candidate => boundContext(record,
    record.sourceRevisions.find(row => row.revision === candidate.revision), sources))
  if (!contexts.length || contexts.some(context => !context)) return null
  // A shared read scope does not resolve the competing substantive revisions.
  return common(contexts, context => readerScope(context.source)) ? contexts[0] : null
}
function currentRead(record, sources, revision) {
  const context = readContext(record, sources, revision)
  const policy = context && currentPrPolicy(context.source, record.prRead, sources)
  const read = lastActualRead(record, sources, context)
  const latest = read && projectPrEvidence(read.source.envelope.prEvidence).items.find(item => item.id === record.id)?.pr
  return { policy, latest, status: read?.entry }
}
function qualifiedConfirmation(selected, latest, status, policy) {
  const { readGap, ...confirmation } = policyConfirmation(selected, policy) ?? {}
  const availability = unansweredAvailability(selected) && unansweredAvailability(latest) ?
    { state: latest.confirmation.state, gap: latest.confirmation.gap } : {}
  const gap = status ? status.confirmation.readGap : readGap
  return { ...confirmation, ...availability, ...(gap ? { readGap: gap } : {}) }
}
export function qualifiedPr(record, sources) {
  record = trustedPrRecord(record, sources)
  const revision = record.sourceRevisions.find(row => row.revision === record.selection.currentRevision)
  const selected = withHistories(record, sources, record.selection.state === 'ambiguous' ? ambiguousPr(record, sources) : boundCandidate(record, revision, sources))
  const { policy, latest, status } = currentRead(record, sources, revision)
  const confirmation = qualifiedConfirmation(selected, latest, status, policy)
  const currentConfirmation = latest ? { ...latest.confirmation, ...(status?.confirmation.readGap ? { readGap: status.confirmation.readGap } : {}) } : confirmation
  return { ...record, pr: selected ? { ...selected, confirmation,
    currentRead: policy || latest ? { confirmation: currentConfirmation } : null,
    readState: status?.readState ?? (record.prRead ? 'unavailable' : null),
    lastGoodObservedAt: status?.lastGoodObservedAt ?? null, lastRead: prReadStatus(record.prRead) } : null, bound: Boolean(selected) }
}

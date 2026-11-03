import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { authoritativeInstant } from '../calendar/proof-time.mjs'
import { candidateId } from './native.mjs'
import { candidateValue } from './value.mjs'

const same = (a, b) => canonicalJson(a) === canonicalJson(b)
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const nativeRoot = source => source.path.replace(/capture\.json$/, 'native/')
function boundInput(source, path, sha256) {
  const root = nativeRoot(source), relative = path?.startsWith(root) ? path.slice(root.length) : null
  return hash(sha256) && relative != null && source.envelope.inputs?.some(input => input.path === path && input.sha256 === sha256) &&
    source.envelope.featureEvidence.inventory?.some(input => input.kind === 'file' && input.path === relative && input.sha256 === sha256)
}
function trustedRevision(record, revision, sources) {
  const item = revision.item, row = item?.candidate
  const source = sources.find(source => source.id === revision.sourceId && source.path === revision.sourcePath && source.sha256 === revision.sourceSha256)
  const native = source?.envelope?.featureEvidence
  if (!row || !native || typeof row.run !== 'string' || typeof row.namespace !== 'string' || typeof row.id !== 'string' ||
    source.envelope.id !== source.id || source.envelope.path !== source.path || source.envelope.sha256 !== source.sha256 || !hash(source.sha256) || source.envelope.type !== 'feature-execution-capture' ||
    native.schema !== 'qa-progress-feature-capture/v1' || native.sourceId !== source.id || native.namespace !== row.namespace ||
    !native.recordIds?.includes(record.id) || item.kind !== 'feature-candidate' || item.stream !== 'feature-testing' ||
    item.id !== record.id || candidateId(row.namespace, row.run, row.id) !== record.id || row.code || row.lineage?.code) return false
  const origin = row.lineage?.originalCandidate ?? { run: row.run, id: row.id }
  if (!row.proven || authoritativeInstant(row.firstRecordedAt) == null || item.eventTime !== row.firstRecordedAt ||
    row.proof?.format !== 'qa-candidates/v1' || row.proof.run !== origin.run || row.proof.id !== origin.id ||
    row.proof.finding !== row.finding || row.proof.firstRecordedAt !== row.firstRecordedAt ||
    authoritativeInstant(item.observedAt) == null || item.observedAt !== native.observedAt) return false
  const target = /\]\((findings\/issues\/I-\d+\.md)\)/.exec(row.finding)?.[1]
  const [feature, run] = row.run.split('/')
  const report = `${nativeRoot(source)}${feature}/runs/${run}/test-results.md`
  if (!target || item.sourceRef !== report || row.findingSource !== report.replace(/test-results\.md$/, target) ||
    !boundInput(source, report, row.sourceHash) || !boundInput(source, row.findingSource, row.findingHash)) return false
  return Array.isArray(row.lineage?.validationEvidence) && row.lineage.validationEvidence.every(input => boundInput(source, input.path, input.sha256))
}
function invariant(row, source) {
  const { value, sourceHash, findingSource, lineage, ...common } = row
  return { ...common, findingSource: findingSource.slice(nativeRoot(source).length),
    lineage: { ...lineage, validationEvidence: lineage.validationEvidence.map(input =>
      ({ ...input, path: input.path.slice(nativeRoot(source).length) })).sort((a, b) => a.path.localeCompare(b.path)) } }
}
function activeCorrection(record) {
  const latest = record.history?.at(-1)
  if (latest?.action !== 'correct' || !same(latest.value, record.effectiveValue)) return false
  try { return same(candidateValue(latest.value), latest.value) } catch { return false }
}
// This candidate-only escape never resolves the shared raw source selector.
export function retainedCorrectedCandidate(record, sources) {
  const retained = record.sourceRevisions ?? [], competing = record.selection?.candidates ?? []
  if (record.selection?.state !== 'ambiguous' || !activeCorrection(record) || !competing.length || !retained.length) return null
  if (!retained.every(revision => trustedRevision(record, revision, sources))) return null
  const selected = competing.map(candidate => retained.find(revision => revision.revision === candidate.revision &&
    revision.sourceId === candidate.sourceId && revision.sourcePath === candidate.sourcePath && revision.sourceSha256 === candidate.sourceSha256))
  if (selected.some(revision => !revision)) return null
  const latest = Math.max(...retained.map(revision => authoritativeInstant(revision.item.observedAt)))
  if (selected.some(revision => authoritativeInstant(revision.item.observedAt) !== latest)) return null
  const associations = retained.map(revision => invariant(revision.item.candidate, sources.find(source => source.id === revision.sourceId)))
  if (!associations.every(row => same(row, associations[0])) ||
    !retained.some(revision => same(revision.item.candidate.value, record.conflict?.baselineRawValue))) return null
  const { findingSource, ...cohort } = associations[0]
  return { ...cohort, value: record.effectiveValue, sourceHash: null, findingSource: null,
    rawSelection: record.selection, qualification: 'CANDIDATE_OBSERVATION_AMBIGUOUS',
    sourceReferences: retained.map(revision => ({ sourceId: revision.sourceId, sourcePath: revision.sourcePath,
      sourceSha256: revision.sourceSha256, report: revision.item.sourceRef, reportHash: revision.item.candidate.sourceHash,
      finding: revision.item.candidate.findingSource, findingHash: revision.item.candidate.findingHash,
      rawValue: revision.item.candidate.value, observedAt: revision.item.observedAt })) }
}

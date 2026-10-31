import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { digest, sourceKey } from '../sync/contract.mjs'
import { selectRetainedSource } from '../record-selection.mjs'
import { projectPrEvidence } from './normalize.mjs'
import { PR_CAPABILITY_ID } from './capability.mjs'
const equal = (left, right) => canonicalJson(left) === canonicalJson(right)
function capturedCapability(captured) {
  const descriptor = captured?.descriptor
  return captured?.sourceKey === sourceKey(PR_CAPABILITY_ID) && captured.adapter === 'github-automation-prs/v1' &&
    descriptor?.id === PR_CAPABILITY_ID && descriptor.type === 'github-pr-capability' &&
    descriptor.contract === 'github-automation-prs/v1' && /^[a-f0-9]{64}$/.test(captured.fingerprint) &&
    digest(descriptor) === captured.fingerprint
}
function acquiredRun(run) {
  if (!['succeeded', 'partial'].includes(run?.state) || !capturedCapability(run.captured)) return false
  const output = run.receipt?.source
  return typeof output?.sha256 === 'string' && /^[a-f0-9]{64}$/.test(output.sha256) &&
    output.id === `github-pr:${output.sha256}` && typeof output.path === 'string' &&
    equal(run.receipt.actualScope, run.captured.descriptor)
}
function boundRun(source, run) {
  if (!acquiredRun(run)) return false
  const output = run.receipt?.source, envelope = source.envelope
  return output?.id === source.id && output.path === source.path && output.sha256 === source.sha256 &&
    envelope?.id === source.id && envelope.path === source.path && envelope.sha256 === source.sha256 &&
    envelope.type === 'github-pr-evidence' && source.id === `github-pr:${source.sha256}` &&
    digest(envelope.prEvidence) === source.sha256 &&
    equal(run.receipt.actualScope, run.captured.descriptor) &&
    equal(envelope.prEvidence.acquisition, run.captured.descriptor)
}
export function trustedPrSource(source, read) {
  try { return (read?.provenance ?? []).some(run => boundRun(source, run)) }
  catch { return false }
}
function acquiredPrRevisions(revisions, read) {
  // Keep damaged participating acquisitions for downstream exact binding checks.
  return revisions.filter(revision => (read?.provenance ?? []).some(run => {
    try { return acquiredRun(run) && run.receipt.source.id === revision.sourceId } catch { return false }
  }))
}
export function acquiredPrSelection(recordId, sourceRows, sources, read) {
  const domain = sources.some(source => {
    try { return trustedPrSource(source, read) &&
      projectPrEvidence(source.envelope.prEvidence).items.some(item => item.id === recordId) }
    catch { return false }
  })
  if (!domain) return null
  const revisions = acquiredPrRevisions(sourceRows.map(row => ({ sourceId: row.source_id, row })), read)
  return revisions.length ? selectRetainedSource(revisions.map(revision => revision.row)) : null
}
export function trustedPrRecord(record, sources) {
  const revisions = acquiredPrRevisions(record.sourceRevisions, record.prRead)
  if (revisions.length === record.sourceRevisions.length) return record
  if (!revisions.length) return { ...record, selection: { state:'unavailable', currentRevision:null, candidates:[] }, evidence:null }
  const selection = selectRetainedSource(revisions.map(revision => ({ source_revision:revision.revision,
    source_id:revision.sourceId, source_path:revision.sourcePath, source_sha256:revision.sourceSha256,
    item_json:canonicalJson(revision.item) })))
  return { ...record, selection, evidence:selection.evidence, eventTime:selection.eventTime, observedAt:selection.observedAt }
}

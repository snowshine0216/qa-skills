import { createHash } from 'node:crypto'

const REVIEW_PHASES = new Set(['phase5a', 'phase5b'])
const OWNER_SUFFIXES = new Set(['reviewer', 'refactor'])

function stableFindingId(phaseId, label, failure) {
  const digest = createHash('sha256')
    .update(`${phaseId}\n${label}\n${failure}`)
    .digest('hex')
    .slice(0, 12)
  return `rvw_${digest}`
}

function inferredOwner(phaseId, label) {
  const text = String(label || '').toLowerCase()
  if (/foundation drift|operator-owned/.test(text)) return 'operator'
  if (/executable|coverage preservation|journey synthesis|internal state|draft usage|fixture|audit sidecar|standard checklist|foundational coverage|required analog|risk traceability/.test(text)) {
    return `${phaseId}-refactor`
  }
  return `${phaseId}-reviewer`
}

function normalizeOwner(phaseId, owner, label) {
  if (owner === 'operator') return owner
  const [ownerPhase, suffix] = String(owner || '').split('-')
  if (ownerPhase === phaseId && OWNER_SUFFIXES.has(suffix)) return owner
  return inferredOwner(phaseId, label)
}

function toFindings(phaseId, failedChecks) {
  return failedChecks.flatMap((check) => {
    const owner = normalizeOwner(phaseId, check.owner, check.label)
    return (check.result?.failures || []).map((failure) => ({
      id: stableFindingId(phaseId, check.label, failure),
      phase: phaseId,
      owner,
      label: String(check.label || ''),
      failure: String(failure || ''),
      status: 'open',
      required_resolution: owner === 'operator' ? 'operator decision or source correction' : 'resolve in owning phase',
    }))
  })
}

export function decideReviewFailureOwnership(phaseId, failedChecks = []) {
  const phase = String(phaseId || '').toLowerCase()
  if (!REVIEW_PHASES.has(phase)) return { action: 'standard_retry', findings: [] }
  const findings = toFindings(phase, failedChecks)
  if (findings.some((finding) => finding.owner === 'operator')) {
    return { action: 'operator_halt', findings }
  }
  if (findings.some((finding) => finding.owner === `${phase}-reviewer`)) {
    return { action: 'next_reviewer_round', findings }
  }
  return { action: 'refactor_repair', findings }
}

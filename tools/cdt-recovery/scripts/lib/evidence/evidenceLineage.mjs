import { lineageShapeIssues, validateDeltaChain } from './lineageChain.mjs'

const list = value => Array.isArray(value) ? value : []
const issue = (code, evidenceId, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: evidenceId ?? 'evidence-lineage', expected, actual,
})

function unexplainedCurrentManifestIssues(input, active) {
  const current = new Map(list(input.currentManifests).map(row => [row?.evidenceId, row]))
  return [...active.keys()].flatMap(id => (
    active.get(id)?.digest !== current.get(id)?.digest
      ? [issue('UNEXPLAINED_CURRENT_MANIFEST', id, active.get(id)?.digest, current.get(id)?.digest)]
      : []
  ))
}

function effectiveEvidenceFrom({ input, active, selected }) {
  const knownIds = [...active.keys()].sort()
  const finalDelta = list(input.deltas).at(-1)
  const latest = new Map([
    ...list(finalDelta?.reused).map(row => [row.evidenceId, { ...row, provenance: 'reused' }]),
    ...list(finalDelta?.reruns).map(row => [row.evidenceId, { ...row, acceptanceRefs: list(row.acceptanceRefs), provenance: 'rerun' }]),
  ])
  return knownIds.map(evidenceId => ({
    evidenceId,
    manifest: active.get(evidenceId),
    manifestDigest: active.get(evidenceId)?.digest,
    receipt: latest.get(evidenceId)?.receipt ?? selected.get(evidenceId)?.receipt,
    acceptanceRefs: latest.get(evidenceId)?.acceptanceRefs ?? selected.get(evidenceId)?.acceptanceRefs ?? [],
    provenance: latest.get(evidenceId)?.provenance ?? 'baseline',
  }))
}

export const validateEvidenceLineage = (input) => {
  const chain = validateDeltaChain(input)
  const issues = [
    ...lineageShapeIssues(input),
    ...chain.issues,
    ...unexplainedCurrentManifestIssues(input, chain.active),
  ]
  return {
    valid: issues.length === 0,
    effectiveEvidence: effectiveEvidenceFrom({ input, active: chain.active, selected: chain.selected }),
    affectedIds: chain.affectedIds,
    issues,
  }
}

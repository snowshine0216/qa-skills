import { canonicalValueDigest } from '../contract/dispatch.mjs'

const text = value => typeof value === 'string' && value.trim().length > 0
const list = value => Array.isArray(value) ? value : []
const sameSet = (left, right) => left.length === right.length
  && [...left].sort().every((value, index) => value === [...right].sort()[index])
const issue = (code, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: 'closure-evidence', expected, actual,
})

export const mandatoryEvidenceIds = stage => [
  ...list(stage?.automated).map(row => row?.id),
  ...list(stage?.visual).map(row => row?.id),
]

const indexedRows = (rows, expectedIds) => expectedIds.map(id =>
  list(rows).find(row => row?.evidenceId === id) ?? null)

const v2Evidence = (stage, identities, lineage) => {
  const expectedIds = mandatoryEvidenceIds(stage)
  const rows = list(lineage?.effectiveEvidence)
  const actualIds = rows.map(row => row?.evidenceId)
  const valid = lineage?.schema === 'cdt-evidence-lineage-result/v2' && lineage.valid === true
    && lineage.issues?.length === 0 && expectedIds.every(text) && actualIds.every(text)
    && new Set(actualIds).size === actualIds.length && sameSet(actualIds, expectedIds)
  const issues = valid ? [] : [issue('INVALID_EVIDENCE_LINEAGE', expectedIds, {
    schema: lineage?.schema, valid: lineage?.valid, evidenceIds: actualIds, issues: lineage?.issues,
  })]
  const packet = { schema: 'cdt-closure-evidence/v2', stageId: String(stage?.id ?? ''),
    evidenceIds: expectedIds, executionPacketDigest: identities?.dispatchPacketDigest ?? null,
    effectiveEvidence: indexedRows(rows, expectedIds) }
  return { valid, digest: canonicalValueDigest(packet), packet, issues }
}

const identityPacket = (receipts, identities) => ({
  dispatchPacketDigest: identities?.dispatchPacketDigest ?? null,
  candidateCommit: identities?.candidateCommit ?? receipts?.candidateCommit ?? null,
  candidateTreeDigest: identities?.candidateTreeDigest ?? receipts?.candidateTreeDigest ?? null,
  codeDigest: identities?.codeDigest ?? receipts?.bindings?.codeDigest ?? null,
  sourceDigest: identities?.sourceDigest ?? receipts?.bindings?.sourceDigest ?? null,
  sourceBundleDigests: identities?.sourceBundleDigests ?? receipts?.sourceBundleDigests ?? [],
  referenceDigest: identities?.referenceDigest ?? receipts?.bindings?.referenceDigest ?? null,
  baselineInventoryDigest: identities?.baselineInventoryDigest ?? null,
  currentInventoryDigest: identities?.currentInventoryDigest ?? null,
  ownershipDigest: identities?.ownershipDigest ?? null,
})

export const createClosureEvidenceDigest = ({ stage, receipts, identities, lineage }) => {
  if (lineage !== undefined) return v2Evidence(stage, identities, lineage)
  const expectedIds = mandatoryEvidenceIds(stage)
  const actualIds = [
    ...list(receipts?.testRuns).map(row => row?.evidenceId),
    ...list(receipts?.visualArtifacts).map(row => row?.evidenceId),
  ]
  const valid = expectedIds.every(text) && new Set(expectedIds).size === expectedIds.length
    && actualIds.every(text) && new Set(actualIds).size === actualIds.length
    && sameSet(actualIds, expectedIds)
  const issues = valid ? [] : [issue('CLOSURE_EVIDENCE_ID_MISMATCH', expectedIds, actualIds)]
  const packet = {
    schema: 'cdt-closure-evidence/v1', stageId: String(stage?.id ?? ''), evidenceIds: expectedIds,
    automatedReports: indexedRows(receipts?.testRuns, list(stage?.automated).map(row => row?.id)),
    visualArtifacts: indexedRows(receipts?.visualArtifacts, list(stage?.visual).map(row => row?.id)),
    identities: identityPacket(receipts, identities),
  }
  return { valid, digest: canonicalValueDigest(packet), packet, issues }
}

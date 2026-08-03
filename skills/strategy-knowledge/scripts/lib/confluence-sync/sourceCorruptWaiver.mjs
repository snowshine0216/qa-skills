const DIGEST = /^[a-f0-9]{64}$/

export function approveSourceCorruptWaiver({ artifactId, sourceSha256, approvedBy, reason }) {
  if (!artifactId || !DIGEST.test(sourceSha256 ?? '') || !approvedBy?.trim() || !reason?.trim()) {
    throw new Error('approved waiver requires artifact, source SHA-256, approver, and reason')
  }
  return {
    schema_version: 1,
    artifact_id: artifactId,
    source_sha256: sourceSha256,
    approved_by: approvedBy.trim(),
    reason: reason.trim(),
    status: 'approved',
  }
}

export const resolveSourceCorruptWaiver = (waiver, source) => Boolean(
  waiver?.status === 'approved'
  && waiver.artifact_id === source.artifactId
  && waiver.source_sha256 === source.sourceSha256
)

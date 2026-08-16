const SHA = /^[0-9a-f]{64}$/
const failure = message => { throw new Error(`OPERATOR_DECISION: ${message}`) }
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const freeze = value => Object.freeze(structuredClone(value))
const iso = value => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export const createOperatorDecisionReader = ({ fs, hashBytes, validateOperatorDecisionReceipt }) => {
  if (!fs || typeof fs.readFile !== 'function' || typeof fs.realpath !== 'function' || typeof hashBytes !== 'function' || typeof validateOperatorDecisionReceipt !== 'function') failure('receipt reader, canonical path, hash, and receipt validator are required')
  const readResumeAuthorization = async ({ identity, qpoRunId, haltedEventId, receiptPath }) => {
    if (!receiptPath || !qpoRunId || !haltedEventId || !receiptPath.startsWith(`${qpoRunId}/`) || !receiptPath.endsWith(`/operator-decisions/${haltedEventId}.json`)) failure('canonical receipt path, run, and halted event are required')
    const canonicalReceipt = await fs.realpath(receiptPath)
    if (canonicalReceipt !== receiptPath) failure('operator receipt path alias is forbidden')
    const bytes = await fs.readFile(canonicalReceipt)
    const receipt = JSON.parse(Buffer.from(bytes).toString('utf8'))
    const checked = await validateOperatorDecisionReceipt(receipt, { identity, qpoRunId, haltedEventId, receiptPath, bytes })
    const artifact = receipt?.decision_artifact ?? receipt?.artifact
    const canonicalArtifact = artifact?.path ? await fs.realpath(artifact.path) : null
    if (canonicalArtifact !== artifact?.path) failure('operator decision artifact path alias is forbidden')
    const artifactBytes = canonicalArtifact ? await fs.readFile(canonicalArtifact) : null
    const artifactDigest = artifactBytes ? hashBytes(artifactBytes) : null
    const receiptDigest = hashBytes(bytes)
    const valid = receipt?.schema_version === 1 && receipt?.issuer === 'plan-quality-parent-operator-boundary' && receipt?.status === 'authorized'
      && same(receipt.identity, identity) && receipt.qpo_run_id === qpoRunId && receipt.halted_event_id === haltedEventId
      && receipt.no_replace === true && SHA.test(receiptDigest) && canonicalArtifact?.startsWith(`${qpoRunId}/`) && artifact?.digest === artifactDigest && receipt?.operator_id && receipt?.authority_source && iso(receipt?.decided_at) && checked?.ok === true
    if (!valid) failure('operator decision artifact drift or invalid authorization receipt')
    return freeze({ identity, qpo_run_id: qpoRunId, halted_event_id: haltedEventId, receipt_path: receiptPath, receipt_digest: receiptDigest, artifact: { path: artifact.path, digest: artifactDigest }, receipt: freeze(receipt) })
  }
  return Object.freeze({ readResumeAuthorization })
}

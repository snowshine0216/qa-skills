import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { canonicalValueDigest, dispatchPacketIssues, packetCore } from '../contract/dispatch.mjs'
import { verifyReference } from '../contract/reference.mjs'

const HASH = /^[a-f0-9]{64}$/
const fields = ['stageId', 'milestone', 'planDigestSet', 'referenceDigest', 'allowedChanges',
  'baselineInventoryDigest', 'currentInventoryDigest', 'ownershipDigest', 'personalInstallationDigest',
  'reviewedDispositions', 'modelPolicy', 'topology', 'metadataOnlyChanges']
const consumerFields = ['workstreamId', 'contractRevision', 'branch', 'integration', 'rootSessionId', 'sessionIdentityAssurance',
  'freshSessionUserRef', 'sessionObservabilityLimit', 'handoffPath', 'transitionReceiptPath', 'personalRepository', 'requirementIds', 'ownedChanges',
  'automated', 'visual', 'approvedPlan', 'reference', 'model', 'modelStatus', 'bounded', 'nextStageAllowed', 'predecessor',
  'workItemIds', 'workItems', 'redTests', 'greenChanges', 'requiredEvidence', 'rollbacks', 'dependencies', 'ownedPaths',
  'protectedForeignPaths', 'nonGoals', 'implementationPlan', 'implementationPlanSha256', 'readinessResult', 'planReviews',
  'planApproval', 'contractSha256', 'closureGateHook', 'evidenceLineage', 'metadataOnlyChanges']
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const safePath = value => typeof value === 'string' && value.length > 0
  && !posix.isAbsolute(value) && !value.includes('\\')
  && !value.split('/').includes('..') && posix.normalize(value) === value
const issue = (code, expected, actual, evidenceId = 'dispatch-packet') => ({
  code, requirementId: 'R15', evidenceId, expected, actual,
})
const stable = value => Array.isArray(value) ? value.map(stable) : isObject(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value

export const canonicalPacketDigest = packetBytes => {
  try {
    const packet = JSON.parse(Buffer.from(packetBytes).toString('utf8'))
    if (!isObject(packet)) throw new TypeError('packet must be an object')
    return { valid: true, digest: canonicalValueDigest(packetCore(packet)), packet, issues: [] }
  } catch (error) {
    return { valid: false, digest: null, packet: null, issues: [issue('INVALID_PACKET_BYTES', 'JSON object bytes', error?.message ?? String(error))] }
  }
}

const readBytes = (reader, path) => {
  try { return reader(path) } catch { return null }
}
const projection = value => Object.fromEntries(fields.map(field => [field, value?.[field]]))
const expectedProjection = value => Object.fromEntries([...fields, ...consumerFields].map(field => [field, value?.[field]]))

export const validatePacketArtifact = ({ receipt, expected, readArtifact }) => {
  const artifact = receipt?.packetArtifact
  if (!isObject(artifact) || !safePath(artifact.path) || !HASH.test(artifact.sha256 ?? '')) {
    const code = isObject(artifact) && !safePath(artifact.path) ? 'UNSAFE_ARTIFACT_PATH' : 'INVALID_PACKET_ARTIFACT'
    return { valid: false, packetDigest: null, packet: null, issues: [issue(code, 'safe path plus SHA-256', artifact)] }
  }
  const bytes = readBytes(readArtifact, artifact.path)
  if (bytes === null || bytes === undefined) return { valid: false, packetDigest: null, packet: null, issues: [issue('ARTIFACT_BYTES_MISSING', artifact.path, null)] }
  const rawDigest = digest(bytes)
  if (rawDigest !== artifact.sha256) return { valid: false, packetDigest: null, packet: null, issues: [issue('ARTIFACT_DIGEST_MISMATCH', artifact.sha256, rawDigest)] }
  const canonical = canonicalPacketDigest(bytes)
  if (!canonical.valid) return canonical
  const closureValid = ['baselineInventoryDigest', 'currentInventoryDigest', 'ownershipDigest']
    .every(field => HASH.test(expected?.[field] ?? ''))
    && (expected?.personalInstallationDigest === undefined || HASH.test(expected.personalInstallationDigest))
    && Array.isArray(expected?.reviewedDispositions)
  const bindingValid = closureValid && canonical.packet.schema === 'cdt-stage-dispatch/v1'
    && same(expectedProjection(canonical.packet), expectedProjection(expected))
    && same(projection(receipt), projection(expected))
  const packetIssues = dispatchPacketIssues(canonical.packet)
  const issues = [
    ...(receipt.packetDigest === canonical.digest ? [] : [issue('PACKET_DIGEST_MISMATCH', canonical.digest, receipt.packetDigest)]),
    ...(bindingValid ? [] : [issue('PACKET_BINDING_MISMATCH', projection(expected), { packet: projection(canonical.packet), receipt: projection(receipt) })]),
    ...packetIssues,
  ]
  return { valid: issues.length === 0, packetDigest: canonical.digest, packet: canonical.packet, issues }
}

export const verifyRepositoryBindings = ({
  contract, stage, readRepositoryBytes, referenceValidator = verifyReference,
}) => {
  const rows = Array.isArray(contract?.approvedPlan?.digestSet) ? contract.approvedPlan.digestSet : []
  const planIssues = rows.flatMap(row => {
    if (!safePath(row?.path)) return [issue('UNSAFE_REPOSITORY_PATH', 'safe approved-plan path', row?.path)]
    const bytes = readBytes(readRepositoryBytes, row.path)
    const actual = bytes === null || bytes === undefined ? null : digest(bytes)
    return actual === row.sha256 ? [] : [issue('PLAN_DIGEST_MISMATCH', row.sha256, actual, row.path)]
  })
  const manifestPath = contract?.reference?.manifestPath
  const manifestBytes = safePath(manifestPath) ? readBytes(readRepositoryBytes, manifestPath) : null
  const actualReference = manifestBytes === null || manifestBytes === undefined ? null : digest(manifestBytes)
  let referenceResult = { valid: false, issues: [issue('REFERENCE_BYTES_MISSING', manifestPath, null)] }
  if (actualReference === contract?.reference?.sha256) {
    try {
      referenceResult = referenceValidator({ manifest: JSON.parse(Buffer.from(manifestBytes).toString('utf8')), readBytes: readRepositoryBytes })
    } catch (error) {
      referenceResult = { valid: false, issues: [issue('INVALID_REFERENCE_BYTES', 'valid manifest JSON', error?.message ?? String(error))] }
    }
  } else referenceResult = { valid: false, issues: [issue('REFERENCE_DIGEST_MISMATCH', contract?.reference?.sha256, actualReference)] }
  const issues = [...planIssues, ...(referenceResult.issues ?? [])]
  const binding = {
    stageId: String(stage?.id), milestone: stage?.milestone,
    planDigestSet: rows.map(row => ({ ...row })), referenceDigest: actualReference,
  }
  return { valid: issues.length === 0, binding, issues }
}

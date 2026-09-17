const issue = (code, expected, actual) => ({ code, requirementId: null, evidenceId: null, expected, actual })
const safePath = value => typeof value === 'string' && value.length > 0 && !posix.isAbsolute(value) && !value.includes('\\') && !value.split('/').includes('..') && posix.normalize(value) === value
const safeArtifact = value => value && safePath(value.path) && /^[a-f0-9]{64}$/.test(value.sha256 ?? '')
const artifactRows = lineage => [lineage?.baseline?.artifact, lineage?.baseline?.inventoryArtifact,
  ...(Array.isArray(lineage?.inventoryArtifacts) ? lineage.inventoryArtifacts : []),
  ...(lineage?.baseline?.acceptanceRefs ?? []),
  ...(lineage?.baseline?.evidence ?? []).flatMap(row => [row?.receipt, ...(row?.acceptanceRefs ?? [])]),
  ...(lineage?.deltas ?? []).flatMap(delta => [delta?.from?.inventoryArtifact, delta?.to?.inventoryArtifact, delta?.reviewer?.report,
    ...(delta?.reruns ?? []).flatMap(row => [row?.receipt, ...(row?.acceptanceRefs ?? [])]),
    ...(delta?.reused ?? []).flatMap(row => [row?.receipt, ...(row?.acceptanceRefs ?? [])])])]
  .filter(Boolean)
export const readLineageArtifacts = (lineage, readArtifact) => {
  const artifacts = new Map(); const byPath = new Map(); const issues = []
  const load = artifact => {
    if (!safeArtifact(artifact)) { issues.push(issue('INVALID_LINEAGE_ARTIFACT', 'safe path plus SHA-256', artifact)); return }
    if (byPath.has(artifact.path)) return
    try {
      const bytes = readArtifact(artifact.path); const actual = createHash('sha256').update(bytes).digest('hex')
      if (actual !== artifact.sha256) { issues.push(issue('LINEAGE_ARTIFACT_DIGEST_MISMATCH', artifact.sha256, actual)); return }
      artifacts.set(artifact.sha256, bytes); byPath.set(artifact.path, bytes)
    } catch (error) {
      issues.push(issue('LINEAGE_ARTIFACT_BYTES_MISSING', artifact.path, error?.message ?? String(error)))
    }
  }
  artifactRows(lineage).forEach(load)
  try {
    const baselineBytes = byPath.get(lineage?.baseline?.artifact?.path)
    const baseline = JSON.parse(Buffer.from(baselineBytes).toString('utf8'))
    baseline.evidence?.flatMap(row => [row.receipt, ...(row.acceptanceRefs ?? [])]).filter(Boolean).forEach(load)
  } catch { /* lineage validator reports malformed baseline bytes */ }
  return { artifacts, byPath, issues }
}
const receiptPayload = (artifact, byPath, readArtifact) => {
  try {
    const bytes = byPath.has(artifact?.path) ? byPath.get(artifact.path) : readArtifact(artifact.path)
    return JSON.parse(Buffer.from(bytes).toString('utf8'))
  } catch { return null }
}
const inventoryRefs = lineage => [lineage?.baseline?.inventoryArtifact,
  ...(lineage?.deltas ?? []).flatMap(delta => [delta?.from?.inventoryArtifact, delta?.to?.inventoryArtifact])].filter(Boolean)
export const lineageInventories = (lineage, loaded) => {
  const registry = lineage?.inventoryArtifacts === undefined ? [] : lineage.inventoryArtifacts; const endpoints = inventoryRefs(lineage); const registryRows = Array.isArray(registry) ? registry : []
  const raw = [...registryRows, ...endpoints]
  const rows = raw.filter((row, index) => raw.findIndex(candidate => candidate?.path === row?.path
    && candidate?.sha256 === row?.sha256) === index)
  const paths = rows.map(row => row?.path); const parsed = rows.map(row => {
    try { return JSON.parse(Buffer.from(loaded.byPath.get(row?.path)).toString('utf8')) } catch { return null }
  })
  const valid = parsed.map(isValidInventory)
  const digests = parsed.map(value => value?.digest)
  const issues = [
    ...(!Array.isArray(registry) && registry !== undefined ? [issue('INVALID_LINEAGE_INVENTORY_REGISTRY', 'artifact array', registry)] : []),
    ...(registryRows.some(row => endpoints.some(endpoint => row?.path === endpoint?.path && row?.sha256 === endpoint?.sha256))
      ? [issue('DUPLICATE_LINEAGE_INVENTORY_SOURCE', 'registry refs distinct from endpoint-local refs', registryRows)] : []),
    ...(raw.every(safeArtifact) && new Set(paths).size === paths.length
      && (!Array.isArray(registry) || new Set(registry.map(row => row?.path)).size === registry.length) ? []
      : [issue('INVALID_LINEAGE_INVENTORY_REFERENCE', 'unique safe hash-bound paths', raw)]),
    ...(valid.every(Boolean) ? [] : [issue('INVALID_LINEAGE_INVENTORY', 'cdt-git-inventory/v1 with internal digest', parsed)]),
    ...(valid.every(Boolean) && new Set(digests).size === digests.length ? []
      : valid.every(Boolean) ? [issue('DUPLICATE_LINEAGE_INVENTORY', 'unique semantic digests', digests)] : []),
  ]
  return { inventoriesByDigest: new Map(parsed.flatMap((value, index) => valid[index] ? [[value.digest, value]] : [])), issues }
}
export const composeReceipts = (effectiveEvidence, byPath, readArtifact, stageId) => {
  const rows = effectiveEvidence.flatMap(row => {
    const value = receiptPayload(row.receipt, byPath, readArtifact)
    if (Array.isArray(value?.testRuns) || Array.isArray(value?.visualArtifacts)) {
      return [...(value.testRuns ?? []), ...(value.visualArtifacts ?? [])].filter(item => item?.evidenceId === row.evidenceId)
    }
    if (value?.schema === 'cdt-evidence-receipt/v2' && value.evidenceId === row.evidenceId) {
      return value.evidence?.evidenceId === row.evidenceId
        ? [{ ...value.evidence, acceptanceRefs: row.acceptanceRefs ?? [] }] : []
    }
    return value?.evidenceId === row.evidenceId ? [value] : []
  })
  return { schema: 'cdt-stage-receipt/v1', stageId: String(stageId), testRuns: rows.filter(row => !row?.mode),
    visualArtifacts: rows.filter(row => row?.mode) }
}
const commandIssues = (stage, lineage) => (stage?.automated ?? []).flatMap(requirement => {
  const declaration = (lineage?.manifestDeclarations ?? []).find(row => row?.evidenceId === requirement.id)
  const expected = { argv: requirement.argv, cwd: requirement.cwd }
  return JSON.stringify(declaration?.command) === JSON.stringify(expected) ? []
    : [issue('LINEAGE_COMMAND_BINDING_MISMATCH', expected, declaration?.command)]
})
export const validateLineageClosure = ({ evidenceLineage, runtime, readArtifact, stage,
  validateEvidenceLineage = validateLineage, loadedArtifacts, preliminaryIssues = [] }) => {
  const loaded = loadedArtifacts ?? readLineageArtifacts(evidenceLineage, readArtifact)
  const runtimeIssues = runtime?.issues ?? [issue('LINEAGE_RUNTIME_UNAVAILABLE', 'independent runtime facts', runtime)]
  const validated = validateEvidenceLineage({ baseline: evidenceLineage?.baseline, deltas: evidenceLineage?.deltas,
    artifactsByHash: loaded.artifacts, authoritativeTransitions: runtime?.authoritativeTransitions,
    currentManifests: runtime?.currentManifests, metadataOnlyChanges: stage?.metadataOnlyChanges })
  const issues = [...loaded.issues, ...preliminaryIssues, ...runtimeIssues,
    ...commandIssues(stage, evidenceLineage), ...(validated.issues ?? [])]
  const lineage = { ...validated, schema: 'cdt-evidence-lineage-result/v2', valid: issues.length === 0 }
  return { valid: lineage.valid, lineage,
    receipts: composeReceipts(lineage.effectiveEvidence ?? [], loaded.byPath, readArtifact, stage?.id), issues }
}
export const adaptCaptures = ({ receipts, stage, bindings, adapter }) => {
  const rows = Array.isArray(receipts.browserCaptures) ? receipts.browserCaptures : []
  const outcomes = rows.map(row => {
    const capture = row?.capture ?? row; const evidenceId = capture?.evidenceId
    const requirement = (stage.visual ?? []).find(item => item.id === evidenceId)
    return requirement ? adapter({ capture, acceptedLimitation: row?.acceptedLimitation,
      requirement, stageId: stage.id, bindings })
      : { receipt: null, issues: [issue('EVIDENCE_ID_MISMATCH', (stage.visual ?? []).map(item => item.id), evidenceId)] }
  })
  const adapted = outcomes.flatMap(outcome => outcome.receipt ? [outcome.receipt] : [])
  return { receipts: { ...receipts, visualArtifacts: [...(receipts.visualArtifacts ?? []), ...adapted] },
    issues: outcomes.flatMap(outcome => outcome.issues ?? []) }
}
export const readRuntimeValue = async (reader, input, code) => {
  try { return { value: await reader(input), issues: [] } } catch (error) {
    return { value: null, issues: [issue(code, 'read-only current repository state', error?.message ?? String(error))] }
  }
}
export const topologyBinding = (contract, stage, receipt) => ({
  ...(receipt?.topology ?? {}), stageBranch: stage.branch, integration: contract.repo?.integration,
})
export const packetBinding = (repository, contract, stage, receipts, currentInventory, ownership, installation) => ({ ...receipts.dispatchBindings,
  ...repository.binding,
  allowedChanges: receipts.allowedChanges, baselineInventoryDigest: receipts.baselineInventory?.digest,
  currentInventoryDigest: currentInventory?.digest, ownershipDigest: ownership?.digest,
  reviewedDispositions: receipts.reviewedDispositions, modelPolicy: contract.modelPolicy,
  topology: topologyBinding(contract, stage, receipts),
  ...(installation?.digest ? { personalInstallationDigest: installation.digest } : {}),
})

export const evaluateClosure = async (args) => {
  const { collectClosureContext, closureValidationOutcomes } = await import('./closureOutcomes.mjs')
  return closureValidationOutcomes(await collectClosureContext(args))
}
import { isValidInventory } from './receipts.mjs'
import { validateEvidenceLineage as validateLineage } from './evidenceLineage.mjs'
import { createHash } from 'node:crypto'
import { posix } from 'node:path'

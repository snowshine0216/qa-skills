import { chmod, lstat, mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { canonicalJson } from './canonical-json.mjs'
import { sha256 } from './sha256.mjs'
import { writeExclusiveJson } from './observation-spawn.mjs'

export const REAL_E2_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2'
export const REAL_E2_FILES = Object.freeze(['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json', 'sanitization-result.json', 'verification.json', 'approval.json'])
const CAPTURED = Object.freeze(REAL_E2_FILES.slice(0, 8))
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const commit = (value) => /^[a-f0-9]{40}$/.test(value ?? '')
const text = (value) => typeof value === 'string' && value.length > 0
const forbidden = (path) => /(?:scripts\/test\/fixtures|automated\/A5)/.test(path)
const exactPath = (path, name) => resolve(path) === `${REAL_E2_DIR}/${name}` && !forbidden(path)
const immutable = async (path, deps) => {
  const stat = await deps.lstat(path)
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o777) !== 0o400) throw new Error('REAL_E2_MUTABLE_ARTIFACT')
}
const read = async (path, deps) => {
  await immutable(path, deps)
  try { return JSON.parse(await deps.readFile(path, 'utf8')) } catch { throw new Error('REAL_E2_INVALID_JSON') }
}
const residuals = (value, trail = '$') => {
  if (typeof value === 'string') return /(?:password|authorization:|api[_-]?key|token\s*[:=]|secret\s*[:=])/i.test(value) ? [trail] : []
  if (Array.isArray(value)) return value.flatMap((item, index) => residuals(item, `${trail}[${index}]`))
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, item]) => /(?:body|displayname|email|avatar|password|secret|token)$/i.test(key) ? [`${trail}.${key}`] : residuals(item, `${trail}.${key}`))
}
const requiredManifest = (value) => value?.schemaVersion === 'customer-defect-triage/real-e2-manifest/v1' && commit(value.exactCommit) &&
  value.sourceKind === 'real_outer_orchestrator' && [value.versionBundleId, value.issueFingerprint, value.sanitizedInputHash, value.promptHash, value.schemaHash].every(hash) &&
  ['runId', 'modelCallId', 'requestedProvider', 'requestedModel', 'requestedReasoning'].every((key) => text(value[key])) &&
  Number.isInteger(value.lifecycleGeneration) && value.lifecycleGeneration > 0 && Number.isSafeInteger(value.limits?.maxPromptTokens) && Number.isSafeInteger(value.limits?.maxResponseTokens)
const joins = (manifest, artifacts) => Object.entries(artifacts).flatMap(([name, value]) => {
  if (name === 'manifest.json') return []
  const errors = []
  if (value?.sourceKind !== 'real_outer_orchestrator' || value?.exactCommit !== manifest.exactCommit || value?.manifestHash !== sha256(canonicalJson(manifest))) errors.push(name)
  for (const key of ['versionBundleId', 'runId', 'modelCallId', 'issueFingerprint', 'requestedProvider', 'requestedModel', 'requestedReasoning']) if (value[key] !== manifest[key]) errors.push(name)
  return errors
})

export const validateRealEvidencePaths = ({ outputDir }) => {
  if (outputDir !== REAL_E2_DIR || forbidden(outputDir)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  return Object.fromEntries(REAL_E2_FILES.map((name) => [name, `${REAL_E2_DIR}/${name}`]))
}

export const prepareRealEvidence = async ({ sourceManifest, exactCommit, outputDir }, deps = {}) => {
  const effects = { readFile, lstat, mkdir, chmod, writeExclusiveJson, ...deps }
  const paths = validateRealEvidencePaths({ outputDir })
  const canonicalSource = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json'
  if (!commit(exactCommit) || sourceManifest !== canonicalSource) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const source = JSON.parse(await effects.readFile(sourceManifest, 'utf8'))
  const manifest = { schemaVersion: 'customer-defect-triage/real-e2-manifest/v1', exactCommit, sourceKind: 'real_outer_orchestrator',
    versionBundleId: sha256(canonicalJson(source)), runId: `real-${sha256(exactCommit).slice(0, 16)}`, modelCallId: `call-${sha256(sourceManifest).slice(0, 16)}`,
    issueFingerprint: sha256(canonicalJson(source.records ?? [])), lifecycleGeneration: 1, requestedProvider: 'outer_orchestrator', requestedModel: 'native_agent', requestedReasoning: 'approved',
    sanitizedInputHash: sha256(canonicalJson(source)), promptHash: sha256('stage-2-real-e2'), schemaHash: sha256('observation-result-v1'), limits: { maxPromptTokens: 12000, maxResponseTokens: 4000 }, declaredPaths: paths }
  await effects.mkdir(REAL_E2_DIR, { recursive: true, mode: 0o700 }); await effects.chmod(REAL_E2_DIR, 0o700)
  await effects.writeExclusiveJson(paths['manifest.json'], manifest)
  return manifest
}

export const verifyRealEvidence = async ({ evidenceDir, expectedCommit, output }, deps = {}) => {
  const effects = { readFile, lstat, writeExclusiveJson, ...deps }
  const paths = validateRealEvidencePaths({ outputDir: evidenceDir })
  if (!commit(expectedCommit) || !exactPath(output, 'verification.json')) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const artifacts = Object.fromEntries(await Promise.all(CAPTURED.map(async (name) => [name, await read(paths[name], effects)])))
  const manifest = artifacts['manifest.json']
  if (!requiredManifest(manifest) || manifest.exactCommit !== expectedCommit) throw new Error('REAL_E2_MANIFEST_MISMATCH')
  const mismatch = joins(manifest, artifacts); const findings = Object.values(artifacts).flatMap((value) => residuals(value))
  if (mismatch.length || findings.length) throw new Error(mismatch.length ? 'REAL_E2_CROSS_STREAM_MISMATCH' : 'REAL_E2_SANITIZATION_RESIDUAL')
  const verification = { schemaVersion: 'customer-defect-triage/real-e2-verification/v1', status: 'green', exactCommit: expectedCommit, sourceKind: manifest.sourceKind,
    manifestHash: sha256(canonicalJson(manifest)), artifactHashes: Object.fromEntries(Object.entries(artifacts).map(([name, value]) => [name, sha256(canonicalJson(value))])), crossStreamMismatchCount: 0, residualFindingCount: 0, completeRealArtifactCount: CAPTURED.length }
  await effects.writeExclusiveJson(output, verification)
  return verification
}

export const reviewRealEvidence = async ({ evidenceDir, verification, approvedBy, output }, deps = {}) => {
  const effects = { readFile, lstat, writeExclusiveJson, ...deps }; validateRealEvidencePaths({ outputDir: evidenceDir })
  if (!text(approvedBy) || !exactPath(verification, 'verification.json') || !exactPath(output, 'approval.json')) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const checked = await read(verification, effects)
  if (checked.status !== 'green' || checked.sourceKind !== 'real_outer_orchestrator' || !commit(checked.exactCommit)) throw new Error('REAL_E2_APPROVAL_REJECTED')
  const approval = { schemaVersion: 'customer-defect-triage/real-e2-approval/v1', approvedBy, exactCommit: checked.exactCommit, verificationHash: sha256(canonicalJson(checked)), sourceKind: checked.sourceKind }
  await effects.writeExclusiveJson(output, approval); return approval
}

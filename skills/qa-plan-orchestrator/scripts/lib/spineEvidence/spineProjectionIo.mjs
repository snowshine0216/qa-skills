import { validatePlanSpineCoverage } from './planSpineCoverage.mjs'
import { legacyExclusionFailures } from './spineProjectionAuthority.mjs'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { verifySpineCoverageReceipt, sha256 } from './spineCoverageReceipt.mjs'
import { compileSpineExecutionProjection } from './spineExecutionProjection.mjs'

const conventionalPaths = {
  spine: 'coverage_spine.json', obligations: 'context/spine_source_obligations.json', bindings: 'context/spine_obligation_bindings.json',
  raw_decisions: 'clarification/decisions.json', decision_snapshot: 'context/spine_decision_snapshot.json',
}
const json = bytes => JSON.parse(bytes.toString('utf8'))

export async function loadVerifiedSpineProjectionInputs({ runDir, expectedFeatureId, strict = true, requireConventionalEquality = true, receiptPath = join(runDir, 'context/spine_coverage_receipt.json') }) {
  const receiptBytes = await readFile(receiptPath)
  const receipt = json(receiptBytes)
  const checked = await verifySpineCoverageReceipt({ receipt, packetRoot: runDir, expectedFeatureId, includeInputs: true, requireAccepted: strict })
  if (!checked.ok) throw new Error(`SPINE_COVERAGE_STALE: ${checked.failures.join('; ')}`)
  if (requireConventionalEquality) await assertConventionalGeneration(runDir, checked.bytesByRole, checked.sourceManifest, checked.sourceBytesById)
  const { spine, obligations: obligationLedger, bindings, raw_decisions: decisions = {} } = Object.fromEntries(Object.entries(checked.bytesByRole).filter(([, bytes]) => bytes).map(([role, bytes]) => [role, json(bytes)]))
  const checkedProjection = compileSpineExecutionProjection({ spine, obligationLedger, bindings, decisions,
    authority: { featureId: receipt.feature_id, dependencyDigests: receipt } })
  if (!checkedProjection.ok) throw new Error(`SPINE_COVERAGE_STALE: ${checkedProjection.failures.join('; ')}`)
  return { receipt, receiptBytes, spine, obligationLedger, bindings, decisions, checkedProjection, dependencyBytes: checked.bytesByRole, sourceManifest: checked.sourceManifest, sourceBytesById: checked.sourceBytesById }
}

async function assertConventionalGeneration(runDir, bytesByRole, manifest, sources) {
  for (const source of manifest?.sources ?? []) {
    const id=source.source_id; const feature=manifest.feature_id
    const alias=id==='github:traceability' ? `context/github_traceability_${feature}.md` : id==='github:diff' ? `context/github_diff_${feature}.md` : /^github:PR-/.test(id) ? `context/github_raw_diff_${feature}/${id.slice(7)}.patch` : null
    if (!alias) continue
    const bytes=await readFile(join(runDir,alias)).catch(error=>error.code==='ENOENT' ? null : Promise.reject(error))
    if (bytes && sha256(bytes)!==sha256(sources[id])) throw new Error(`SPINE_GENERATION_CONFLICT: conventional ${id} differs from verified source`)
  }
  for (const [role, path] of Object.entries(conventionalPaths)) {
    const bytes = await readFile(join(runDir, path)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))
    if (bytes && (!bytesByRole[role] || sha256(bytes) !== sha256(bytesByRole[role]))) throw new Error(`SPINE_GENERATION_CONFLICT: conventional ${role} differs from verified dependency generation`)
  }
}

export function checkSpineProjectionArtifacts({ featureId, artifacts }) {
  const value = role => artifacts[role] ? json(Buffer.from(artifacts[role].bytes)) : {}
  const dependencyDigests = Object.fromEntries(['source_manifest', 'obligations', 'spine', 'decision_snapshot'].map(role => [`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`, sha256(artifacts[role].bytes)]))
  const input = { spine: value('spine'), obligationLedger: value('obligations'), bindings: value('bindings'), decisions: value('raw_decisions') }
  const checked = compileSpineExecutionProjection({ ...input, authority: { featureId, dependencyDigests } })
  const failures = checked.mode === 'legacy' ? legacyExclusionFailures(input) : checked.failures
  if (failures.length) throw new Error(`SPINE_EXECUTION_PROJECTION_INVALID: ${failures.join('; ')}`)
  return checked
}

async function admissionDocument(runDir, path) {
  try { return JSON.parse(await readFile(join(runDir, path), 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error }
}

async function requiresSpineProof(runDir, task) {
  const [run, persistedTask] = await Promise.all([
    admissionDocument(runDir, 'run.json'), admissionDocument(runDir, 'task.json'),
  ])
  const versions = [task, persistedTask, run].map(value => value?.spine_coverage_contract_version)
  const unsupported = versions.find(version => ![undefined, null, 0, 1].includes(version))
  if (unsupported !== undefined) throw new Error(`SPINE_COVERAGE_CONTRACT_UNSUPPORTED: version ${String(unsupported)}`)
  if (versions.includes(1)) return true
  const receipt = await lstat(join(runDir, 'context/spine_coverage_receipt.json'))
    .catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))
  if (receipt) return true
  const bindings = await admissionDocument(runDir, 'context/spine_obligation_bindings.json')
  // Presence requires verified receipt inputs; this header never grants authority.
  return Object.hasOwn(bindings ?? {}, 'execution_projection')
}

export async function loadPhaseSpineProjectionInputs({ runDir, featureId, task }) {
  if (!(await requiresSpineProof(runDir, task))) return null
  const input = await loadVerifiedSpineProjectionInputs({ runDir, expectedFeatureId: featureId, strict: true })
  const mapping = input.checkedProjection.mode === 'projected' ? JSON.parse(await readFile(join(runDir, 'spine_mapping.json'), 'utf8')) : undefined
  return { ...input, mapping }
}

export async function loadVerifiedExecutableQualityProof({ runDir, featureId, task, planText }) {
  const input = await loadPhaseSpineProjectionInputs({ runDir, featureId, task })
  if (input?.checkedProjection.mode !== 'projected') return null
  return validatePlanSpineCoverage({ ...input, planText, mapping: input.mapping })
}

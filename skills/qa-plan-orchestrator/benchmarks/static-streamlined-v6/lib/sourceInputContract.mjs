import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sha256 } from './runContext.mjs'
import { PINNED_INPUTS_FILE } from './pinnedInputs.mjs'
import { validateSnapshot } from '../../ablation-v4/lib/sourceSnapshot.mjs'

const SOURCE_SNAPSHOT = 'source_snapshot.json'
const frozenPaths = (...paths) => Object.freeze(paths)
const INPUTS = Object.freeze({
  coverage_spine: frozenPaths('source_snapshot.json', 'matrix_inventory.json'),
  coverage_package: frozenPaths('coverage_spine.json', 'source_snapshot.json', 'qa-plan-coverage-boilerplate.md', 'matrix-registry-v1.json', 'matrix_inventory.json'),
  coverage_ledger: frozenPaths('coverage_spine.json', 'source_snapshot.json', 'matrix-registry-v1.json', 'matrix_inventory.json'),
  canonical_draft: frozenPaths('coverage_ledger.json', 'coverage_ledger.md', 'qa-plan-coverage-boilerplate.md'),
  unified_audit: frozenPaths('coverage_ledger.json', 'qa_plan_draft.md', 'matrix_inventory.json', 'source_snapshot.json'),
  coverage_xf_audit: frozenPaths('coverage_ledger.json', 'qa_plan_draft.md', 'matrix_inventory.json', 'source_snapshot.json'),
  checkpoint_quality_audit: frozenPaths('coverage_ledger.json', 'qa_plan_draft.md', 'coverage_xf_audit.json'),
})
const sourcePath = (path) => `sources/${path}`
const forbiddenSynthesisInput = (path) => /(?:^|\/)(?:baselines|golden)(?:\/|$)|semantic-(?:evaluator|reference)/i.test(path)

export function inputPathsForResponsibility(responsibility, profileId) {
  if (responsibility !== 'final_refactor') {
    if (!INPUTS[responsibility]) throw new Error(`unknown generation responsibility: ${responsibility}`)
    return INPUTS[responsibility]
  }
  return profileId === 'static-s6'
    ? frozenPaths('qa_plan_draft.md', 'coverage_xf_audit.json', 'checkpoint_quality_audit.json', 'checkpoint_review.json')
    : frozenPaths('qa_plan_draft.md', 'audit_package.json', 'checkpoint_review.json')
}

async function directInputRows(runDir, paths, verifiedSnapshot) {
  return Promise.all(paths.map(async (path) => ({
    path,
    sha256: sha256(path === SOURCE_SNAPSHOT ? verifiedSnapshot.bytes : await readFile(join(runDir, path))),
  })))
}

function snapshotInputRows(snapshot) {
  return (snapshot.files ?? []).map((row) => ({
    path: sourcePath(row.path), family: row.family, sha256: row.sha256,
  }))
}

export async function buildGenerationInputRows(runDir, paths, verifiedSnapshot) {
  if (paths.includes(SOURCE_SNAPSHOT) && !verifiedSnapshot?.snapshot) {
    throw new Error('verified runtime source snapshot is required before expansion')
  }
  const direct = await directInputRows(runDir, paths, verifiedSnapshot)
  if (!paths.includes(SOURCE_SNAPSHOT)) return direct
  return [...direct, ...snapshotInputRows(verifiedSnapshot.snapshot)]
}

const sourceRows = (manifest) => (manifest?.input_paths ?? []).filter((row) => row.path?.startsWith('sources/'))
const metadataRows = (snapshot) => (snapshot?.files ?? []).map((row) => ({
  path: sourcePath(row.path), family: row.family, sha256: row.sha256,
}))

function metadataViolations(expected, actual) {
  const violations = []
  const actualByPath = new Map(actual.map((row) => [row.path, row]))
  const expectedPaths = new Set(expected.map((row) => row.path))
  if (actual.length !== expected.length) violations.push(`expected ${expected.length} expanded source inputs, found ${actual.length}`)
  for (const row of expected) {
    const found = actualByPath.get(row.path)
    if (!found) { violations.push(`missing expanded source input: ${row.path}`); continue }
    if (found.family !== row.family) violations.push(`source input family mismatch: ${row.path}`)
    if (found.sha256 !== row.sha256) violations.push(`source input snapshot digest mismatch: ${row.path}`)
  }
  for (const row of actual) if (!expectedPaths.has(row.path)) violations.push(`unexpected expanded source input: ${row.path}`)
  return violations
}

function pinnedViolations(expected, pinned) {
  const pinnedByPath = new Map((pinned?.files ?? []).map((row) => [row.path, row.sha256]))
  return expected.flatMap((row) => {
    if (!pinnedByPath.has(row.path)) return [`expanded source is not pinned: ${row.path}`]
    return pinnedByPath.get(row.path) === row.sha256 ? [] : [`expanded source pinned digest mismatch: ${row.path}`]
  })
}

async function readPinnedInputs(runDir) {
  return readFile(join(runDir, PINNED_INPUTS_FILE), 'utf8').then(JSON.parse)
}

export async function validateRuntimeSourceSnapshotIdentity(runDir, { profile, run }) {
  let snapshot
  let bytes
  try {
    bytes = await readFile(join(runDir, SOURCE_SNAPSHOT))
    snapshot = JSON.parse(bytes.toString('utf8'))
    await validateSnapshot(snapshot, runDir)
  } catch (error) {
    return { snapshot: null, bytes: null, violations: [`runtime source snapshot is invalid: ${error.message}`] }
  }
  const profileDigest = profile?.source_snapshot_sha256
  const runDigest = run?.experiment?.source_snapshot_sha256
  const violations = profileDigest === runDigest ? [] : ['run source snapshot digest does not match profile identity']
  if (snapshot.sha256 !== profileDigest || snapshot.sha256 !== runDigest) {
    violations.push('runtime source snapshot digest does not match independently pinned profile/run identity')
  }
  return { snapshot, bytes, violations }
}

export async function validateExpandedSourceInputs(runDir, manifest, verifiedSnapshot) {
  const rows = sourceRows(manifest)
  const violations = (manifest?.input_paths ?? []).filter((row) => forbiddenSynthesisInput(row.path)).map((row) => `forbidden synthesis input: ${row.path}`)
  let required
  try { required = inputPathsForResponsibility(manifest?.responsibility, manifest?.profile_id).includes(SOURCE_SNAPSHOT) } catch (error) { return [...violations, error.message] }
  const snapshotDeclared = (manifest?.input_paths ?? []).some((row) => row.path === SOURCE_SNAPSHOT)
  if (!required) {
    if (snapshotDeclared) violations.push('unexpected source snapshot input')
    return [...violations, ...rows.map((row) => `unexpected expanded source input: ${row.path}`)]
  }
  if (!snapshotDeclared) violations.push('missing declared source snapshot input')
  if (!verifiedSnapshot?.snapshot) return [...violations, 'verified runtime source snapshot is required']
  violations.push(...verifiedSnapshot.violations)
  let pinned
  try { pinned = await readPinnedInputs(runDir) } catch (error) { return [...violations, `source input contract is unreadable: ${error.message}`] }
  const expected = metadataRows(verifiedSnapshot.snapshot)
  violations.push(...metadataViolations(expected, rows), ...pinnedViolations(expected, pinned))
  return violations
}

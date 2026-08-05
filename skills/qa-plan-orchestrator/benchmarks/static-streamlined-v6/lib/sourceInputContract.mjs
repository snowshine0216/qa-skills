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

async function directInputRows(runDir, paths) {
  return Promise.all(paths.map(async (path) => ({
    path,
    sha256: sha256(await readFile(join(runDir, path))),
  })))
}

async function snapshotInputRows(runDir) {
  const snapshot = JSON.parse(await readFile(join(runDir, SOURCE_SNAPSHOT), 'utf8'))
  return (snapshot.files ?? []).map((row) => ({
    path: sourcePath(row.path), family: row.family, sha256: row.sha256,
  }))
}

export async function buildGenerationInputRows(runDir, paths) {
  const direct = await directInputRows(runDir, paths)
  if (!paths.includes(SOURCE_SNAPSHOT)) return direct
  return [...direct, ...await snapshotInputRows(runDir)]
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

async function readContracts(runDir) {
  const [snapshot, pinned] = await Promise.all([
    readFile(join(runDir, SOURCE_SNAPSHOT), 'utf8').then(JSON.parse),
    readFile(join(runDir, PINNED_INPUTS_FILE), 'utf8').then(JSON.parse),
  ])
  return { snapshot, pinned }
}

export async function validateExpandedSourceInputs(runDir, manifest) {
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
  let contracts
  try { contracts = await readContracts(runDir) } catch (error) { return [...violations, `source input contract is unreadable: ${error.message}`] }
  const expected = metadataRows(contracts.snapshot)
  violations.push(...metadataViolations(expected, rows), ...pinnedViolations(expected, contracts.pinned))
  try { await validateSnapshot(contracts.snapshot, runDir) } catch (error) { violations.push(error.message) }
  return violations
}

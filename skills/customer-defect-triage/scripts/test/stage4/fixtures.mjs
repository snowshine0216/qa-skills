import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SANITIZED_HISTORY } from '../owner/fixtures.mjs'
import {
  BUNDLE, TRANSFORM, frozenEvaluation, holdoutRows,
} from '../proposal/fixtures.mjs'

export const here = dirname(fileURLToPath(import.meta.url))
export const oid = 'c'.repeat(40)
export const tree = 'd'.repeat(40)
export const CONFIG = resolve(here, '../../../config')
export const UNIVERSE = join(CONFIG, 'qe-candidate-universe.json')
export const ROSTER_POLICY = join(CONFIG, 'eligible-roster.json')
export const BUDGET_FIXTURE = resolve(here, '../fixtures/proposal-budget-boundaries.json')
export const TEST_FIXTURE_JSON = BUDGET_FIXTURE
export const PROJECTS = 'BCFR,BCED,BCDA,BCVE,BCIN'
export const AS_OF = '2026-08-10T01:32:49.264Z'

export const runtime = {
  currentCommit: () => oid,
  currentTree: () => tree,
  now: () => '2026-08-11T12:00:00.000Z',
}

export const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
  return path
}

export const writeHistory = (dir) => writeJson(join(dir, 'history.json'), SANITIZED_HISTORY)

export const writeSourceManifest = (dir, overrides = {}) => writeJson(join(dir, 'reconciliation.json'), {
  generatedAt: AS_OF,
  projects: PROJECTS.split(','),
  ...overrides,
})

export const writeProposalDataset = (dir) => writeJson(join(dir, 'frozen-evaluation-manifest.json'), {
  ...frozenEvaluation(holdoutRows(16)),
  schemaVersion: 'customer-defect-triage/frozen-owner-evaluation-manifest/v1',
  candidateCommit: oid,
  candidateTree: tree,
  evaluationSha256: BUNDLE.versionBundleId,
  proposalBundleSha256: BUNDLE.versionBundleId,
  transform: TRANSFORM,
})

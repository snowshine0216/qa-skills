import { expect, it } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { seedRollbackCoverage } from './fixtures/rollbackCoverage.mjs'
import { loadCoverageStatus } from '../../lib/run-reporting/finalReportCoverage.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { appendCheckEvent } from '../../lib/coverage-contract/checkJournal.mjs'

const statusCli = fileURLToPath(new URL('../../lib/run-context/showStatus.mjs', import.meta.url))
async function withFixture(kinds, callback, options) {
  const root = await mkdtemp(join(tmpdir(), 'rollback-coverage-'))
  try { await callback(await seedRollbackCoverage(root, kinds, options)) } finally { await rm(root, { recursive: true, force: true }) }
}
function cliCoverage(runDir) {
  const child = spawnSync(process.execPath, [statusCli, runDir, '--json'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.status, child.stderr).toBe(0)
  return JSON.parse(child.stdout)
}
const report = ({ runDir, context, scenarioResults }) => loadCoverageStatus({ runDir, coverageManifest: context.coverageManifest, scenarioResults })

it('rejects provenance-free cached PASS after a real admitted prose journal and complete legacy rollback at both public boundaries', () => withFixture(['prose', 'prose'], async fixture => {
  const before = await Promise.all(fixture.paths.map(p => readFile(p)))
  expect((await readProgress(fixture.runDir)).checkpointPresentation).toBeNull()
  expect(fixture.scenarioResults.every(r => r.check_results.every(c => !c.presentation_provenance))).toBe(true)
  const result = await report(fixture)
  expect(result.coverageStatus.status).toBe('partial')
  expect(result.checkResults).toHaveLength(2)
  for (const row of result.checkResults) expect(row).toMatchObject({ status: 'pass', credit_status: 'pending', presentation_compatibility: 'mismatch', evidence: 'Observed synthetic prose result' })
  const status = cliCoverage(fixture.runDir)
  expect(status.coverage.status).toBe('partial')
  for (const scenario of status.scenarios) expect(scenario).toMatchObject({ status: 'pass', credit_status: 'pending' })
  expect(await Promise.all(fixture.paths.map(p => readFile(p)))).toEqual(before)
}), NODE_TIMEOUT_MS + 5000)

it.each(['legacy', 'none'])('keeps mixed-unit %s legacy evidence while refreshing incompatible prose history', kind => withFixture(['prose', kind], async fixture => {
  const before = await Promise.all(fixture.paths.map(p => readFile(p)))
  const result = await report(fixture)
  expect(result.coverageStatus).toMatchObject({ status: 'partial', counts: { master_pass: 1 } })
  expect(result.checkResults.find(c => c.unit_id === fixture.context.coverageManifest.checks[1].unit_id)).toEqual(fixture.scenarioResults[1].check_results[0])
  expect(cliCoverage(fixture.runDir).coverage).toMatchObject({ status: 'partial', counts: { master_pass: 1 } })
  expect(await Promise.all(fixture.paths.map(p => readFile(p)))).toEqual(before)
}), NODE_TIMEOUT_MS + 5000)

it('retains ordinary legacy null/null cached PASS and its exact result rows', () => withFixture(['legacy', 'legacy'], async fixture => {
  const result = await report(fixture)
  expect(result.coverageStatus.status).toBe('pass')
  expect(result.checkResults).toEqual(fixture.scenarioResults.flatMap(r => r.check_results))
  expect(cliCoverage(fixture.runDir).coverage.status).toBe('pass')
}), NODE_TIMEOUT_MS + 5000)

it('restores genuine legacy credit when the latest event is legacy after retained prose history', () => withFixture(['prose', 'prose'], async fixture => {
  for (const check of fixture.context.coverageManifest.checks) {
    const path = join(fixture.runDir, 'scenarios', check.unit_id, 'check_journal.json')
    const journal = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, JSON.stringify(appendCheckEvent(journal, { check_id: check.check_id, status: 'pass', attempt: 2, generation: 2, evidence: 'Observed genuine legacy replay' })))
  }
  const before = await Promise.all(fixture.paths.map(p => readFile(p)))
  const result = await report(fixture)
  expect(result.coverageStatus.status).toBe('pass')
  for (const row of result.checkResults) expect(row).toMatchObject({ status: 'pass', credit_status: 'pass', presentation_compatibility: 'legacy', presentation_provenance: null, evidence: 'Observed genuine legacy replay' })
  expect(cliCoverage(fixture.runDir).coverage.status).toBe('pass')
  expect(await Promise.all(fixture.paths.map(p => readFile(p)))).toEqual(before)
}), NODE_TIMEOUT_MS + 5000)

it('does not credit unknown legacy observations or missing journal evidence under current prose', () => withFixture(['legacy', 'none'], async fixture => {
  const before = await Promise.all(fixture.paths.map(p => readFile(p)))
  const result = await report(fixture)
  expect(result.coverageStatus).toMatchObject({ status: 'partial', counts: { master_pass: 0 } })
  expect(result.checkResults[0]).toMatchObject({ status: 'pass', credit_status: 'pending', presentation_compatibility: 'unknown', presentation_provenance: null })
  expect(result.checkResults[1]).toMatchObject({ status: 'pending', credit_status: 'pending', presentation_compatibility: 'unobserved', presentation_provenance: null })
  expect(cliCoverage(fixture.runDir).coverage.status).toBe('partial')
  expect(await Promise.all(fixture.paths.map(p => readFile(p)))).toEqual(before)
}, { rollback: false }), NODE_TIMEOUT_MS + 5000)

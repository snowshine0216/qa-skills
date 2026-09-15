import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SKILL = 'qa-browser-test'
export const FEATURE = 'BCIN-9122'
export const V3_RUN = '20260817T050707Z-24a6b8f8'
export const LEGACY_RUN = '20260821T040200Z-1157f3eb'
export const PLAN_SHA = '014925c6dea8afee3141e9ba9450f938a4a6cbdd4240008a5a660315e6cbf642'
export const RELEASE_LABEL = '26.09'

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

export function featureRunsRoot(sourceRoot, featureKey = FEATURE) {
  return join(sourceRoot, SKILL, featureKey, 'runs')
}

export function writeRunJson(runDir, { runId = FEATURE, runKey = 'run-key', gitSha = 'tool-sha', extra = {} } = {}) {
  writeJson(join(runDir, 'run.json'), {
    run_id: runId,
    run_key: runKey,
    git_sha: gitSha,
    version_at_start: '0.17.1.0',
    started_at: '2026-08-17T05:07:08.147Z',
    finalized_at: '2026-08-17T14:16:24.294Z',
    ...extra,
  })
}

export function writeV3Run(sourceRoot, {
  runId = V3_RUN,
  featureKey = FEATURE,
  planSha = PLAN_SHA,
  units = [{ unit_id: 'U', check_ids: ['C1', 'C2'], initial_status: 'pending' }],
  events = [
    { unit_id: 'U', status: 'blocked', reason: 'propagated', attempt: 0, evidence: { observed: 'derived' }, ts: '2025-06-01T09:00:00.000Z' },
    { id: 'a1', unit_id: 'U', status: 'pass', reason: null, attempt: 1, evidence: { observations: ['done'] }, ts: '2025-06-01T10:00:00.000Z' },
  ],
  checks = [{ check_id: 'C1' }, { check_id: 'C2' }],
  checkResults = [{ check_id: 'C2', status: 'pass' }],
} = {}) {
  const runDir = join(featureRunsRoot(sourceRoot, featureKey), runId)
  mkdirSync(runDir, { recursive: true })
  mkdirSync(join(runDir, 'scenarios', 'U'), { recursive: true })
  writeRunJson(runDir)
  writeJson(join(runDir, 'coverage_execution_manifest.json'), {
    coverage_contract_version: 3,
    execution_contract_schema_version: 3,
    plan_sha256: planSha,
    feature_id: featureKey,
    execution_units: units,
    checks,
  })
  writeJson(join(runDir, 'coverage_v3_unit_journal.json'), { events, paused: false })
  writeJson(join(runDir, 'scenarios', 'U', 'result.json'), {
    scenario_id: 'U',
    status: 'pass',
    check_results: checkResults,
    completed_at: '2025-06-01T10:00:00.000Z',
  })
  writeJson(join(runDir, 'scenarios', 'U', 'meta.json'), { scenario_id: 'U', attempt: 1 })
  return runDir
}

export function writeLegacyRun(sourceRoot, {
  runId = LEGACY_RUN,
  featureKey = FEATURE,
  scenarioId = 'U',
  attempt = 1,
  status = 'pass',
  aliasSame = true,
} = {}) {
  const runDir = join(featureRunsRoot(sourceRoot, featureKey), runId)
  const scenarioDir = join(runDir, 'scenarios', scenarioId)
  const attemptDir = join(scenarioDir, 'attempts', String(attempt))
  mkdirSync(attemptDir, { recursive: true })
  writeRunJson(runDir, { runKey: 'legacy-key', gitSha: 'legacy-tool-sha' })
  const result = {
    scenario_id: scenarioId,
    status,
    check_results: [{ check_id: scenarioId, status }],
    completed_at: '2026-08-21T09:00:00.000Z',
  }
  writeJson(join(attemptDir, 'result.json'), result)
  writeJson(join(scenarioDir, 'result.json'), aliasSame ? result : { ...result, status: 'fail' })
  writeJson(join(scenarioDir, 'meta.json'), {
    scenario_id: scenarioId,
    attempt,
    result_path: `scenarios/${scenarioId}/attempts/${attempt}/result.json`,
    completed_at: '2026-08-21T09:00:00.000Z',
  })
  return runDir
}

export function writeSummaryOnlyRun(sourceRoot, { runId = '20260101T000000Z-summary', featureKey = FEATURE } = {}) {
  const runDir = join(featureRunsRoot(sourceRoot, featureKey), runId)
  mkdirSync(runDir, { recursive: true })
  writeRunJson(runDir)
  writeJson(join(runDir, 'coverage_report.json'), {
    summary: { pass: 7, fail: 1, total: 8 },
  })
  return runDir
}

export function writeNamedRuns(sourceRoot, count, { featureKey = FEATURE, prefix = '20260101T000000Z-r' } = {}) {
  return Array.from({ length: count }, (_, index) => {
    const seq = String(index + 1).padStart(2, '0')
    const runId = `${prefix}${seq}`
    const runDir = join(featureRunsRoot(sourceRoot, featureKey), runId)
    mkdirSync(runDir, { recursive: true })
    writeRunJson(runDir, { runKey: runId })
    writeJson(join(runDir, 'coverage_report.json'), { summary: { pass: 1, fail: 0 } })
    return runId
  })
}

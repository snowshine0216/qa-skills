// `status --breakdown feature` (SPEC-plan-run-metrics M5): the feature totals of Cost by feature → round, from the
// same featureRounds() call as /api/functions, so both give the same numbers. A real temp store; one real process.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { loadLedger, statusCommand } from '../../lib/cli/statusCommand.mjs'
import { apiResponse } from '../../lib/ui/api.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { featureRoundRows } from '../ui/featureRoundsFixtures.mjs'

const RUN_SH = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), 'run.sh')
const AS_OF = '2026-11-30'
const apiTotals = (paths, query = '') => apiResponse('/api/functions', new URLSearchParams(query), loadLedger(paths), AS_OF)
  .body.functions.find((f) => f.id === 'new-feature-test').featureRounds.features.map(({ key, totals, pricedUsd }) => ({ key, totals, pricedUsd }))

describe('status --breakdown feature', () => {
  let root
  let paths
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-feature-rounds-'))
    paths = dataPaths(root)
    mkdirSync(paths.dir, { recursive: true })
    const store = openStore(paths.store)
    try { store.appendRows(featureRoundRows, '2026-11-26T00:00:00.000Z', { receipts: [receipt('taskmetrics')] }) } finally { store.close() }
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('prints { breakdown: [{ key, totals, pricedUsd }] } with the numbers the API gives', () => {
    const out = statusCommand(paths, ['--breakdown', 'feature', '--as-of', AS_OF])
    expect(out.exitCode).toBe(0)
    expect(out.breakdown).toEqual(apiTotals(paths))
    expect(out.breakdown.map((g) => [g.key, g.totals.usd, g.totals.planUsd, g.totals.exploreUsd, g.totals.tlaUsd])).toEqual([['BCIN-6386', 17.75, 11.25, 2.5, 1.25], ['BCIN-1140', null, null, 0, null]])
    expect(out.breakdown.map((g) => [g.key, g.totals.planGateSeconds, g.totals.runGateSeconds])).toEqual([['BCIN-6386', 60, null], ['BCIN-1140', 60, 0]])
    expect(out.breakdown.map((g) => [g.key, g.pricedUsd.usd])).toEqual([['BCIN-6386', { sum: 15.25, k: 2, n: 2 }], ['BCIN-1140', { sum: 0, k: 0, n: 1 }]])
    expect(out.results).toBeUndefined()
  })

  it('honours the filter like the API', () => {
    const out = statusCommand(paths, ['--breakdown', 'feature', '--from', '2026-11-26', '--as-of', AS_OF])
    expect(out.breakdown).toEqual(apiTotals(paths, 'from=2026-11-26'))
    expect(out.breakdown.map((g) => g.key)).toEqual(['BCIN-6386'])
  })

  it('--metric with --breakdown feature keeps the metric breakdown by feature dim', () => {
    const out = statusCommand(paths, ['--metric', 'cost.total:new-feature-test', '--breakdown', 'feature', '--as-of', AS_OF])
    expect(out.result.metricId).toBe('cost.total:new-feature-test')
    expect(out.breakdown.every((g) => Object.hasOwn(g, 'result'))).toBe(true)
  })

  it('run.sh status --breakdown feature prints the same JSON as a real process', () => {
    const out = spawnSync('bash', [RUN_SH, 'status', '--breakdown', 'feature', '--as-of', AS_OF], { env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    expect(out.status).toBe(0)
    expect(JSON.parse(out.stdout).breakdown).toEqual(apiTotals(paths))
  }, BASH_TIMEOUT_MS + 10_000)
})

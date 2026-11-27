// `status --breakdown defect-stage` (SPEC-verify-metrics verify-view): the Defect verify per-stage table and the
// batch overhead, from the same defectVerify() call as /api/functions, so both give the same numbers.
// A real temp store; one real process.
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
import { taskMetricRowsOnly } from '../ui/defectVerifyFixtures.mjs'

const RUN_SH = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), 'run.sh')
const AS_OF = '2026-11-30'
const apiBlock = (paths, query = '') => apiResponse('/api/functions', new URLSearchParams(query), loadLedger(paths), AS_OF)
  .body.functions.find((f) => f.id === 'defect-verify').defectVerify

describe('status --breakdown defect-stage', () => {
  let root
  let paths
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-defect-stage-'))
    paths = dataPaths(root)
    mkdirSync(paths.dir, { recursive: true })
    const store = openStore(paths.store)
    try { store.appendRows(taskMetricRowsOnly, '2026-11-27T00:00:00.000Z', { receipts: [receipt('taskmetrics')] }) } finally { store.close() }
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('prints { breakdown: stageSummary, batchOverhead } with the numbers the API gives', () => {
    const out = statusCommand(paths, ['--breakdown', 'defect-stage', '--as-of', AS_OF])
    const api = apiBlock(paths)
    expect(out.exitCode).toBe(0)
    expect(out.breakdown).toEqual(api.stageSummary)
    expect(out.batchOverhead).toEqual(api.batchOverhead)
    expect(out.breakdown.map((s) => [s.phase, s.n])).toEqual([
      ['Jira read', 4], ['Build inclusion', 4], ['Case plan', 3], ['Case verify', 3], ['Verdict', 3], ['Comment post', 3], ['Apply', 3], ['(between steps)', 3],
    ])
    expect(out.batchOverhead.runs).toHaveLength(2)
    expect(out.results).toBeUndefined()
  })

  it('honours the filter like the API', () => {
    const out = statusCommand(paths, ['--breakdown', 'defect-stage', '--from', '2026-11-25', '--as-of', AS_OF])
    expect(out.breakdown).toEqual(apiBlock(paths, 'from=2026-11-25').stageSummary)
    expect(out.breakdown.find((s) => s.phase === 'Case plan').n).toBe(1)
  })

  it('run.sh status --breakdown defect-stage prints the same JSON as a real process', () => {
    const out = spawnSync('bash', [RUN_SH, 'status', '--breakdown', 'defect-stage', '--as-of', AS_OF], { env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    expect(out.status).toBe(0)
    const printed = JSON.parse(out.stdout)
    expect(printed.breakdown).toEqual(apiBlock(paths).stageSummary)
    expect(printed.batchOverhead).toEqual(apiBlock(paths).batchOverhead)
  }, BASH_TIMEOUT_MS + 10_000)
})

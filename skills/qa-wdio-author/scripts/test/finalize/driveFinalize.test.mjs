import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { driveFinalize } from '../../lib/finalize/driveFinalize.mjs'
import { defaultRun, saveState } from '../../lib/pipeline/runState.mjs'
import { authorClosed } from '../local-run/fixtures/pipeline.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'

const { sqlView, synthetic } = localRunSuites()

function stampStatuses(task, statuses) {
  return {
    ...task,
    stages: Object.fromEntries(
      Object.entries(task.stages).map(([name, stage]) => [
        name,
        statuses[name] ? { ...stage, status: statuses[name] } : stage,
      ]),
    ),
  }
}

describe('driveFinalize', () => {
  let root
  let runDir

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-finalize-'))
    runDir = join(root, 'unmanaged-run')
    mkdirSync(runDir, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  async function plant({ suite, feature, statuses = {}, finalizedAt = null } = {}) {
    const planted = await authorClosed({
      runDir,
      feature,
      contract: suite.contract,
      envUrl: suite.baseUrl,
      automationUser: suite.username,
    })
    const task = stampStatuses(planted.task, statuses)
    const run = { ...defaultRun(feature), finalized_at: finalizedAt }
    await saveState(runDir, { task, run })
    return { task, run }
  }

  function finalizeOf({ task, run, runId }) {
    return driveFinalize({ runDir, runId, task, run, mainRoot: root })
  }

  function assertRefused(result, task, run) {
    expect(result.task).toBe(task)
    expect(result.run).toBe(run)
    expect(result.durableSkipped).toBeNull()
    expect(result.task.stages.finalize.status).toBe('pending')
    expect(result.run.finalized_at).toBeNull()
    expect(existsSync(join(runDir, 'run_report.json'))).toBe(false)
  }

  it.each([['failed'], ['pending']])(
    'does not finalize when local_run is %s',
    async (localStatus) => {
      const { task, run } = await plant({
        suite: sqlView,
        feature: 'BCIN-9122',
        statuses: { local_run: localStatus, ci_run: 'pending' },
      })
      assertRefused(await finalizeOf({ task, run, runId: 'BCIN-9122' }), task, run)
    },
  )

  it('does not finalize when ci_run failed', async () => {
    const { task, run } = await plant({
      suite: sqlView,
      feature: 'BCIN-9122',
      statuses: { local_run: 'completed', ci_run: 'failed' },
    })
    assertRefused(await finalizeOf({ task, run, runId: 'BCIN-9122' }), task, run)
  })

  it.each([
    ['SQL View', sqlView, 'BCIN-9122'],
    ['synthetic', synthetic, 'FEAT-SYN'],
  ])('finalizes dynamic green for %s', async (_label, suite, feature) => {
    expect(sqlView.base).not.toBe(synthetic.base)
    expect(sqlView.head).not.toBe(synthetic.head)
    expect(sqlView.configPath).not.toBe(synthetic.configPath)
    const { task, run } = await plant({
      suite,
      feature,
      statuses: { local_run: 'completed', ci_run: 'completed' },
    })
    const result = await finalizeOf({ task, run, runId: feature })
    expect(result.task.stages.finalize.status).toBe('completed')
    expect(result.run.finalized_at).toBeTruthy()
    expect(existsSync(join(runDir, 'run_report.json'))).toBe(true)
    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.run.finalized_at).toBeTruthy()
    expect(report.stages).toHaveLength(11)
    expect(report.stages.map((row) => row.stage)).toContain('analyze')
    expect(report.stages.find((row) => row.stage === 'finalize')?.outcome).toBe('closed')
    expect(result.durableSkipped).toBeTruthy()
    expect(existsSync(join(root, 'runs', 'qa-wdio-author'))).toBe(false)
  })

  it('is idempotent when finalize already completed', async () => {
    const { task, run } = await plant({
      suite: sqlView,
      feature: 'BCIN-9122',
      statuses: { finalize: 'completed' },
      finalizedAt: '2026-08-24T00:00:00.000Z',
    })
    const result = await finalizeOf({ task, run, runId: 'BCIN-9122' })
    expect(result.task).toBe(task)
    expect(result.run).toBe(run)
    expect(existsSync(join(runDir, 'run_report.json'))).toBe(false)
  })
})

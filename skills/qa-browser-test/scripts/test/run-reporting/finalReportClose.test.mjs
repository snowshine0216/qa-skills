// closeReportedRun (S5.3) — the final_report stage's close seam: derived usage, then the
// best-effort campaign rollup carrying the IN-MEMORY completed state (XS-1), then the
// shared-session close. The rollup must see `completed`/`finalized_at` although disk still
// says in_progress, because the dispatcher persists only after the handler returns.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeReportedRun } from '../../lib/run-reporting/finalReportClose.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const RUN_ID = '20260917T050000Z-eeeeeeee'
const cleanups = []
afterEach(() => {
  while (cleanups.length > 0) rmSync(cleanups.pop(), { recursive: true, force: true })
  vi.restoreAllMocks()
  delete process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE
})

function seedRun(runDir) {
  mkdirSync(runDir, { recursive: true })
  const task = defaultTask('FR-CLOSE', join(runDir, 'plan.md'), null, {})
  task.scenarios = [{ id: 'scenario-01--Library-Report--authoring', title: null, status: 'pass' }]
  task.stages.final_report.status = 'in_progress'
  const run = { ...defaultRun('FR-CLOSE'), started_at: '2026-09-17T05:00:00.000Z', pw_session_closed_at: '2026-09-17T05:30:00.000Z' }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
  return { task, run }
}

describe('closeReportedRun', () => {
  it('writes the campaign rollup at the feature root from the in-memory completed state, then returns the closed state', async () => {
    process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE = '1'
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s5-close-'))
    cleanups.push(tmp)
    const featureRoot = join(tmp, 'FR-CLOSE')
    const runDir = join(featureRoot, 'runs', RUN_ID)
    const { task, run } = seedRun(runDir)
    const completed = {
      task: { ...task, status: 'completed', stages: { ...task.stages, final_report: { ...task.stages.final_report, status: 'completed' } } },
      run: { ...run, finalized_at: '2026-09-17T05:40:00.000Z' },
    }

    const returned = await closeReportedRun({ taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), ...completed }, { runDir })

    expect(returned.task.status).toBe('completed')
    expect(returned.run.pw_session_closed_at).toBe('2026-09-17T05:30:00.000Z')
    const model = JSON.parse(readFileSync(join(featureRoot, 'campaign_report.json'), 'utf8'))
    expect(model.feature_key).toBe('FR-CLOSE')
    expect(model.runs).toEqual([expect.objectContaining({
      run_id: RUN_ID, task_status: 'completed', finalized_at: '2026-09-17T05:40:00.000Z', invalidation: expect.objectContaining({ state: 'active' }),
    })])
    expect(readFileSync(join(featureRoot, 'campaign_report.md'), 'utf8')).toContain(`| ${RUN_ID} | 2026-09-17T05:00:00.000Z | 2026-09-17T05:40:00.000Z | completed |`)
    // Disk still says in_progress: the seam did not persist state — the dispatcher does.
    const onDisk = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(onDisk.status).toBe('pending')
    expect(onDisk.stages.final_report.status).toBe('in_progress')
  })

  it('never fails the close when the run dir is not under runs/', async () => {
    process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE = '1'
    const runDir = mkdtempSync(join(tmpdir(), 'qbt-s5-close-loose-'))
    cleanups.push(runDir)
    const { task, run } = seedRun(runDir)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const returned = await closeReportedRun({ task, run }, { runDir })
    expect(returned.run).toBe(run)
    expect(warn).not.toHaveBeenCalled()
    expect(existsSync(join(runDir, '..', 'campaign_report.md'))).toBe(false)
  })
})

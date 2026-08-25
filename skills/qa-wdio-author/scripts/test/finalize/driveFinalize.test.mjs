import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { driveFinalize } from '../../lib/finalize/driveFinalize.mjs'
import { defaultRun, defaultTask, saveState } from '../../lib/pipeline/runState.mjs'

describe('driveFinalize', () => {
  let root
  let runDir

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-finalize-'))
    runDir = join(root, 'unmanaged-run')
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('writes run_report.json, stamps finalized_at, and reports durable skip when unmanaged', async () => {
    const task = defaultTask('BCED-5250')
    const run = { ...defaultRun('BCED-5250'), finalized_at: null }
    await saveState(runDir, { task, run })
    const result = await driveFinalize({
      runDir,
      runId: 'unmanaged-run',
      task,
      run,
      mainRoot: root,
    })
    expect(result.task.stages.finalize.status).toBe('completed')
    expect(result.run.finalized_at).toBeTruthy()
    expect(existsSync(join(runDir, 'run_report.json'))).toBe(true)
    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.run.finalized_at).toBeTruthy()
    expect(report.stages.find((row) => row.stage === 'finalize')?.outcome).toBe('closed')
    expect(result.durableSkipped).toBeTruthy()
    expect(existsSync(join(root, 'runs', 'qa-wdio-author'))).toBe(false)
  })

  it('is idempotent when finalize already completed', async () => {
    const base = defaultTask('BCED-5250')
    const task = {
      ...base,
      stages: { ...base.stages, finalize: { ...base.stages.finalize, status: 'completed' } },
    }
    const run = { ...defaultRun('BCED-5250'), finalized_at: '2026-08-24T00:00:00.000Z' }
    const result = await driveFinalize({
      runDir, runId: 'done', task, run, mainRoot: root,
    })
    expect(result.task).toBe(task)
    expect(existsSync(join(runDir, 'run_report.json'))).toBe(false)
  })
})

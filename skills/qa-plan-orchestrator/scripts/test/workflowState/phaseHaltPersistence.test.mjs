import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clearPhaseHalt, persistPhaseHalt } from '../../lib/workflowState/phaseHaltPersistence.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

const dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function fixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'phase-halt-'))
  dirs.push(runDir)
  return {
    runDir,
    state: {
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
      task: { feature_id: 'BCIN-1', overall_status: 'in_progress', current_phase: 'phase_6_quality_refactor' },
      run: { run_id: 'r1', blocking_issues: [] },
    },
  }
}

describe('persistPhaseHalt', () => {
  it('writes explanation, failed step, terminal task state, and blocking issue before returning', async () => {
    const { runDir, state } = fixture()
    const result = await persistPhaseHalt({
      featureId: 'BCIN-1', runDir, phaseId: 'phase7', state,
      error: new Error('promotion refused'),
      blockingIssues: ['P1 File/FTP equivalence is unresolved'],
      feedback: 'Keep both routes executable.',
    })
    expect(result.persisted).toBe(true)
    expect(readFileSync(result.haltPath, 'utf8')).toMatch(/promotion refused[\s\S]*Keep both routes executable/)
    expect(JSON.parse(readFileSync(state.taskPath, 'utf8'))).toMatchObject({
      current_phase: 'phase_7_finalization', overall_status: 'blocked',
      terminal: { status: 'blocked', phase_id: 'phase7' },
    })
    expect(JSON.parse(readFileSync(state.runPath, 'utf8')).blocking_issues).toEqual([
      expect.objectContaining({ phase_id: 'phase7', message: 'P1 File/FTP equivalence is unresolved' }),
    ])
    expect(readFileSync(join(runDir, 'trace.jsonl'), 'utf8')).toMatch(/phase_halt.*failed/)
  })

  it('never persists an OrchestratorSpawnSignal as a halt', async () => {
    const { runDir, state } = fixture()
    const result = await persistPhaseHalt({
      featureId: 'BCIN-1', runDir, phaseId: 'phase2_5', state,
      error: new OrchestratorSpawnSignal('/tmp/manifest.json'),
    })
    expect(result).toEqual({ persisted: false, haltPath: null })
    expect(existsSync(join(runDir, 'halt_phase2_5.md'))).toBe(false)
    expect(existsSync(state.taskPath)).toBe(false)
  })

  it('does not clear blocked status or terminal state owned by another phase', () => {
    const { state } = fixture()
    state.task.terminal = { status: 'blocked', phase_id: 'phase7', reason: 'promotion refused' }
    state.task.overall_status = 'blocked'
    state.run.blocking_issues = [{ phase_id: 'phase7', message: 'promotion refused' }]
    clearPhaseHalt({ phaseId: 'phase0_5', state })
    expect(state.task).toMatchObject({
      overall_status: 'blocked', terminal: { phase_id: 'phase7' },
    })
    expect(state.run.blocking_issues).toEqual([{ phase_id: 'phase7', message: 'promotion refused' }])
  })
})

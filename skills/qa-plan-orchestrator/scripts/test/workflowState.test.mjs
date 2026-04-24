import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  syncTaskDraftState,
  defaultTask,
  defaultRun,
  appendAdvisory,
  saveState,
} from '../lib/workflowState.mjs'

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeTempRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'workflowState-test-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  mkdirSync(join(dir, 'context'), { recursive: true })
  return dir
}

function writeDraftFile(runDir, phaseId, round) {
  const name = `qa_plan_${phaseId}_r${round}.md`
  writeFileSync(join(runDir, 'drafts', name), `# Draft ${phaseId} r${round}`)
  return join('drafts', name)
}

async function withEnv(overrides, fn) {
  const previous = {
    EVAL_FIXTURE_MODE: process.env.EVAL_FIXTURE_MODE,
    EVAL_EXCLUDE_ISSUE_TYPES: process.env.EVAL_EXCLUDE_ISSUE_TYPES,
  }

  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }

  try {
    await fn()
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// syncTaskDraftState — Gap #3: rerun_active_for_phase guard
// ─────────────────────────────────────────────────────────────────────────────

describe('syncTaskDraftState — rerun guard (Gap #3)', () => {
  let runDir

  beforeEach(() => { runDir = makeTempRunDir() })
  afterEach(() => { try { rmSync(runDir, { recursive: true, force: true }) } catch { /* ignore */ } })

  it('preserves task.phase5a_round when rerun_active_for_phase === "phase5a" (no inflation)', async () => {
    // Filesystem has r5; task has round = 3 (orchestrator-set for active rerun)
    // Without the guard, Math.max(3, 5) = 5 would inflate the counter.
    // With the guard, it stays at 3.
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: 'phase5a',
    }
    await syncTaskDraftState(task, runDir)
    // Should NOT inflate to max(3, 5) = 5 — stays at 3 because it's the active rerun phase
    expect(task.phase5a_round).toBe(3)
  })

  it('elevates task.phase5a_round when NOT rerun (REGRESSION — IRON RULE)', async () => {
    // Filesystem has r5; task has round = 3 and no rerun active
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: '',
    }
    await syncTaskDraftState(task, runDir)
    // Normal max-elevation should apply: max(3, 5) = 5
    expect(task.phase5a_round).toBe(5)
  })

  it('does NOT update latest_draft_path during rerun for latestPhase', async () => {
    // Filesystem has r5; task latest_draft_path is r4 and rerun is active for phase5a
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 4,
      latest_draft_phase: 'phase5a',
      latest_draft_path: 'drafts/qa_plan_phase5a_r4.md',
      rerun_active_for_phase: 'phase5a',
    }
    await syncTaskDraftState(task, runDir)
    // latest_draft_path should NOT be updated to r5 during rerun
    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase5a_r4.md')
  })

  it('adopts filesystem latest_draft_path when not rerun (REGRESSION — IRON RULE)', async () => {
    // Filesystem has r5; task latest_draft_path is r4 and no rerun active
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 4,
      latest_draft_phase: 'phase5a',
      latest_draft_path: join(runDir, 'drafts', 'qa_plan_phase5a_r4.md'),
      rerun_active_for_phase: '',
    }
    await syncTaskDraftState(task, runDir)
    // latest_draft_path SHOULD be updated to r5 for normal resume
    expect(task.latest_draft_path).toBe(join('drafts', 'qa_plan_phase5a_r5.md'))
  })

  it('adopts filesystem value on initial run when task[key] is undefined', async () => {
    writeDraftFile(runDir, 'phase5a', 2)
    const task = { ...defaultTask('FEAT-1', 'run-1') }
    // phase5a_round starts at 0 from defaultTask
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_round).toBe(2)
  })

  it('still elevates phase5a_round when rerun is active for a DIFFERENT phase (phase5b)', async () => {
    // Guard is narrow: only the active rerun phase is protected.
    // phase5a should still receive normal max-elevation when rerun_active_for_phase === 'phase5b'.
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: 'phase5b', // rerun is for 5b, NOT 5a
    }
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_round).toBe(5)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// appendAdvisory — ARCH-3
// ─────────────────────────────────────────────────────────────────────────────

describe('appendAdvisory — ARCH-3', () => {
  it('appends an advisory to run.advisories', () => {
    const run = defaultRun('run-1')
    appendAdvisory(run, 'phase6', 'phase6 e2e minimum', 'Missing error-recovery journey type')
    expect(run.advisories).toHaveLength(1)
    expect(run.advisories[0].phaseId).toBe('phase6')
    expect(run.advisories[0].validator).toBe('phase6 e2e minimum')
    expect(run.advisories[0].message).toContain('error-recovery')
    expect(typeof run.advisories[0].ts).toBe('string')
  })

  it('caps advisories at 100 entries', () => {
    const run = defaultRun('run-1')
    for (let i = 0; i < 110; i++) {
      appendAdvisory(run, 'phase6', 'validator', `Advisory ${i}`)
    }
    expect(run.advisories).toHaveLength(100)
  })

  it('initializes advisories array if missing from run object', () => {
    const run = { ...defaultRun('run-1') }
    delete run.advisories
    appendAdvisory(run, 'phase5a', 'validator', 'test')
    expect(Array.isArray(run.advisories)).toBe(true)
    expect(run.advisories).toHaveLength(1)
  })

  it('defaultRun includes advisories: []', () => {
    const run = defaultRun('run-1')
    expect(Array.isArray(run.advisories)).toBe(true)
    expect(run.advisories).toHaveLength(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// defaultTask — Gap #3: rerun_active_for_phase field
// ─────────────────────────────────────────────────────────────────────────────

describe('defaultTask — rerun_active_for_phase field (Gap #3)', () => {
  it('includes rerun_active_for_phase with empty string as default', () => {
    const task = defaultTask('FEAT-1', 'run-1')
    expect(task).toHaveProperty('rerun_active_for_phase')
    expect(task.rerun_active_for_phase).toBe('')
  })
})

describe('saveState — eval fixture provenance', () => {
  let runDir

  beforeEach(() => { runDir = makeTempRunDir() })
  afterEach(() => { try { rmSync(runDir, { recursive: true, force: true }) } catch { /* ignore */ } })

  it('persists default eval fixture provenance and defensive run arrays', async () => {
    const task = defaultTask('FEAT-1', 'run-1')
    const run = { ...defaultRun('run-1') }
    delete run.blocking_issues
    delete run.advisories
    delete run.bypass_audit_log
    delete run.eval_fixture_provenance

    await withEnv({
      EVAL_FIXTURE_MODE: undefined,
      EVAL_EXCLUDE_ISSUE_TYPES: undefined,
    }, async () => {
      await saveState({
        taskPath: join(runDir, 'task.json'),
        runPath: join(runDir, 'run.json'),
        task,
        run,
      })
    })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(savedRun.blocking_issues).toEqual([])
    expect(savedRun.advisories).toEqual([])
    expect(savedRun.bypass_audit_log).toEqual([])
    expect(savedRun.eval_fixture_provenance).toEqual({
      eval_fixture_mode: false,
      excluded_issue_types: [],
      supporting_issue_policy: 'context_only_no_defect_analysis',
    })
  })

  it('persists effective eval fixture provenance from env and task policy', async () => {
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      supporting_issue_policy: 'fixture_only_with_custom_policy',
    }
    const run = defaultRun('run-1')

    await withEnv({
      EVAL_FIXTURE_MODE: '1',
      EVAL_EXCLUDE_ISSUE_TYPES: undefined,
    }, async () => {
      await saveState({
        taskPath: join(runDir, 'task.json'),
        runPath: join(runDir, 'run.json'),
        task,
        run,
      })
    })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(savedRun.eval_fixture_provenance).toEqual({
      eval_fixture_mode: true,
      excluded_issue_types: ['Defect'],
      supporting_issue_policy: 'fixture_only_with_custom_policy',
    })
  })

  it('preserves prior eval fixture provenance when later saves run without env', async () => {
    const task = defaultTask('FEAT-1', 'run-1')
    const run = {
      ...defaultRun('run-1'),
      eval_fixture_provenance: {
        eval_fixture_mode: true,
        excluded_issue_types: ['Defect'],
        supporting_issue_policy: 'context_only_no_defect_analysis',
      },
    }

    await withEnv({
      EVAL_FIXTURE_MODE: undefined,
      EVAL_EXCLUDE_ISSUE_TYPES: undefined,
    }, async () => {
      await saveState({
        taskPath: join(runDir, 'task.json'),
        runPath: join(runDir, 'run.json'),
        task,
        run,
      })
    })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(savedRun.eval_fixture_provenance).toEqual({
      eval_fixture_mode: true,
      excluded_issue_types: ['Defect'],
      supporting_issue_policy: 'context_only_no_defect_analysis',
    })
  })

  it('persists custom excluded issue types from env when explicitly configured', async () => {
    const task = defaultTask('FEAT-1', 'run-1')
    const run = defaultRun('run-1')

    await withEnv({
      EVAL_FIXTURE_MODE: '1',
      EVAL_EXCLUDE_ISSUE_TYPES: 'Defect, Spike',
    }, async () => {
      await saveState({
        taskPath: join(runDir, 'task.json'),
        runPath: join(runDir, 'run.json'),
        task,
        run,
      })
    })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(savedRun.eval_fixture_provenance).toEqual({
      eval_fixture_mode: true,
      excluded_issue_types: ['Defect', 'Spike'],
      supporting_issue_policy: 'context_only_no_defect_analysis',
    })
  })
})

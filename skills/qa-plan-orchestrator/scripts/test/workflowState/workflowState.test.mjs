import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  defaultTask,
  defaultRun,
  appendAdvisory,
  appendBypassAuditLog,
  applyFigmaUrlSeed,
  createInitialTaskState,
} from '../../lib/workflowState/workflowStateDefaults.mjs'
import { syncTaskDraftState, classifyReportState, updateLatestDraftMetadata } from '../../lib/workflowState/draftDiscovery.mjs'
import { saveState } from '../../lib/workflowState/runStateIO.mjs'
import { getNextPhaseRound } from '../../lib/workflowState/phaseOrder.mjs'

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

  it('preserves both phase5a_round and phase5a_disk_round when rerun_active_for_phase === "phase5a"', async () => {
    // Rerun guard preserves the orchestrator-set state for the active rerun phase.
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: 'phase5a',
    }
    await syncTaskDraftState(task, runDir)
    // phase5a_round is never written by sync (always preserved); disk_round is preserved by the rerun guard.
    expect(task.phase5a_round).toBe(3)
    expect(task.phase5a_disk_round).toBe(0) // default — guard skipped the write
  })

  it('elevates task.phase5a_disk_round when NOT rerun; leaves phase5a_round untouched', async () => {
    // Filesystem has r5; task has round = 3 (validated count, set by updateLatestDraftMetadata).
    // After the resume-loop fix, sync writes to disk_round, never touches phase5a_round.
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: '',
    }
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_disk_round).toBe(5)
    expect(task.phase5a_round).toBe(3) // unchanged — validated count not touched by sync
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

  it('adopts filesystem disk_round on initial run; phase5a_round stays at default 0', async () => {
    writeDraftFile(runDir, 'phase5a', 2)
    const task = { ...defaultTask('FEAT-1', 'run-1') }
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_disk_round).toBe(2)
    expect(task.phase5a_round).toBe(0) // unchanged from default
  })

  it('still elevates phase5a_disk_round when rerun is active for a DIFFERENT phase (phase5b)', async () => {
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: 'phase5b', // rerun is for 5b, NOT 5a
    }
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_disk_round).toBe(5)
    expect(task.phase5a_round).toBe(3) // unchanged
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

// ─────────────────────────────────────────────────────────────────────────────
// saveState — atomic write path (P0-2 adversarial-review fix)
// ─────────────────────────────────────────────────────────────────────────────
// A crash mid-write of a plain writeFile truncates task.json/run.json in place;
// every subsequent loadState throws on the truncated JSON (readJson only swallows
// ENOENT, not a parse error), permanently bricking the run. A real SIGKILL
// mid-write is not practically simulable from a test, so this is pinned two ways:
// (1) a source-pin that saveState's body actually calls writeJsonAtomic (the
// same temp-file+fsync+rename helper runPhase2_5.mjs already uses), never the
// bare writeJson, for both taskPath and runPath; and (2) a behavioral check that
// a completed save leaves no stray atomic-writer temp file behind and produces
// valid, re-readable JSON — consistent with the atomic path having actually run.

describe('saveState — atomic write path (P0-2)', () => {
  let runDir

  beforeEach(() => { runDir = makeTempRunDir() })
  afterEach(() => { try { rmSync(runDir, { recursive: true, force: true }) } catch { /* ignore */ } })

  it('source-pins saveState to write taskPath/runPath via writeJsonAtomic, not the bare writeJson', () => {
    // saveState's implementation lives in runStateIO.mjs (Batch 4 extraction); workflowState.mjs
    // re-exports it unchanged as a compatibility facade.
    const src = readFileSync(fileURLToPath(new URL('../../lib/workflowState/runStateIO.mjs', import.meta.url)), 'utf8')
    const fnMatch = src.match(/export async function saveState\([^)]*\)\s*{\n([\s\S]*?)\n}/)
    expect(fnMatch, 'saveState function body not found in runStateIO.mjs').toBeTruthy()
    const body = fnMatch[1]
    expect(body).toMatch(/writeJsonAtomic\(taskPath, task\)/)
    expect(body).toMatch(/writeJsonAtomic\(runPath, run\)/)
    // Bare writeJson(taskPath / writeJson(runPath (no "Atomic" between name and paren)
    // must NOT appear — that's the plain-writeFile writer this fix removed.
    expect(body).not.toMatch(/writeJson\(taskPath/)
    expect(body).not.toMatch(/writeJson\(runPath/)
  })

  it('leaves no atomic-writer temp file behind and produces valid, re-readable JSON for both task.json and run.json', async () => {
    const task = defaultTask('FEAT-2', 'run-2')
    const run = defaultRun('run-2')

    await saveState({
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
      task,
      run,
    })

    const entries = readdirSync(runDir)
    expect(entries.some((f) => f.endsWith('.tmp'))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).feature_id).toBe('FEAT-2')
    expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).run_key).toBe('run-2')
  })

  it('a second save overwrites cleanly via atomic rename — no corruption, no leftover temp files', async () => {
    const taskPath = join(runDir, 'task.json')
    const runPath = join(runDir, 'run.json')
    const task1 = defaultTask('FEAT-3', 'run-3')
    const run1 = defaultRun('run-3')
    await saveState({ taskPath, runPath, task: task1, run: run1 })

    const task2 = { ...defaultTask('FEAT-3', 'run-3'), current_phase: 'phase3' }
    const run2 = { ...defaultRun('run-3'), data_fetched_at: '2026-01-01T00:00:00.000Z' }
    await saveState({ taskPath, runPath, task: task2, run: run2 })

    const entries = readdirSync(runDir)
    expect(entries.some((f) => f.endsWith('.tmp'))).toBe(false)
    expect(JSON.parse(readFileSync(taskPath, 'utf8')).current_phase).toBe('phase3')
    expect(JSON.parse(readFileSync(runPath, 'utf8')).data_fetched_at).toBe('2026-01-01T00:00:00.000Z')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// classifyReportState — all 4 branches
// ─────────────────────────────────────────────────────────────────────────────

describe('classifyReportState', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'classify-report-state-'))
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    mkdirSync(join(runDir, 'context'), { recursive: true })
  })

  afterEach(() => { try { rmSync(runDir, { recursive: true, force: true }) } catch { /* ignore */ } })

  it('returns FINAL_EXISTS when qa_plan_final.md is present', async () => {
    writeFileSync(join(runDir, 'qa_plan_final.md'), '# Final plan', 'utf8')
    expect(await classifyReportState(runDir)).toBe('FINAL_EXISTS')
  })

  it('returns DRAFT_EXISTS when a phase draft file exists in drafts/', async () => {
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase3_r1.md'), '# Phase 3 draft', 'utf8')
    expect(await classifyReportState(runDir)).toBe('DRAFT_EXISTS')
  })

  it('returns DRAFT_EXISTS for versioned draft pattern qa_plan_v1.md', async () => {
    writeFileSync(join(runDir, 'drafts', 'qa_plan_v1.md'), '# Versioned draft', 'utf8')
    expect(await classifyReportState(runDir)).toBe('DRAFT_EXISTS')
  })

  it('returns CONTEXT_ONLY when context has files but no draft exists', async () => {
    writeFileSync(join(runDir, 'context', 'jira_issue.json'), '{}', 'utf8')
    expect(await classifyReportState(runDir)).toBe('CONTEXT_ONLY')
  })

  it('returns FRESH when runDir is empty (no final, no drafts, no context files)', async () => {
    expect(await classifyReportState(runDir)).toBe('FRESH')
  })

  // Defect C: a phase4.5 draft is a real draft and must be visible to recovery.
  it('returns DRAFT_EXISTS when only a phase4_5 draft exists', async () => {
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), '# Phase 4.5 draft', 'utf8')
    expect(await classifyReportState(runDir)).toBe('DRAFT_EXISTS')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Defect C — phase4_5 drafts are visible to draft-discovery + recovery
// ─────────────────────────────────────────────────────────────────────────────

describe('updateLatestDraftMetadata — phase4_5 (Defect C)', () => {
  it('records phase4_5 round + latest_draft_phase from a phase4_5 draft name', () => {
    const task = {}
    updateLatestDraftMetadata(task, join('drafts', 'qa_plan_phase4_5_r2.md'))
    expect(task.latest_draft_phase).toBe('phase4_5')
    expect(task.phase4_5_round).toBe(2)
    expect(task.latest_draft_path).toBe(join('drafts', 'qa_plan_phase4_5_r2.md'))
  })
})

describe('syncTaskDraftState — phase4_5 recovery (Defect C)', () => {
  let runDir
  beforeEach(() => { runDir = makeTempRunDir() })
  afterEach(() => { try { rmSync(runDir, { recursive: true, force: true }) } catch { /* ignore */ } })

  it('recovers a phase4_5 draft (newer than phase4b) when task.json has no latest_draft_path', async () => {
    // Simulate a lost task.json: phase4b and the newer phase4_5 draft both on disk.
    writeDraftFile(runDir, 'phase4b', 1)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), '# Phase 4.5 draft', 'utf8')
    const task = {}
    await syncTaskDraftState(task, runDir)
    expect(task.latest_draft_phase).toBe('phase4_5')
    expect(task.latest_draft_path).toBe(join('drafts', 'qa_plan_phase4_5_r1.md'))
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// appendBypassAuditLog — init and cap
// ─────────────────────────────────────────────────────────────────────────────

describe('appendBypassAuditLog', () => {
  it('initializes bypass_audit_log array when absent and appends the entry', () => {
    const run = {}
    appendBypassAuditLog(run, 'phase3', 'finding-1', 'reviewer-A', 'confirmed false positive')
    expect(Array.isArray(run.bypass_audit_log)).toBe(true)
    expect(run.bypass_audit_log).toHaveLength(1)
    expect(run.bypass_audit_log[0]).toMatchObject({
      phase_id: 'phase3',
      finding_id: 'finding-1',
      reviewer_id: 'reviewer-A',
      reason: 'confirmed false positive',
    })
    expect(typeof run.bypass_audit_log[0].timestamp).toBe('string')
  })

  it('does not append when bypass_audit_log is already at 50 entries', () => {
    const run = { bypass_audit_log: Array.from({ length: 50 }, (_, i) => ({ phase_id: 'p', finding_id: `f${i}` })) }
    appendBypassAuditLog(run, 'phase6', 'finding-51', 'reviewer-B', 'should not appear')
    expect(run.bypass_audit_log).toHaveLength(50)
  })

  it('appends up to but not beyond 50 entries', () => {
    const run = { bypass_audit_log: Array.from({ length: 49 }, (_, i) => ({ phase_id: 'p', finding_id: `f${i}` })) }
    appendBypassAuditLog(run, 'phase6', 'finding-50', 'reviewer-C', 'last allowed')
    expect(run.bypass_audit_log).toHaveLength(50)
    appendBypassAuditLog(run, 'phase6', 'finding-51', 'reviewer-C', 'over cap')
    expect(run.bypass_audit_log).toHaveLength(50)
  })
})

describe('getNextPhaseRound — round-counter invariant', () => {
  it('returns 1 when both round and disk_round are 0', () => {
    const task = { phase4a_round: 0, phase4a_disk_round: 0 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(1)
  })

  it('returns disk_round when disk_round > round (unvalidated draft on disk)', () => {
    const task = { phase4a_round: 0, phase4a_disk_round: 1 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(1)
  })

  it('returns round + 1 when disk_round equals round (need to spawn next)', () => {
    const task = { phase4a_round: 1, phase4a_disk_round: 1 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(2)
  })

  it('returns round + 1 when disk_round < round (legacy/edge: trust validated)', () => {
    const task = { phase4a_round: 1, phase4a_disk_round: 0 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(2)
  })

  it('treats missing fields as 0 (returns 1 for empty task)', () => {
    expect(getNextPhaseRound({}, 'phase4a')).toBe(1)
  })
})

describe('defaultTask — disk_round fields', () => {
  it('initializes phaseX_disk_round to 0 for every round-tracked phase', () => {
    const task = defaultTask('FEAT-1', 'run-1')
    expect(task.phase4a_disk_round).toBe(0)
    expect(task.phase4b_disk_round).toBe(0)
    expect(task.phase5a_disk_round).toBe(0)
    expect(task.phase5b_disk_round).toBe(0)
    expect(task.phase6_disk_round).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// defaultTask — new metadata fields (Task 1)
// ─────────────────────────────────────────────────────────────────────────────

describe('defaultTask — new metadata fields', () => {
  it('initialises seed_figma_url, feature_summary, confluence_page_title to null', () => {
    const task = defaultTask('BCDA-9155', 'run-1')
    expect(task.seed_figma_url).toBeNull()
    expect(task.feature_summary).toBeNull()
    expect(task.confluence_page_title).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// applyFigmaUrlSeed
// ─────────────────────────────────────────────────────────────────────────────

describe('applyFigmaUrlSeed', () => {
  it('returns a new task object with seed_figma_url set when url is non-empty', () => {
    const task = createInitialTaskState('BCDA-9155')
    const result = applyFigmaUrlSeed(task, 'https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx')
    expect(result.seed_figma_url).toBe('https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx')
    expect(task.seed_figma_url).toBeNull() // immutability
  })

  it('returns input unchanged when url is empty or whitespace', () => {
    const task = createInitialTaskState('BCDA-9155')
    expect(applyFigmaUrlSeed(task, '').seed_figma_url).toBeNull()
    expect(applyFigmaUrlSeed(task, '   ').seed_figma_url).toBeNull()
  })

  it('does not overwrite an already-set seed_figma_url (idempotent on resume)', () => {
    const seeded = applyFigmaUrlSeed(createInitialTaskState('BCDA-9155'), 'https://www.figma.com/design/abc')
    const result = applyFigmaUrlSeed(seeded, 'https://www.figma.com/design/different')
    expect(result.seed_figma_url).toBe('https://www.figma.com/design/abc')
  })
})

import { describe, it, expect, afterEach, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runPhase2_5 } from '../lib/runPhase2_5.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(TEST_DIR, '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

function seedRun(dir, featureId, task) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: 'phase_2_artifact_index', ...task }))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({}))
}

describe('runPhase2_5 HALT_ROUTING_UNCONFIRMED wiring (criteria 15/17)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('exits 5 and prints the halt block for a T3 parity-looking feature with no map entry', () => {
    dir = mkdtempSync(join(tmpdir(), 'p25-'))
    const featureId = 'BCIN-9999'
    seedRun(dir, featureId, { feature_summary: 'Advanced feature', jira_labels: [] })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'This is web parity of the Developer Report Editor sorting.')
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', featureId, dir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'stub', FQPO_CANONICAL_SKILL_ROOT: '' },
    })
    expect(res.stdout + res.stderr).toContain('HALT_ROUTING_UNCONFIRMED')
    expect(res.status).toBe(5)
  })

  it('does NOT halt when --feature-type resolves T0 (FQPO_FEATURE_TYPE set)', () => {
    dir = mkdtempSync(join(tmpdir(), 'p25b-'))
    const featureId = 'BCIN-9999'
    seedRun(dir, featureId, { feature_summary: 'Advanced feature', jira_labels: [] })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'This is web parity of the Developer Report Editor sorting.')
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', featureId, dir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'stub', FQPO_FEATURE_TYPE: 'parity of Developer' },
    })
    expect(res.stdout + res.stderr).not.toContain('HALT_ROUTING_UNCONFIRMED')
    expect(res.status).not.toBe(5)
  })
})

// Fix round 1, Finding 8: task.return_to_phase='phase2_5' bypasses the
// PHASE_ALREADY_COMPLETE short-circuit so a re-entry via --refine can regen a
// PREVIOUSLY-FINALIZED plan's spine — but the G4 gate below that short-circuit
// ran unconditionally, so a still-T3-unconfirmed-with-parity-signal routing
// (e.g. the map was never populated) would HALT (exit 5) a plan that is
// already done elsewhere in the pipeline. Re-entering via refine on a
// finalized plan must degrade to a loud warning instead of a hard halt.
describe('runPhase2_5 G4 bypass on refine re-entry into a finalized plan (finding 8)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('does NOT exit 5 (warns instead) when re-entering via refine (return_to_phase=phase2_5) on a plan whose current_phase is already PAST the gate', () => {
    dir = mkdtempSync(join(tmpdir(), 'p25-refine-'))
    const featureId = 'BCIN-9998'
    // current_phase is phase_7_finalization — strictly PAST phase_2_5_coverage_spine
    // in PHASE_ORDER, i.e. this plan was already finalized once.
    seedRun(dir, featureId, {
      feature_summary: 'Advanced feature', jira_labels: [],
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
    })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'This is web parity of the Developer Report Editor sorting.')
    // A spine already exists (from the original run) so no fresh resolver
    // dispatch is needed — this exercises only the G4-bypass branch.
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', featureId, dir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'stub' },
    })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).not.toBe(5)
    // The rendered HALT block (a standalone line) must never print — only the
    // degraded warning may mention the string "HALT_ROUTING_UNCONFIRMED" (by
    // name, describing what it did NOT do).
    expect(res.stdout + res.stderr).not.toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(res.stdout + res.stderr).toMatch(/G4 routing-unconfirmed gate would halt.*refine re-entry into an already-finalized plan/is)
    expect(res.stdout).toContain('PHASE_2_5_COMPLETE')
  })
})

// Fix round 2, Finding 1: after the round-1 warn-and-proceed, execution still
// fell through to `task.feature_type = routing.feature_type` — a refine
// re-entry where FQPO_FEATURE_TYPE is not re-supplied and the parity-map entry
// is absent re-resolves T3/null and OVERWROTE the task's previously-confirmed
// feature_type with null + type_unconfirmed:true, spreading into the spine.
// The degrade branch must preserve the confirmed routing (never
// confirmed -> unconfirmed, never non-null legacy_reference -> null) and warn
// that the re-resolution was discarded.
describe('runPhase2_5 refine-degrade path preserves confirmed routing (round 2, finding 1)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  function readTask(runDir) {
    return JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
  }

  it('keeps the previously-confirmed feature_type/legacy_reference (never overwrites with T3/null) and warns the re-resolution was discarded', async () => {
    dir = mkdtempSync(join(tmpdir(), 'p25-preserve-'))
    const featureId = 'BCIN-9997'
    seedRun(dir, featureId, {
      feature_summary: 'Advanced feature', jira_labels: [],
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      // Previously-confirmed routing from the original (finalized) run.
      feature_type: 'parity-port', legacy_reference: 'Workstation', type_unconfirmed: false,
    })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'This is web parity of the Developer Report Editor sorting.')
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      // No FQPO_FEATURE_TYPE in env — the re-resolution is a strictly-worse T3/null.
      await runPhase2_5(featureId, dir, {})
    } finally {
      logSpy.mockRestore()
    }

    const task = readTask(dir)
    expect(task.feature_type).toBe('parity-port')
    expect(task.legacy_reference).toBe('Workstation')
    expect(task.type_unconfirmed).toBe(false)

    // The preserved routing also spreads into the spine (not the T3/null one).
    const spine = JSON.parse(readFileSync(join(dir, 'coverage_spine.json'), 'utf8'))
    expect(spine.feature_type).toBe('parity-port')
    expect(spine.legacy_reference).toBe('Workstation')

    expect(warnSpy.mock.calls.some(([msg]) => /discarded/i.test(String(msg)))).toBe(true)
    warnSpy.mockRestore()
  })

  it('still adopts the re-resolution when the task had NO previously-confirmed routing (nothing better to preserve)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'p25-preserve2-'))
    const featureId = 'BCIN-9996'
    seedRun(dir, featureId, {
      feature_summary: 'Advanced feature', jira_labels: [],
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      // Finalized as an unconfirmed T3 — there is no confirmed routing to protect.
      feature_type: null, type_unconfirmed: true,
    })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'This is web parity of the Developer Report Editor sorting.')
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await runPhase2_5(featureId, dir, {})
    } finally {
      logSpy.mockRestore()
    }

    const task = readTask(dir)
    expect(task.feature_type).toBeNull()
    expect(task.type_unconfirmed).toBe(true)
    expect(warnSpy.mock.calls.some(([msg]) => /discarded/i.test(String(msg)))).toBe(false)
    warnSpy.mockRestore()
  })
})

// Fix round 3: the round-2 preservation was applied only under g4WouldHalt —
// the identical downgrade exists OUTSIDE the parity lane. A refine re-entry
// (return_to_phase='phase2_5') of a plan with confirmed NON-parity routing
// (enhancement/net-new), no FQPO_FEATURE_TYPE re-supplied and no parity-map
// entry, re-resolves T3/null with NO halt to intercept it, and overwrote
// task.feature_type with null + type_unconfirmed:true. preserveConfirmedRouting
// must apply on EVERY rerunRequested re-entry, halt or no halt.
describe('runPhase2_5 preserves confirmed routing on every refine re-entry (round 3)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  function readTask(runDir) {
    return JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
  }

  it('keeps a confirmed NON-parity feature_type (no halt fires) instead of adopting the T3/null re-resolution, and warns it was discarded', async () => {
    dir = mkdtempSync(join(tmpdir(), 'p25-nonparity-'))
    const featureId = 'BCIN-9995'
    seedRun(dir, featureId, {
      feature_summary: 'Some feature', jira_labels: [],
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      // Confirmed non-parity routing from the original (finalized) run.
      feature_type: 'enhancement', legacy_reference: null, type_unconfirmed: false,
    })
    // NO parity signals anywhere in the evidence — the G4 halt never fires.
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'Adds a new column chooser to the grid editor.')
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await runPhase2_5(featureId, dir, {})
    } finally {
      logSpy.mockRestore()
    }

    const task = readTask(dir)
    expect(task.feature_type).toBe('enhancement')
    expect(task.type_unconfirmed).toBe(false)
    const spine = JSON.parse(readFileSync(join(dir, 'coverage_spine.json'), 'utf8'))
    expect(spine.feature_type).toBe('enhancement')
    expect(warnSpy.mock.calls.some(([msg]) => /discarded/i.test(String(msg)))).toBe(true)
    warnSpy.mockRestore()
  })

  it('fresh run (no return_to_phase): a T3 re-resolution is still adopted unchanged (type_unconfirmed stamped)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'p25-fresh-'))
    const featureId = 'BCIN-9994'
    seedRun(dir, featureId, { feature_summary: 'Some feature', jira_labels: [] })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'Adds a new column chooser to the grid editor.')
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({
      feature_key: featureId,
      dimensions: [],
      platform_matrix: [],
      taxonomy_dispositions: [
        { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
      ],
    }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await runPhase2_5(featureId, dir, {})
    } finally {
      logSpy.mockRestore()
    }

    const task = readTask(dir)
    expect(task.feature_type).toBeNull()
    expect(task.type_unconfirmed).toBe(true)
    expect(warnSpy.mock.calls.some(([msg]) => /discarded/i.test(String(msg)))).toBe(false)
    warnSpy.mockRestore()
  })
})

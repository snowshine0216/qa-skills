import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase2_5 } from '../lib/runPhase2_5.mjs'

function makeRunDir(base, featureId, task = {}) {
  const runDir = join(base, featureId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: 'phase_2_artifact_index', ...task }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: featureId }))
  return runDir
}

function readTask(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
}

function readSpine(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
}

const BASELINE_SPINE = {
  feature_key: 'X',
  dimensions: [],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

describe('runPhase2_5 gate + state', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-unit-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('skips cleanly when current_phase is already past the gate', async () => {
    const runDir = makeRunDir(base, 'BCIN-U1', { current_phase: 'phase_3_coverage_mapping' })
    const logs = []
    const orig = console.log
    console.log = (msg) => logs.push(msg)
    try {
      await runPhase2_5('BCIN-U1', runDir)
    } finally {
      console.log = orig
    }
    expect(logs.some((l) => /PHASE_ALREADY_COMPLETE: phase2_5/.test(l))).toBe(true)
  })

  it('persists feature_type + legacy_reference from a T0 declaration and does not stamp type_unconfirmed, and emits NO PHASE_2_5_TYPE_UNCONFIRMED line', async () => {
    const runDir = makeRunDir(base, 'BCIN-U2')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    const logs = []
    const orig = console.log
    console.log = (msg) => logs.push(msg)
    try {
      await runPhase2_5('BCIN-U2', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })
    } finally {
      console.log = orig
    }
    const task = readTask(runDir)
    expect(task.feature_type).toBe('parity-port')
    expect(task.legacy_reference).toBe('Workstation')
    expect(task.type_unconfirmed).toBeFalsy()
    expect(task.current_phase).toBe('phase_2_5_coverage_spine')
    expect(logs.some((l) => /PHASE_2_5_COMPLETE/.test(l))).toBe(true)
    expect(logs.some((l) => /PHASE_2_5_TYPE_UNCONFIRMED/.test(l))).toBe(false)
  })

  it('stamps type_unconfirmed when only weak/no evidence is available (headless — never a silent net-new) AND emits an operator-visible PHASE_2_5_TYPE_UNCONFIRMED console line (not just the generic PHASE_2_5_COMPLETE)', async () => {
    const runDir = makeRunDir(base, 'BCIN-U3')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    const logs = []
    const orig = console.log
    console.log = (msg) => logs.push(msg)
    try {
      await runPhase2_5('BCIN-U3', runDir, {})
    } finally {
      console.log = orig
    }
    const task = readTask(runDir)
    expect(task.type_unconfirmed).toBe(true)
    expect(logs.some((l) => /PHASE_2_5_COMPLETE/.test(l))).toBe(true)
    const nagLine = logs.find((l) => /PHASE_2_5_TYPE_UNCONFIRMED/.test(l))
    expect(nagLine).toBeDefined()
    expect(nagLine).toMatch(/feature_type "null"/)
    expect(nagLine).toMatch(/T3/)
    expect(nagLine).toMatch(/--feature-type/)
    expect(nagLine).toMatch(/--refine/)
  })

  it('clears a previously-stamped type_unconfirmed once a later regen supplies a T0 declaration (ADR 0014: resolvable via --feature-type)', async () => {
    const runDir = makeRunDir(base, 'BCIN-U3B')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    await runPhase2_5('BCIN-U3B', runDir, {})
    expect(readTask(runDir).type_unconfirmed).toBe(true)

    // current_phase is now the gate itself (not PAST it), so this re-runs in full.
    await runPhase2_5('BCIN-U3B', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })
    expect(readTask(runDir).type_unconfirmed).toBe(false)
  })
})

describe('runPhase2_5 spine JSON validation (structurally-invalid -> visible failure, not silent)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-invalid-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('throws a clear error when coverage_spine.json is malformed JSON', async () => {
    const runDir = makeRunDir(base, 'BCIN-U4')
    writeFileSync(join(runDir, 'coverage_spine.json'), '{ not valid json')
    await expect(runPhase2_5('BCIN-U4', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' }))
      .rejects.toThrow(/PHASE_2_5_MALFORMED_SPINE/)
  })

  it('throws a clear error when a disposition row is missing a justification reason', async () => {
    const runDir = makeRunDir(base, 'BCIN-U5')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...BASELINE_SPINE,
      unconfirmed: [{ id: 'metric-data-type:HTML' }], // missing `reason`
    }))
    await expect(runPhase2_5('BCIN-U5', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' }))
      .rejects.toThrow(/PHASE_2_5_INVALID_SPINE/)
  })
})

describe('runPhase2_5 operator_overrides merge-forward accumulation (two sequential regens)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-accum-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('an override recorded after regen 1 survives regen 2 (calling-contract pin: pass the fully-accumulated set)', async () => {
    const runDir = makeRunDir(base, 'BCIN-U6')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))

    // Regen 1: establishes the operator_overrides baseline.
    await runPhase2_5('BCIN-U6', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })
    expect(readSpine(runDir).operator_overrides).toEqual({ added: [], excluded: [] })

    // Out-of-scope-for-this-task step (phase 6 Case-B ADD escalation, ADR 0015):
    // an operator decision gets recorded directly into coverage_spine.json.
    const afterRegen1 = readSpine(runDir)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...afterRegen1,
      operator_overrides: { added: [{ token: 'Workstation-Report', modes: ['authoring'], def: 'legacy desktop report' }], excluded: [] },
    }))

    // current_phase is now the gate itself (not PAST it), so regen 2 re-runs in full.
    await runPhase2_5('BCIN-U6', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })

    const afterRegen2 = readSpine(runDir)
    expect(afterRegen2.operator_overrides.added.map((a) => a.token)).toContain('Workstation-Report')
    expect(afterRegen2.platform_matrix.map((t) => t.token)).toContain('Workstation-Report')
  })
})

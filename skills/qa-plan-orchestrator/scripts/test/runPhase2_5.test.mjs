import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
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

// Item 002: on the FRESH path the orchestrator stamps v2, so a fixture that
// reaches validation must carry a v2-complete shape. These fixtures represent the
// resolver's post-002 output. Disposing all six axes trivially satisfies
// completeness regardless of mechanical coverage; the unconfirmed row satisfies the
// parity gate for parity-port fixtures with no capability evidence.
const AXIS_DISPOSITIONS = [
  { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
]

const BASELINE_SPINE = {
  feature_key: 'X',
  dimensions: [],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  taxonomy_dispositions: AXIS_DISPOSITIONS,
  unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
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

  // Fix round 1, Finding 4: an operator-override-added platform_matrix token
  // bypasses applySpineValueSanitizer (which only ever touched
  // dimensions[].values[]) — a ";" in the token corrupts the "Applies to:
  // <token>/<mode>; …" grammar's own item separator. The merged spine must
  // never carry a ";" in any platform_matrix token, regardless of source.
  it('sanitizes ";" out of an operator-override-added platform_matrix token AND its modes[] (same bug class as dimension values; round 2 extends to modes)', async () => {
    const runDir = makeRunDir(base, 'BCIN-U6B')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))

    await runPhase2_5('BCIN-U6B', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })
    const afterRegen1 = readSpine(runDir)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...afterRegen1,
      operator_overrides: { added: [{ token: 'Workstation; DROP-Report', modes: ['authoring; DROP'], def: 'legacy desktop report' }], excluded: [] },
    }))

    await runPhase2_5('BCIN-U6B', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })

    const afterRegen2 = readSpine(runDir)
    expect(afterRegen2.platform_matrix.some((t) => t.token.includes(';'))).toBe(false)
    expect(afterRegen2.platform_matrix.map((t) => t.token)).toContain('Workstation DROP-Report')
    const added = afterRegen2.platform_matrix.find((t) => t.token === 'Workstation DROP-Report')
    expect(added.modes).toEqual(['authoring DROP'])
  })
})

// Fix round 4, Finding 1 (G3): the per-axis expansion must be a MECHANICAL
// post-pass in runPhase2_5 (resume path: spine already on disk), driven by
// the REAL committed parity-map entry for BCIN-8337 and the REAL
// capability-matrix article — exactly the shape the live verify run caught
// (a single metric-data-type dim with axes:null despite axes: rows|columns
// in the article).
describe('runPhase2_5 mechanical per-axis expansion (round 4, finding 1)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-axes-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  const TEN_VALUES = ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']

  it('expands metric-data-type into -rows/-columns in the persisted spine (real parity-map entry + real article), leaving non-article dims untouched', async () => {
    // BCIN-8337 resolves T1 from the COMMITTED references/parity-map.json,
    // whose capability_matrix slug points at the committed knowledge article.
    const runDir = makeRunDir(base, 'BCIN-8337')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-8337',
      dimensions: [
        { id: 'metric-data-type', values: TEN_VALUES, source: 'kb:x', status: 'confirmed', rationale: 'r', axes: null },
        { id: 'sort-reset-flow', values: ['enabled', 'disabled'], source: 'figma', status: 'confirmed' },
      ],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
    }))

    await runPhase2_5('BCIN-8337', runDir, {})

    const spine = readSpine(runDir)
    const ids = spine.dimensions.map((d) => d.id)
    expect(ids).toContain('metric-data-type-rows')
    expect(ids).toContain('metric-data-type-columns')
    expect(ids).not.toContain('metric-data-type')
    expect(ids).toContain('sort-reset-flow')
    for (const id of ['metric-data-type-rows', 'metric-data-type-columns']) {
      const dim = spine.dimensions.find((d) => d.id === id)
      expect(dim.values).toEqual(TEN_VALUES)
      expect(dim.source).toBe('kb:x')
    }
  })

  it('is idempotent across a second run over the already-expanded spine', async () => {
    const runDir = makeRunDir(base, 'BCIN-8337')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-8337',
      dimensions: [{ id: 'metric-data-type', values: TEN_VALUES, source: 'kb:x', status: 'confirmed' }],
      platform_matrix: [],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
    }))
    await runPhase2_5('BCIN-8337', runDir, {})
    const once = readSpine(runDir).dimensions
    // current_phase now sits AT the gate, so a second invocation re-runs in full.
    await runPhase2_5('BCIN-8337', runDir, {})
    expect(readSpine(runDir).dimensions).toEqual(once)
  })
})

describe('runPhase2_5 item 002 — v2 stamp + source_accounting injection (criteria 8, 11)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-v2-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  function seedSibling(runDir, featureId, manifest) {
    const dir = join(runDir, 'context', `sibling_plans_${featureId}`)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '_fetch.json'), JSON.stringify(manifest))
  }

  it('criterion 8/11: a fresh run stamps spine_contract_version 2 and injects a complete source_accounting; an empty sibling manifest becomes an "empty" (not absent) entry', async () => {
    const runDir = makeRunDir(base, 'BCIN-V2A')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    seedSibling(runDir, 'BCIN-V2A', { outcome: 'empty', filter: [], selected: [], count: 0 })

    await runPhase2_5('BCIN-V2A', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })

    const spine = readSpine(runDir)
    expect(spine.spine_contract_version).toBe(2)
    expect(spine.source_accounting.map((e) => e.source).sort()).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
    const sib = spine.source_accounting.find((e) => e.source === 'sibling_plans')
    expect(sib.outcome).toBe('empty')
    expect(sib.evidence).not.toMatch(/^\//) // repo-relative, never an absolute homedir path
  })
})

// Ship-blocked fix round 1, P0-A: validationContext was only built on the
// freshAuthoring (!wasFinalized) branch, but validateSpineShape's v2 gate keys
// off the PERSISTED spine.spine_contract_version — a stale re-entry
// (wasFinalized && rerunRequested) into an ALREADY-v2-stamped plan still hits
// the v2 checks, with an empty {} context. Two reproduced effects: (1) a
// mechanically-complete v2 spine false-fails every taxonomy axis (hard crash);
// (2) the parity-evidence escalation vacuously no-ops
// (context.featureType !== 'parity-port' is trivially true against {}).
// Fix: build the full validation context on EVERY path that reaches
// validateSpineShape, not just fresh authoring.
describe('runPhase2_5 fix round 1 (P0-A) — validation context built on every path reaching validateSpineShape', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-p0a-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  const TEN_VALUES = ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']

  const mechanicallyCompleteV2Spine = (featureKey, extra = {}) => ({
    feature_key: featureKey,
    spine_contract_version: 2,
    // metric-data-type covers `data-type`; the Library-Report token covers
    // `platform-leg` — the other four axes are covered via explicit
    // dispositions, so this spine is COMPLETE with no context needed to
    // author it, only to VALIDATE it.
    dimensions: [{ id: 'metric-data-type', values: TEN_VALUES, source: 'kb:x', status: 'confirmed' }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
    taxonomy_dispositions: [
      { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
    ],
    source_accounting: [
      { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'skills/qa-plan-orchestrator/references/parity-map.json', reason: 'no capability_matrix slug' },
      { source: 'sibling_plans', outcome: 'not-applicable', evidence: 'output/x/context/sibling_plans_X/_fetch.json', reason: 'phase-1 sibling fetch produced no manifest' },
      { source: 'taxonomy_backstop', outcome: 'used', evidence: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' },
    ],
    ...extra,
  })

  it('(a) v2 spine + finalized re-entry + mechanically complete -> passes (would false-fail data-type/platform-leg with an empty context)', async () => {
    const featureId = 'BCIN-P0A1'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'enhancement', legacy_reference: null, type_unconfirmed: false,
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId)))

    await runPhase2_5(featureId, runDir, { FQPO_FEATURE_TYPE: 'enhancement in reporting' })

    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
  })

  // Fix round 2, Finding 1 (evidence-drift wedge): the round-1 version of this
  // test pinned a HARD PHASE_2_5_INVALID_SPINE here — but a finalized v2
  // parity-port plan whose capability evidence no longer resolves at re-entry
  // (real precedent: 8 XF article remaps in v0.15.32.2) then hard-throws on
  // EVERY refine retry; loadExistingSpineOrThrow never re-dispatches, so the
  // thrown "re-run with --resume" remediation is unreachable — a permanent
  // wedge. On the wasFinalized && rerunRequested path, v2 validation ERRORS
  // now degrade to loud V2_ERRORS_DEGRADED warnings (mirroring item 001's G4
  // refine-degrade); the escalation still fires VISIBLY, never silently.
  it('(b) v2 spine + finalized re-entry + parity-port + no capability evidence + empty unconfirmed[] -> completes with a loud V2_ERRORS_DEGRADED warning naming SPINE_PARITY_EVIDENCE_MISSING (round 2: degrade, not wedge)', async () => {
    const featureId = 'BCIN-P0A2'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'parity-port', legacy_reference: 'Workstation', type_unconfirmed: false,
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [] })))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      // No FQPO_FEATURE_TYPE re-supplied: preserveConfirmedRouting keeps the
      // task's previously-confirmed parity-port routing.
      await runPhase2_5(featureId, runDir, {})
    } finally {
      logSpy.mockRestore()
    }

    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
    const degraded = warnSpy.mock.calls.map(([m]) => String(m)).filter((m) => m.includes('V2_ERRORS_DEGRADED'))
    expect(degraded.length).toBeGreaterThan(0)
    expect(degraded.some((m) => /finalized re-entry/.test(m))).toBe(true)
    expect(degraded.some((m) => /SPINE_PARITY_EVIDENCE_MISSING/.test(m))).toBe(true)
    warnSpy.mockRestore()
  })

  it('(b2) the IDENTICAL spine still hard-fails on fresh authoring (degrade is finalized-re-entry-only)', async () => {
    const featureId = 'BCIN-P0A2F'
    const runDir = makeRunDir(base, featureId)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [] })))

    await expect(runPhase2_5(featureId, runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' }))
      .rejects.toThrow(/PHASE_2_5_INVALID_SPINE[\s\S]*SPINE_PARITY_EVIDENCE_MISSING/)
  })

  it('(b3) a v1 error on a finalized re-entry still hard-fails (only the NEW v2 checks degrade; pre-002 behaviour byte-preserved)', async () => {
    const featureId = 'BCIN-P0A2V1'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'parity-port', legacy_reference: 'Workstation', type_unconfirmed: false,
    })
    // unconfirmed row missing a reason = a v1 (pre-002) structural error.
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [{ id: 'parity-gap' }] })))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(runPhase2_5(featureId, runDir, {}))
        .rejects.toThrow(/PHASE_2_5_INVALID_SPINE[\s\S]*missing a justification reason/)
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('(c) existing grandfathered pre-002 fixture (no spine_contract_version) re-entering via refine stays warning-only, never a new hard-fail', async () => {
    const featureId = 'BCIN-P0A3'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'enhancement', legacy_reference: null, type_unconfirmed: false,
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))

    await runPhase2_5(featureId, runDir, {})

    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
    expect(readSpine(runDir).spine_contract_version).toBeUndefined()
  })
})

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runPhase2_5 as runPhase2_5Production } from '../lib/runPhase2_5.mjs'
import { manifestDigest } from '../lib/sibling/manifest.mjs'
import { hashCapabilityReference } from '../lib/featureRouting/referenceHashing.mjs'
import { stageSpineCoverageBindingsAttempt } from '../lib/spineEvidence/spineCoverageAttempt.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const REPO_ROOT = resolve(SKILL_ROOT, '..', '..')

// Every runPhase2_5 call here passes an EXPLICIT env object, which bypasses the
// suite-wide isolation setup (that one only defaults process.env). Phase 2.5
// persists each decided answer as a matter of course, so without an injected
// shard dir these runs accrete into the COMMITTED shards — they did exactly
// that (BCIN-U2, BCIN-U6B, BCIN-V2A … all leaked in). `env()` is the only
// correct way to build an env in this file.
//
// FQPO_ENABLE_CAPABILITY_FETCH: '0' is also baked in here (Task 4: the
// capability-fetch lane is ON by default). This file's explicit env object
// bypasses the suite-wide capability-fetch-isolation.mjs default the SAME way
// it bypasses parity-map-isolation.mjs — an explicit object here never reads
// process.env — so the BCIN-8337 fixtures below (capability_applicability:
// 'required', a real local article) would otherwise resolve real Confluence
// credentials from this machine on every run.
let mapDir
beforeEach(() => { mapDir = mkdtempSync(join(tmpdir(), 'p25-map-')) })
afterEach(() => { rmSync(mapDir, { recursive: true, force: true }) })
// Minor 3 (final-whole-branch-review fix): `extra` used to spread LAST —
// `{ FQPO_PARITY_MAP_DIR: mapDir, FQPO_ENABLE_CAPABILITY_FETCH: '0', ...extra }`
// — which let a caller silently override this suite's one safety default (no
// test does this today, but the helper itself should not depend on that
// staying true). `benchmarks/phase2_5-integration/lib/fixtures.mjs`'s
// buildEnv() already gets this shape right: spread first, enforce the safety
// key LAST (unconditionally), and hard-throw if a caller explicitly asked for
// anything else. Mirrored here.
function assertCapabilityFetchDisabledOverride(extra) {
  const requested = extra.FQPO_ENABLE_CAPABILITY_FETCH
  if (requested !== undefined && String(requested) !== '0') {
    throw new Error(
      `runPhase2_5.test.mjs env(): a test asked for FQPO_ENABLE_CAPABILITY_FETCH=${JSON.stringify(String(requested))} — refusing. ` +
      "This file's env() exists specifically to keep every runPhase2_5 call in this suite offline (Task 4: the " +
      'capability-fetch lane is ON by default) — a test that genuinely needs the live-fetch predicate should assert ' +
      'on resolveCapabilityFetchExecFile/resolveCapabilityFetchConfluenceConfig directly instead of weakening this helper.',
    )
  }
}
const env = (extra = {}) => {
  assertCapabilityFetchDisabledOverride(extra)
  return { FQPO_PARITY_MAP_DIR: mapDir, ...extra, FQPO_ENABLE_CAPABILITY_FETCH: '0' }
}
// ADR 0025 §3 — "required means consumed": a `required` decision cannot finalize
// without a contextually consumed capability pair. Fixtures whose subject is NOT
// the capability lane declare it not-applicable, so the gate does not fire on
// machinery they are not testing. The lane itself is covered by the per-axis
// expansion suite below (real article + real citation) and by
// capabilityProvenance.test.mjs.
const CAP_SLUG = 'capability-matrix-advanced-sort'
const NOT_APPLICABLE_DECL = 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable'
const writeShard = (featureId, entry) =>
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({ schema_version: 1, feature_key: featureId, entry }))

const jsonBytes = (value) => `${JSON.stringify(value, null, 2)}\n`
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function writeAcceptedSpineReview({ featureId, paths, digests, expectedReviewStatus }) {
  writeFileSync(paths.spine_review, jsonBytes({ feature_id: featureId, status: expectedReviewStatus, ...digests }))
}

const runPhase2_5 = (featureId, runDir, phaseEnv) => {
  const spinePath = join(runDir, 'coverage_spine.json')
  if (existsSync(spinePath)) {
    try {
      const spine = JSON.parse(readFileSync(spinePath, 'utf8'))
      if (spine.feature_key === 'X') writeFileSync(spinePath, JSON.stringify({ ...spine, feature_key: featureId }))
    } catch { /* malformed-spine tests intentionally keep invalid bytes */ }
  }
  return runPhase2_5Production(featureId, runDir, phaseEnv, { beforeSpineCoverageReview: writeAcceptedSpineReview })
}

function makeRunDir(base, featureId, task = {}) {
  const runDir = join(base, featureId)
  mkdirSync(runDir, { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: featureId,
    current_phase: 'phase_2_artifact_index',
    requested_source_families: ['jira'],
    ...task,
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: featureId }))
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: featureId, sources: [] }
  const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: featureId,
    source_manifest_sha256: digest(jsonBytes(manifest)), sources: [], obligations: [] }
  writeFileSync(join(runDir, 'context', 'spine_source_candidates_jira.json'), jsonBytes({ sources: [], obligations: [] }))
  writeFileSync(join(runDir, 'context', 'spine_source_review.json'), jsonBytes({ feature_id: featureId, status: 'accepted',
    source_manifest_sha256: ledger.source_manifest_sha256, obligations_sha256: digest(jsonBytes(ledger)),
    source_dispositions: [], missing_families: [], findings: [] }))
  writeFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'), jsonBytes({ bindings: [] }))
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

// Minor 3 (final-whole-branch-review fix): pins the guard added to this
// file's own `env()` helper above — a caller can no longer silently arm live
// capability fetch for the rest of this suite by passing
// FQPO_ENABLE_CAPABILITY_FETCH through `extra`.
describe('env() helper — cannot be used to silently re-enable capability fetch (Minor 3)', () => {
  it('throws when extra requests a non-"0" FQPO_ENABLE_CAPABILITY_FETCH', () => {
    expect(() => env({ FQPO_ENABLE_CAPABILITY_FETCH: '1' })).toThrow(/refusing/i)
  })

  it('extra explicitly requesting "0" is a no-op (never throws)', () => {
    expect(() => env({ FQPO_ENABLE_CAPABILITY_FETCH: '0' })).not.toThrow()
  })

  it('omitting the key entirely still defaults to disabled', () => {
    expect(env().FQPO_ENABLE_CAPABILITY_FETCH).toBe('0')
  })
})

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

  it.each([null, 0])('stamps fresh legacy marker %s to strict contract v1 before any halt', async (version) => {
    const runDir = makeRunDir(base, `BCIN-VERSION-${String(version)}`, { spine_coverage_contract_version: version })
    await expect(runPhase2_5(`BCIN-VERSION-${String(version)}`, runDir, env())).rejects.toMatchObject({ code: 5 })
    expect(readTask(runDir).spine_coverage_contract_version).toBe(1)
  })

  it('rejects an unsupported active contract version', async () => {
    const runDir = makeRunDir(base, 'BCIN-VERSION-2', { spine_coverage_contract_version: 2 })
    await expect(runPhase2_5('BCIN-VERSION-2', runDir, env())).rejects.toThrow(/SPINE_COVERAGE_CONTRACT_UNSUPPORTED.*2/)
  })

  it('fails closed when a fresh strict run persists no requested source families', async () => {
    const runDir = makeRunDir(base, 'BCIN-NO-FAMILIES', { requested_source_families: [] })
    await expect(runPhase2_5('BCIN-NO-FAMILIES', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL })))
      .rejects.toThrow(/SOURCE_FAMILIES|CANDIDATES_MISSING/i)
  })

  it('persists both decision fields from a declaration and stamps no type_unconfirmed guess', async () => {
    const runDir = makeRunDir(base, 'BCIN-U2')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    const logs = []
    const orig = console.log
    console.log = (msg) => logs.push(msg)
    try {
      await runPhase2_5('BCIN-U2', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))
    } finally {
      console.log = orig
    }
    const task = readTask(runDir)
    expect(task.feature_type).toBe('parity-port')
    expect(task.legacy_reference).toBe('Workstation')
    expect(task.capability_applicability).toBe('not-applicable')
    expect(task.type_unconfirmed).toBeUndefined()
    expect(task.current_phase).toBe('phase_2_5_coverage_spine')
    expect(logs.some((l) => /PHASE_2_5_COMPLETE/.test(l))).toBe(true)
  })

  // ADR 0025 replaces the T3 "stamp a guess and nag" behavior outright: weak/no
  // evidence is not a low-confidence answer, it is NO answer, and the run halts
  // (typed code 5) instead of proceeding on it. The nag line and type_unconfirmed have
  // no successor — the halt IS the operator-visible signal. Full halt coverage
  // lives in runPhase2_5.routingHalt.test.mjs.
  it('halts instead of stamping a low-confidence guess when nothing is declared and no shard exists', async () => {
    const runDir = makeRunDir(base, 'BCIN-U3')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    const error = await runPhase2_5('BCIN-U3', runDir, env()).catch((caught) => caught)
    expect(error).toMatchObject({ code: 5 })
    expect(error.message).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(readTask(runDir)).toMatchObject({ spine_coverage_contract_version: 1 })
    expect(readTask(runDir).feature_type).toBeUndefined()
  })

  it('a shard written by an earlier declaration auto-decides the next run (ask-once)', async () => {
    const runDir = makeRunDir(base, 'BCIN-U3B')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    await runPhase2_5('BCIN-U3B', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))
    expect(readTask(runDir).feature_type).toBe('parity-port')

    // current_phase now sits AT the gate, so this re-runs in full — with the
    // declaration channel EMPTY. It must decide from the persisted shard.
    await runPhase2_5('BCIN-U3B', runDir, env())
    expect(readTask(runDir)).toMatchObject({ feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'not-applicable' })
  })
})

describe('runPhase2_5 spine JSON validation (structurally-invalid -> visible failure, not silent)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-invalid-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('throws a clear error when coverage_spine.json is malformed JSON', async () => {
    const runDir = makeRunDir(base, 'BCIN-U4')
    writeFileSync(join(runDir, 'coverage_spine.json'), '{ not valid json')
    await expect(runPhase2_5('BCIN-U4', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL })))
      .rejects.toThrow(/PHASE_2_5_MALFORMED_SPINE/)
    expect(readFileSync(join(runDir, 'halt_phase2_5.md'), 'utf8')).toMatch(/PHASE_2_5_MALFORMED_SPINE/)
    expect(readTask(runDir)).toMatchObject({ current_phase: 'phase_2_5_coverage_spine', overall_status: 'blocked' })
  })

  it('throws a clear error when a disposition row is missing a justification reason', async () => {
    const runDir = makeRunDir(base, 'BCIN-U5')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...BASELINE_SPINE,
      unconfirmed: [{ id: 'metric-data-type:HTML' }], // missing `reason`
    }))
    await expect(runPhase2_5('BCIN-U5', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL })))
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
    await runPhase2_5('BCIN-U6', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))
    expect(readSpine(runDir).operator_overrides).toEqual({ added: [], excluded: [] })

    // Out-of-scope-for-this-task step (phase 6 Case-B ADD escalation, ADR 0015):
    // an operator decision gets recorded directly into coverage_spine.json.
    const afterRegen1 = readSpine(runDir)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...afterRegen1,
      operator_overrides: { added: [{ token: 'Workstation-Report', modes: ['authoring'], def: 'legacy desktop report' }], excluded: [] },
    }))

    // current_phase is now the gate itself (not PAST it), so regen 2 re-runs in full.
    await runPhase2_5('BCIN-U6', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))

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

    await runPhase2_5('BCIN-U6B', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))
    const afterRegen1 = readSpine(runDir)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...afterRegen1,
      operator_overrides: { added: [{ token: 'Workstation; DROP-Report', modes: ['authoring; DROP'], def: 'legacy desktop report' }], excluded: [] },
    }))

    await runPhase2_5('BCIN-U6B', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))

    const afterRegen2 = readSpine(runDir)
    expect(afterRegen2.platform_matrix.some((t) => t.token.includes(';'))).toBe(false)
    expect(afterRegen2.platform_matrix.map((t) => t.token)).toContain('Workstation DROP-Report')
    const added = afterRegen2.platform_matrix.find((t) => t.token === 'Workstation DROP-Report')
    expect(added.modes).toEqual(['authoring DROP'])
  })
})

// Fix round 4, Finding 1 (G3): the per-axis expansion must be a MECHANICAL
// post-pass in runPhase2_5 (resume path: spine already on disk), driven by the
// REAL capability-matrix article — exactly the shape the live verify run caught
// (a single metric-data-type dim with axes:null despite axes: rows|columns in
// the article).
//
// The DECISION comes from a fixture shard that mirrors the committed BCIN-8337
// answer (no execution test may read or write the committed map — plan Item 6),
// while the ARTICLE stays the real committed one, which is what gives this test
// its drift-detection value.
describe('runPhase2_5 mechanical per-axis expansion (round 4, finding 1)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-axes-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  const TEN_VALUES = ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']
  const REFERENCE = 'Developer / Workstation Report Editor > Data > Sorting (old Web parity)'
  const seed8337Shard = () => writeShard('BCIN-8337', {
    feature_type: 'parity-port',
    legacy_reference: REFERENCE,
    capability_applicability: 'required',
    capability_matrix: CAP_SLUG,
    capability_reference_hash: hashCapabilityReference(REFERENCE),
  })

  it('expands metric-data-type into -rows/-columns in the persisted spine (fixture decision + real article), leaving non-article dims untouched', async () => {
    seed8337Shard()
    const runDir = makeRunDir(base, 'BCIN-8337')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-8337',
      dimensions: [
        { id: 'metric-data-type', values: TEN_VALUES, source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed', rationale: 'r', axes: null },
        { id: 'sort-reset-flow', values: ['enabled', 'disabled'], source: 'figma', status: 'confirmed' },
      ],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
    }))

    await runPhase2_5('BCIN-8337', runDir, env())

    const spine = readSpine(runDir)
    const ids = spine.dimensions.map((d) => d.id)
    expect(ids).toContain('metric-data-type-rows')
    expect(ids).toContain('metric-data-type-columns')
    expect(ids).not.toContain('metric-data-type')
    expect(ids).toContain('sort-reset-flow')
    for (const id of ['metric-data-type-rows', 'metric-data-type-columns']) {
      const dim = spine.dimensions.find((d) => d.id === id)
      expect(dim.values).toEqual(TEN_VALUES)
      expect(dim.source).toBe(`capability:${CAP_SLUG}#metric-data-type`)
    }
  })

  it('is idempotent across a second run over the already-expanded spine', async () => {
    seed8337Shard()
    const runDir = makeRunDir(base, 'BCIN-8337')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-8337',
      dimensions: [{ id: 'metric-data-type', values: TEN_VALUES, source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' }],
      platform_matrix: [],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
    }))
    await runPhase2_5('BCIN-8337', runDir, env())
    const once = readSpine(runDir).dimensions
    // current_phase now sits AT the gate, so a second invocation re-runs in full.
    await runPhase2_5('BCIN-8337', runDir, env())
    expect(readSpine(runDir).dimensions).toEqual(once)
  })

  // #362 (Step 7): the fresh-authoring CAPABILITY_PROVENANCE_INVALID halt
  // (:170) must name a FOLLOWABLE remedy. The bad citation below cites the real
  // #metric-data-type stanza from a dimension whose id does not match it
  // (id-mismatch), so capabilityErrors is non-empty while the spine stays
  // structurally valid (the unconfirmed row satisfies the parity gate) — so
  // enforceSpineValidation does NOT throw first and this halt is reached. The
  // old "re-run with --resume after the resolver produces a corrected file" was
  // inert; the fix names "delete coverage_spine.json", and following it
  // re-dispatches the resolver.
  it('(prov-remedy) #362: the CAPABILITY_PROVENANCE_INVALID halt names "delete coverage_spine.json" not --resume, and following it re-dispatches (halt clears)', async () => {
    seed8337Shard()
    const runDir = makeRunDir(base, 'BCIN-8337')
    const badSpine = {
      feature_key: 'BCIN-8337',
      dimensions: [
        { id: 'sort-order', values: ['Ascending'], source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' },
      ],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
      unconfirmed: [{ id: 'parity-gap', reason: 'bad citation — nothing consumed' }],
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(badSpine))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let caught
    try {
      await runPhase2_5('BCIN-8337', runDir, env())
    } catch (err) { caught = err } finally { warnSpy.mockRestore() }

    expect(caught?.message).toMatch(/PHASE_2_5_INVALID_SPINE[\s\S]*CAPABILITY_PROVENANCE_INVALID/)
    expect(caught.message).toMatch(/id-mismatch/)
    expect(caught.message).toMatch(/delete[\s\S]*coverage_spine\.json/)
    expect(caught.message).not.toMatch(/re-run with --resume after the resolver produces a corrected file/)
    expect(existsSync(join(runDir, 'halt_phase2_5.md'))).toBe(true)
    expect(readTask(runDir)).toMatchObject({
      current_phase: 'phase_2_5_coverage_spine', overall_status: 'blocked',
    })
    expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).blocking_issues).toHaveLength(1)

    // Follow the printed remedy: delete the spine, then re-run under the
    // orchestrator bridge — the absent spine re-dispatches the resolver
    // instead of re-throwing the identical CAPABILITY_PROVENANCE_INVALID halt.
    rmSync(join(runDir, 'coverage_spine.json'))
    const previousBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const warnSpy2 = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let redispatch
    try {
      await runPhase2_5('BCIN-8337', runDir, env())
    } catch (err) { redispatch = err } finally {
      warnSpy2.mockRestore()
      if (previousBridge === undefined) delete process.env.SPAWN_BRIDGE
      else process.env.SPAWN_BRIDGE = previousBridge
    }
    expect(redispatch?.message ?? '').not.toMatch(/PHASE_2_5_INVALID_SPINE/)
    expect(redispatch?.manifestPath).toBeTruthy()
  })
})

// Item 5.5: the real committed `capability-matrix-advanced-sort.md` article
// ships `status: draft` (ADR 0025 §5 consequence — a pending-review banner
// must surface on real plans until promoted). A required decision that
// resolves this LOCAL draft article must stamp the SAME pendingReview marker
// on both task.json and the spine top-level field, and clear it once the
// article is promoted.
describe('runPhase2_5 — pending-review marker stamping (Item 5.5)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-pending-review-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  const REFERENCE = 'Developer / Workstation Report Editor > Data > Sorting (old Web parity)'
  const seed8337Shard = () => writeShard('BCIN-8337', {
    feature_type: 'parity-port',
    legacy_reference: REFERENCE,
    capability_applicability: 'required',
    capability_matrix: CAP_SLUG,
    capability_reference_hash: hashCapabilityReference(REFERENCE),
  })

  it('stamps task.json AND the spine top-level field with {slug, path} when the resolved article is an unreviewed draft', async () => {
    seed8337Shard()
    const runDir = makeRunDir(base, 'BCIN-8337')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-8337',
      dimensions: [{ id: 'metric-data-type', values: ['Integer', 'Text'], source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' }],
      platform_matrix: [],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
    }))

    await runPhase2_5('BCIN-8337', runDir, env())

    const task = readTask(runDir)
    expect(task.capability_draft_pending_review).toBeTruthy()
    expect(task.capability_draft_pending_review.slug).toBe(CAP_SLUG)
    expect(task.capability_draft_pending_review.path).toMatch(/capability-matrix-advanced-sort\.md$/)

    const spine = readSpine(runDir)
    expect(spine.capability_draft_pending_review).toEqual(task.capability_draft_pending_review)
  })

  it('does not stamp any pending-review marker when capability_applicability is not-applicable', async () => {
    const runDir = makeRunDir(base, 'BCIN-U7')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    await runPhase2_5('BCIN-U7', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))
    expect(readTask(runDir).capability_draft_pending_review).toBeUndefined()
    expect(readSpine(runDir).capability_draft_pending_review).toBeUndefined()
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

    await runPhase2_5('BCIN-V2A', runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))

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
    dimensions: [{ id: 'metric-data-type', values: TEN_VALUES, source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
    taxonomy_dispositions: [
      { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
    ],
    source_accounting: [
      { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'skills/qa-plan-orchestrator/references/parity-map/X.json', reason: 'no capability_matrix slug' },
      { source: 'sibling_plans', outcome: 'not-applicable', evidence: 'output/x/context/sibling_plans_X/_fetch.json', reason: 'phase-1 sibling fetch produced no manifest' },
      { source: 'taxonomy_backstop', outcome: 'used', evidence: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' },
    ],
    ...extra,
  })

  it('(a) v2 spine + finalized re-entry + mechanically complete -> passes (would false-fail data-type/platform-leg with an empty context)', async () => {
    const featureId = 'BCIN-P0A1'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'not-applicable',
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId)))

    await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: 'feature_type=enhancement capability_applicability=not-applicable' }))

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
  // Task 6 (2026-07-17 capability-evidence-acquisition plan, decision (a)):
  // this test used to pin the OPPOSITE contract — "completes with the reason
  // printed loudly (degrade, not wedge)". That degrade existed only because
  // `requiredConsumption` was gated behind `freshAuthoring &&` in
  // runPhase2_5.mjs, so a finalized re-entry could finalize a `required`
  // decision having consumed NOTHING. Decision (a) makes `requiredConsumption`
  // join the never-degraded hardErrors class (same severity as the
  // sibling-provenance hard-fail proven in the "sibling digest gate (f)" test
  // above) — it now blocks on every leg. This re-introduces a hard-fail on
  // finalized re-entry, which is safe ONLY because a remedy is reachable: see
  // "(b-remedy)" immediately below, which proves the SAME halted feature
  // clears on the very next run via the existing FQPO_FEATURE_TYPE
  // declaration channel. "(b-consumed)" proves the flip side — the identical
  // leg still completes normally when evidence genuinely IS consumed, so
  // dropping the freshAuthoring guard introduces no false positive.
  it('(b) v2 spine + finalized re-entry + required + no capability evidence -> HARD-FAILS with exit code 6 (Task 6: requiredConsumption blocks every leg)', async () => {
    const featureId = 'BCIN-P0A2'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required',
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [] })))
    const beforeSpine = readSpine(runDir)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let caught
    try {
      // No FQPO_FEATURE_TYPE re-supplied: the task's complete answer self-heals.
      await runPhase2_5(featureId, runDir, env())
    } catch (error) {
      caught = error
    } finally {
      warnSpy.mockRestore()
    }

    expect(caught?.message).toMatch(/PHASE_2_5_INVALID_SPINE[\s\S]*CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
    expect(caught?.code).toBe(6)
    // Round-2 review (Important): the halt must NOT promise `--resume`. A
    // finalized re-entry has a spine on disk, so loadExistingSpineOrThrow (:79)
    // takes the `else` branch, whose §8 decision table only dispatches the
    // resolver on an explicit force/refine signal — a requiredConsumption
    // failure is not one, so NO resolver ever runs and "--resume after the
    // resolver produces a corrected file" would send the operator into an
    // identical halt forever. That is the exact unreachable-NEXT_ACTION shape
    // this file's own retained note records as the original permanent wedge.
    //
    // Round-3 review: the same pin now also guards the FRESH leg — see (b2).
    // This halt can only fire once a spine exists on disk, so --resume is inert
    // on every leg it reaches, not just this one.
    expect(caught?.message).not.toMatch(/--resume/)
    expect(caught?.message).toMatch(/capability_applicability=not-applicable/)
    expect(caught?.message).toMatch(/FQPO_FEATURE_TYPE/)
    // The last-valid spine is preserved while terminal phase state becomes explicit.
    expect(readTask(runDir)).toMatchObject({ current_phase: 'phase_2_5_coverage_spine', overall_status: 'blocked' })
    expect(readSpine(runDir)).toEqual(beforeSpine)
  })

  // THE HARD RULE (plan controller addendum §2): a halt whose remedy cannot be
  // reached is worse than no halt. This proves the remedy named in (b)'s halt —
  // re-declare capability_applicability=not-applicable via FQPO_FEATURE_TYPE —
  // actually clears the halt on the SAME finalized-re-entry leg, on the very
  // next invocation, with nothing hand-edited on disk.
  it('(b-remedy) the SAME halted feature clears on the next run when re-declared not-applicable via FQPO_FEATURE_TYPE', async () => {
    const featureId = 'BCIN-P0A2RM'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required',
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [] })))

    // Round 1: halts (same shape as (b)).
    await expect(runPhase2_5(featureId, runDir, env())).rejects.toThrow(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
    expect(readTask(runDir)).toMatchObject({ current_phase: 'phase_2_5_coverage_spine', overall_status: 'blocked' })

    // Round 2: re-declare not-applicable via the declaration channel
    // resolveDecisionContext reads BEFORE any self-heal, on every leg.
    await runPhase2_5(featureId, runDir, env({
      FQPO_FEATURE_TYPE: 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable',
    }))
    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
    expect(readTask(runDir).capability_applicability).toBe('not-applicable')
  })

  // Round-2 review (Optional 5, taken): the FRESH leg's halt->remedy pair, so
  // its reachability is PINNED rather than argued-equivalent-to-(b-remedy).
  // Cheap, and it independently guards the fresh leg — the re-declaration is
  // the only remedy REQUIRED_CONSUMPTION_NEXT_ACTION names, on either leg.
  it('(b2-remedy) a fresh-authoring halt ALSO clears on the next run via the same not-applicable re-declaration', async () => {
    const featureId = 'BCIN-P0A2FRM'
    const runDir = makeRunDir(base, featureId)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [] })))

    // Round 1: fresh halt (a required declaration, nothing consumed).
    await expect(runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: 'parity of Workstation' })))
      .rejects.toThrow(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
    expect(readTask(runDir)).toMatchObject({ current_phase: 'phase_2_5_coverage_spine', overall_status: 'blocked' })

    // Round 2: same run dir, remedy applied via the declaration channel.
    await runPhase2_5(featureId, runDir, env({
      FQPO_FEATURE_TYPE: 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable',
    }))
    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
    expect(readTask(runDir).capability_applicability).toBe('not-applicable')
  })

  // The flip side of (b): dropping the freshAuthoring guard must not produce a
  // false positive when evidence genuinely IS consumed on the finalized
  // re-entry leg — uses the REAL committed capability-matrix-advanced-sort.md
  // article (same technique as the "mechanical per-axis expansion" describe
  // block above), with a real parity-map association so the citation actually
  // resolves against real stanzas.
  it('(b-consumed) finalized re-entry with required evidence ACTUALLY consumed still completes normally', async () => {
    const featureId = 'BCIN-8337'
    const REFERENCE = 'Developer / Workstation Report Editor > Data > Sorting (old Web parity)'
    writeShard(featureId, {
      feature_type: 'parity-port',
      legacy_reference: REFERENCE,
      capability_applicability: 'required',
      capability_matrix: CAP_SLUG,
      capability_reference_hash: hashCapabilityReference(REFERENCE),
    })
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required',
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: featureId,
      spine_contract_version: 2,
      dimensions: [{ id: 'metric-data-type', values: ['Integer', 'Text'], source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' }],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
    }))

    await runPhase2_5(featureId, runDir, env())

    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
    const capEntry = readSpine(runDir).source_accounting.find((e) => e.source === 'capability_matrix')
    expect(capEntry.outcome).toBe('used')
  })

  // Keeps a REQUIRED declaration deliberately: the subject is that a decision
  // needing capability evidence, with none consumed, hard-fails on the fresh
  // path too. Declaring not-applicable here would gate the lane off and make
  // the test vacuous.
  //
  // Round-2 review (Minor 3): this test's title/comment used to say "(degrade
  // is finalized-re-entry-only)" — false once Task 6 deleted that degrade.
  //
  // Round-3 review: the round-2 retitle was ALSO wrong, and self-refuting — it
  // claimed "no spine on disk -> this run dispatches the resolver" while the
  // setup two lines below PRE-SEEDS coverage_spine.json. The truth (traced
  // through runPhase2_5.mjs:79 -> siblingSpineGate.mjs:74 ->
  // sibling/provenance.mjs:140-142): this fixture's spine is v2-stamped but the
  // runDir has no sibling manifest, so `isGrandfathered` is true and
  // `spineDigest` is null, with neither force nor refine set -> the gate returns
  // 'grandfather' -> resolveSiblingSpine hands the spine straight back, no
  // dispatch. `--resume` here re-runs the identical path and re-throws the
  // identical halt.
  //
  // The general rule this test now pins: THIS HALT CAN ONLY FIRE WHEN A SPINE
  // ALREADY EXISTS ON DISK. A true first fresh run (no spine) dispatches at
  // :80-85 and throws OrchestratorSpawnSignal, never reaching
  // finalizeSpineContract at all. So there is no leg on which --resume is a
  // reachable remedy for it, and it must not be named on any.
  it('(b2) the IDENTICAL spine also hard-fails on fresh authoring, and its halt names no --resume either (this halt only fires with a spine already on disk, which --resume routes to grandfather/reuse, never re-dispatch)', async () => {
    const featureId = 'BCIN-P0A2F'
    const runDir = makeRunDir(base, featureId)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [] })))

    let caught
    try {
      await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: 'parity of Workstation' }))
    } catch (error) {
      caught = error
    }

    expect(caught?.message).toMatch(/PHASE_2_5_INVALID_SPINE[\s\S]*CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
    expect(caught?.code).toBe(6)
    // Round 3: the SAME pin as (b), now on the fresh leg — a regression can no
    // longer reintroduce an inert --resume on either leg.
    expect(caught?.message).not.toMatch(/--resume/)
    expect(caught?.message).toMatch(/capability_applicability=not-applicable/)
  })

  // The admission no longer buys a pass: an `unconfirmed[]` row used to
  // downgrade the parity gate to a warning and let a required feature finalize
  // having consumed nothing. Same spine as (b2), plus an admission — still fatal.
  it('(b2i) an unconfirmed[] admission does NOT let a required decision finalize without consumption', async () => {
    const featureId = 'BCIN-P0A2A'
    const runDir = makeRunDir(base, featureId)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(
      mechanicallyCompleteV2Spine(featureId, { unconfirmed: [{ id: 'parity-gap', reason: 'admitted' }] })))

    await expect(runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: 'parity of Workstation' })))
      .rejects.toThrow(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
  })

  it('(b3) a v1 error on a finalized re-entry still hard-fails (only the NEW v2 checks degrade; pre-002 behaviour byte-preserved)', async () => {
    const featureId = 'BCIN-P0A2V1'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required',
    })
    // unconfirmed row missing a reason = a v1 (pre-002) structural error.
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(mechanicallyCompleteV2Spine(featureId, { unconfirmed: [{ id: 'parity-gap' }] })))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(runPhase2_5(featureId, runDir, env()))
        .rejects.toThrow(/PHASE_2_5_INVALID_SPINE[\s\S]*missing a justification reason/)
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('(c) existing grandfathered pre-002 fixture (no spine_contract_version) re-entering via refine stays warning-only, never a new hard-fail', async () => {
    const featureId = 'BCIN-P0A3'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'not-applicable',
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))

    await runPhase2_5(featureId, runDir, env())

    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
    expect(readSpine(runDir).spine_contract_version).toBeUndefined()
  })
})

// Wave F2 (spec §8, plan Task 17) — the sibling-manifest digest gate,
// attempt-scoped dispatch, and provenance-validated consumption accounting.
// The manifest's generation_path must resolve under the REAL repo root
// (runPhase2_5.mjs computes repoRoot via getSkillRoot(), not injectable), so
// referenced artifact files live under the gitignored skills/qa-plan-orchestrator/output/
// scratch tree rather than the test's own mkdtemp runDir.
describe('runPhase2_5 — sibling digest gate (spec §8, Task 17)', () => {
  let base
  const scratchDirs = []
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-gate-')) })
  afterEach(() => {
    rmSync(base, { recursive: true, force: true })
    while (scratchDirs.length > 0) rmSync(scratchDirs.pop(), { recursive: true, force: true })
  })

  function sha256(content) { return createHash('sha256').update(content).digest('hex') }

  // Real files under a real repo-root-relative generation_path so
  // validateSiblingManifest's fs.realpath + hash checks pass for real
  // (spec §8's digest gate requires status 'ok', not 'legacy'/'absent').
  async function seedRealManifest(featureId, runDir) {
    const generationPathRel = `skills/qa-plan-orchestrator/output/.wave-f2-gate-test/${randomUUID()}`
    const generationDirAbs = join(REPO_ROOT, generationPathRel)
    scratchDirs.push(generationDirAbs)
    await mkdir(generationDirAbs, { recursive: true })
    const content = '# Sibling A\nBody text.\n'
    const artifactPathRel = `${generationPathRel}/111.page.md`
    await writeFile(join(REPO_ROOT, artifactPathRel), content, 'utf8')

    const manifest = {
      schema_version: 2,
      generation_id: 'gen-1',
      generation_path: generationPathRel,
      created_at: '2026-07-15T00:00:00.000Z',
      index_page_id: '4895441192',
      outcome: 'used',
      profile_hash: 'ph1',
      ranker_version: 'sibling-ranker-v1',
      ranker_config_hash: 'rch1',
      degraded: false,
      selected: [{ page_id: '111', title: 'Sibling A', stage1_score: 1, stage2_score: 1, score_reasons: [], artifact_ids: ['111#page'] }],
      rejected: [],
      artifacts: [{ artifact_id: '111#page', kind: 'page-md', page_id: '111', status: 'usable', path: artifactPathRel, byte_size: Buffer.byteLength(content), sha256: sha256(content), source_token: 'sibling:111#page' }],
      failures: [],
      count: 1,
      usable_artifact_count: 1,
    }
    const manifestDir = join(runDir, 'context', `sibling_plans_${featureId}`)
    mkdirSync(manifestDir, { recursive: true })
    writeFileSync(join(manifestDir, '_fetch.json'), JSON.stringify(manifest))
    return { manifest, digest: manifestDigest(manifest) }
  }

  it('(a) matching digest -> spine reused, no re-dispatch (completes normally)', async () => {
    const featureId = 'BCIN-GATE-A'
    const runDir = makeRunDir(base, featureId)
    const { digest } = await seedRealManifest(featureId, runDir)
    // The fixture must CITE the one artifact seedRealManifest selects. Without a
    // citation the spine is reused correctly by the digest gate and then trips a
    // different, later mechanism: finalizePhase's SIBLING_EVIDENCE_NOT_CITED
    // feedback round, which sets phase2_5_sibling_feedback_pending and re-enters
    // runPhase2_5 — and that re-entry passes siblingFeedbackRedispatch: true,
    // which bypasses the digest gate entirely and dispatches. The dispatch this
    // test asserts against was therefore never the gate's doing, and an uncited
    // spine is not the shape a resolver that consumed its evidence produces.
    // The feedback round itself is owned by the "(g)"/"(h)" cases below and by
    // spine/finalizeSpineContract.test.mjs; this case is about the gate alone.
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...BASELINE_SPINE, feature_key: featureId, spine_contract_version: 2, sibling_manifest_digest: `sha256:${digest}`,
      platform_matrix: [{ ...BASELINE_SPINE.platform_matrix[0], provenance: 'sibling:111#page' }],
    }))

    await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))

    expect(readTask(runDir).current_phase).toBe('phase_2_5_coverage_spine')
    expect(existsSync(join(runDir, 'coverage_spine_resolution_attempts'))).toBe(false)
  })

  it('(b) changed digest -> dispatches to an attempt file (not coverage_spine.json directly), old spine on disk untouched', async () => {
    const featureId = 'BCIN-GATE-B'
    const runDir = makeRunDir(base, featureId)
    await seedRealManifest(featureId, runDir)
    const originalSpine = { ...BASELINE_SPINE, feature_key: featureId, spine_contract_version: 2, sibling_manifest_digest: 'sha256:stale-digest' }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(originalSpine))

    // resolveBridge() (spawnAgents.mjs -> lib/spawn-bridge.mjs) reads
    // process.env.SPAWN_BRIDGE directly, NOT the `env` object passed as
    // runPhase2_5's 3rd arg (that one only carries FQPO_* phase flags) — the
    // real process env must be overridden here so runSingleAgent takes the
    // orchestrator (manifest-writing) path instead of actually spawning a CLI.
    const previousBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'
    let caught
    try {
      await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL, FQPO_ENABLE_SIBLING_PLANS: '1' }))
    } catch (err) {
      caught = err
    } finally {
      if (previousBridge === undefined) delete process.env.SPAWN_BRIDGE
      else process.env.SPAWN_BRIDGE = previousBridge
    }
    expect(caught?.manifestPath).toBeTruthy()
    const manifest = JSON.parse(readFileSync(caught.manifestPath, 'utf8'))
    const outputFile = manifest.requests[0].dispatch.args.output_file
    expect(outputFile).toContain(join(runDir, 'coverage_spine_resolution_attempts', 'gen-1'))
    expect(outputFile).not.toBe(join(runDir, 'coverage_spine.json'))

    // The last valid spine is untouched by the mere act of dispatching.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(originalSpine)
  })

  it('(c) spine citing an unknown sibling token -> Phase 2.5 validation fails, old spine preserved byte-for-byte', async () => {
    const featureId = 'BCIN-GATE-C'
    const runDir = makeRunDir(base, featureId)
    // No sibling manifest at all -> grandfathered, no dispatch; the spine
    // itself is what carries the bad token (the shared downstream provenance
    // check must catch this regardless of the gate decision).
    const badSpine = {
      ...BASELINE_SPINE,
      feature_key: featureId,
      dimensions: [{ id: 'd1', values: ['a'], source: 'sibling:999999#page (an unknown sibling page)', status: 'confirmed' }],
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(badSpine))

    await expect(runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL })))
      .rejects.toThrow(/PHASE_2_5_INVALID_SPINE[\s\S]*SPINE_SIBLING_PROVENANCE_INVALID/)

    // Old spine preserved byte-for-byte — validation failure never writes.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(badSpine)
  })

  // #362 (Step 7): the enforceSpineValidation halt (:374) must name a
  // FOLLOWABLE remedy. Its old "re-run with --resume after the resolver
  // produces a corrected file" was inert — an existing spine routes to
  // grandfather/reuse, never a re-dispatch, so --resume re-read the same
  // invalid spine forever. This pins the fix: the printed remedy is "delete
  // coverage_spine.json", and FOLLOWING it (delete + re-run) actually clears
  // the halt by re-dispatching the resolver.
  it('(c-remedy) #362: the INVALID_SPINE halt names "delete coverage_spine.json" not --resume, and following it re-dispatches the resolver (halt clears)', async () => {
    const featureId = 'BCIN-GATE-C-RM'
    const runDir = makeRunDir(base, featureId)
    const badSpine = {
      ...BASELINE_SPINE,
      feature_key: featureId,
      dimensions: [{ id: 'd1', values: ['a'], source: 'sibling:999999#page (an unknown sibling page)', status: 'confirmed' }],
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(badSpine))

    // Round 1: halts. The remedy must name deleting the spine, never the inert --resume-alone.
    let caught
    try {
      await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))
    } catch (err) { caught = err }
    expect(caught?.message).toMatch(/PHASE_2_5_INVALID_SPINE[\s\S]*SPINE_SIBLING_PROVENANCE_INVALID/)
    expect(caught.message).toMatch(/delete[\s\S]*coverage_spine\.json/)
    expect(caught.message).not.toMatch(/re-run with --resume after the resolver produces a corrected file/)

    // Follow the printed remedy: delete the spine, then re-run. The absent
    // spine now routes to the !spine dispatch branch — the resolver
    // re-dispatches (OrchestratorSpawnSignal carrying manifestPath) instead of
    // re-throwing the identical INVALID_SPINE halt.
    rmSync(join(runDir, 'coverage_spine.json'))
    const previousBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'
    let redispatch
    try {
      await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))
    } catch (err) { redispatch = err } finally {
      if (previousBridge === undefined) delete process.env.SPAWN_BRIDGE
      else process.env.SPAWN_BRIDGE = previousBridge
    }
    expect(redispatch?.message ?? '').not.toMatch(/PHASE_2_5_INVALID_SPINE/)
    expect(redispatch?.manifestPath).toBeTruthy()
  })

  it('(d) manifest outcome "used" but the spine cites nothing -> source_accounting.sibling_plans is "empty" (acceptance criterion 9)', async () => {
    const featureId = 'BCIN-GATE-D'
    const runDir = makeRunDir(base, featureId)
    const dir = join(runDir, 'context', `sibling_plans_${featureId}`)
    mkdirSync(dir, { recursive: true })
    // Legacy (pre-Wave-F2) v1-shaped manifest — outcome:'used' with a
    // non-zero count, but the spine below cites no sibling token at all.
    writeFileSync(join(dir, '_fetch.json'), JSON.stringify({ outcome: 'used', filter: [], selected: [{ page_id: '1' }], count: 3 }))
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ ...BASELINE_SPINE, feature_key: featureId }))

    await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }))

    const sib = readSpine(runDir).source_accounting.find((e) => e.source === 'sibling_plans')
    expect(sib.outcome).toBe('empty')
  })

  it('(d2) selected-but-uncited sibling evidence gets one feedback redispatch, then warns and proceeds', async () => {
    const featureId = 'BCIN-GATE-D2'
    const runDir = makeRunDir(base, featureId)
    const { digest } = await seedRealManifest(featureId, runDir)
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      ...BASELINE_SPINE,
      feature_key: featureId,
      spine_contract_version: 2,
      sibling_manifest_digest: `sha256:${digest}`,
    }))

    const previousBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'
    let feedbackDispatch
    try {
      await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL, FQPO_ENABLE_SIBLING_PLANS: '1' }))
    } catch (err) {
      feedbackDispatch = err
    }
    try {
      expect(feedbackDispatch?.manifestPath).toBeTruthy()
      const feedback = readFileSync(join(runDir, 'context', 'phase2_5_round_feedback.md'), 'utf8')
      expect(feedback).toMatch(/SIBLING_EVIDENCE_NOT_CITED/)
      expect(feedback).toContain('sibling:111#page')
      const request = JSON.parse(readFileSync(feedbackDispatch.manifestPath, 'utf8')).requests[0].dispatch
      expect(request.args.task).toContain('phase2_5_round_feedback.md')
      expect(readTask(runDir)).toMatchObject({ phase2_5_sibling_feedback_round: 1, phase2_5_sibling_feedback_pending: true })

      // The feedback resolver still omits sibling tokens. The existing attempt
      // output is consumed on resume; no third dispatch is allowed.
      writeFileSync(request.args.output_file, JSON.stringify({ ...BASELINE_SPINE, feature_key: featureId }))
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        await runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL, FQPO_ENABLE_SIBLING_PLANS: '1' }))
      } finally {
        warnSpy.mockRestore()
      }

      const sibling = readSpine(runDir).source_accounting.find((entry) => entry.source === 'sibling_plans')
      expect(sibling.reason).toBe('resolver did not cite after 1 feedback round')
      expect(readTask(runDir)).toMatchObject({ phase2_5_sibling_feedback_round: 1, phase2_5_sibling_feedback_pending: false })
    } finally {
      if (previousBridge === undefined) delete process.env.SPAWN_BRIDGE
      else process.env.SPAWN_BRIDGE = previousBridge
    }
  })

  it('(e) malformed manifest -> fails before dispatch, existing spine untouched', async () => {
    const featureId = 'BCIN-GATE-E'
    const runDir = makeRunDir(base, featureId)
    const dir = join(runDir, 'context', `sibling_plans_${featureId}`)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '_fetch.json'), '{ not valid json')
    const originalSpine = { ...BASELINE_SPINE, feature_key: featureId, spine_contract_version: 2, sibling_manifest_digest: 'sha256:whatever' }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(originalSpine))
    const acceptedBindings = { bindings: [{ obligation_id: 'accepted-binding' }] }
    const acceptedReceipt = { status: 'accepted', feature_id: featureId, marker: 'accepted-receipt' }
    writeFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'), jsonBytes(acceptedBindings))
    writeFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'), jsonBytes(acceptedReceipt))
    await stageSpineCoverageBindingsAttempt(runDir, { bindings: [{ obligation_id: 'attempt-binding' }] })

    await expect(runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL })))
      .rejects.toThrow(/PHASE_2_5_SIBLING_MANIFEST_MALFORMED/)

    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(originalSpine)
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))).toEqual(acceptedBindings)
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'), 'utf8'))).toEqual(acceptedReceipt)
  })

  it('restores canonical bindings and receipt when review preparation fails after activation', async () => {
    const featureId = 'BCIN-BINDING-TX'
    const runDir = makeRunDir(base, featureId)
    const spine = { ...BASELINE_SPINE, feature_key: featureId }
    const acceptedBindings = { marker: 'accepted', bindings: [] }
    const acceptedReceipt = { status: 'accepted', feature_id: featureId, marker: 'accepted-receipt' }
    writeFileSync(join(runDir, 'coverage_spine.json'), jsonBytes(spine))
    writeFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'), jsonBytes(acceptedBindings))
    writeFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'), jsonBytes(acceptedReceipt))
    await stageSpineCoverageBindingsAttempt(runDir, { marker: 'attempt', bindings: [] })

    await expect(runPhase2_5Production(featureId, runDir, env({ FQPO_FEATURE_TYPE: NOT_APPLICABLE_DECL }), {
      beforeSpineCoverageReview: async () => { throw new Error('injected review failure') },
    })).rejects.toThrow('injected review failure')
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))).toEqual(acceptedBindings)
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'), 'utf8'))).toEqual(acceptedReceipt)
  })

  // I3 (adversarial review): test (c) above already proves the sibling-
  // provenance hard-fail on a FRESH-authoring re-entry (wasFinalized=false).
  // The gap this closes is the wasFinalized && rerunRequested (degradeV2)
  // combination — before the fix, since this spine has zero v1 (pre-002)
  // errors and the ONLY v2 error is the sibling-provenance one, the old
  // enforceSpineValidation would fold it into the generic v2Errors bucket and
  // degrade it to a loud warning (writing the bad spine to disk) instead of
  // hard-failing. Spec §8 states the fail rule unconditionally, with no
  // refine-re-entry carve-out.
  it('(f) sibling provenance error on a finalized re-entry (wasFinalized && rerunRequested) still HARD-FAILS -- never degrades to a warning', async () => {
    const featureId = 'BCIN-GATE-F'
    const runDir = makeRunDir(base, featureId, {
      current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
      feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'not-applicable',
    })
    // No sibling manifest at all -> the referenced token is unresolvable
    // against the current manifest state ("unknown-or-stale-generation").
    const TEN_VALUES = ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']
    const badSpine = {
      feature_key: featureId,
      spine_contract_version: 2,
      dimensions: [
        { id: 'metric-data-type', values: TEN_VALUES, source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' },
        { id: 'bad-sibling-dim', values: ['x'], source: 'sibling:999999#page (an unknown sibling page)', status: 'confirmed' },
      ],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: [
        { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
      ],
      source_accounting: [
        { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'skills/qa-plan-orchestrator/references/parity-map/X.json', reason: 'no capability_matrix slug' },
        { source: 'sibling_plans', outcome: 'not-applicable', evidence: 'output/x/context/sibling_plans_X/_fetch.json', reason: 'phase-1 sibling fetch produced no manifest' },
        { source: 'taxonomy_backstop', outcome: 'used', evidence: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' },
      ],
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(badSpine))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(runPhase2_5(featureId, runDir, env({ FQPO_FEATURE_TYPE: 'feature_type=enhancement capability_applicability=not-applicable' })))
        .rejects.toThrow(/PHASE_2_5_INVALID_SPINE[\s\S]*SPINE_SIBLING_PROVENANCE_INVALID/)
    } finally {
      warnSpy.mockRestore()
    }

    // The hard sibling-provenance bucket must never be swept into a
    // V2_ERRORS_DEGRADED warning, unlike the softer taxonomy/parity bucket.
    const degraded = warnSpy.mock.calls.map(([m]) => String(m)).filter((m) => m.includes('V2_ERRORS_DEGRADED'))
    expect(degraded.some((m) => /SPINE_SIBLING_PROVENANCE_INVALID/.test(m))).toBe(false)

    // Old spine preserved byte-for-byte -- the bad spine was never written.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(badSpine)
  })
})

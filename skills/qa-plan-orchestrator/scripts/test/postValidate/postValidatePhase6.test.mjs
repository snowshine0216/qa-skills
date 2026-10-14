// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase6.mjs
// (batch-8, Finding 2 fix). postValidatePhase6 wires validateFinalLayering
// into runValidations as the "phase6 final layering" check — a non-canonical
// top-layer label with no `top_layer_exception` comment must halt the
// phase. Neutralizing this check's `result` to `{ ok: true, failures: [] }`
// must turn this test red.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase6 } from '../../lib/postValidate/postValidatePhase6.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

// "Sorting" is deliberately NOT one of CANONICAL_TOP_LAYERS
// (layeringContracts/canonicalLayeringConstants.mjs) and carries no
// `top_layer_exception` comment — validateFinalLayering must reject it.
// Identical before/after content keeps every OTHER phase6 check (coverage
// preservation, journey synthesis, etc.) trivially satisfied so this test
// isolates the final-layering check specifically.
const DRAFT_WITH_NONCANONICAL_TOP_LAYER = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '',
].join('\n')

const QUALITY_DELTA = '## Verdict\n- return phase6\n'

async function buildFixture(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase6-layering-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), DRAFT_WITH_NONCANONICAL_TOP_LAYER)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), DRAFT_WITH_NONCANONICAL_TOP_LAYER)
  writeFileSync(join(runDir, 'context', `quality_delta_${featureId}.md`), QUALITY_DELTA)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase6 — final layering is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when the final draft uses a non-canonical top-layer label (no top_layer_exception escape hatch)', async () => {
    const featureId = 'TEST-6-LAYERING-NONCANONICAL'
    runDir = await buildFixture(featureId)
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase6(runDir, state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase6 must reject a non-canonical top-layer label').not.toBeNull()
    expect(caught.message).toContain('phase6 final layering')
    expect(caught.message).toContain('Final draft uses non-canonical top-layer label: Sorting')
    // ADR 0037 / #957: the shared plan-tree check also runs at phase 6.
    expect(caught.message).toContain('phase6 plan tree')
    expect(caught.message).toContain('Top layer "Sorting" is not an allowed layer.')
    // Legacy-inert: no coverage_ledger JSON risk machinery -> no risk traceability
    // failure and no traceability artifact.
    expect(caught.message).not.toContain('risk traceability')
    expect(existsSync(join(runDir, 'context', `risk_traceability_${featureId}.json`))).toBe(false)
  })
})

// Task 4 Step 5: phase6 risk traceability hard gate — required manual gates and
// non-direct P0/P1 risks block overall completion; uncovered P2/P3 risks need an
// approved deferred_coverage[] entry.
describe('postValidatePhase6 — risk traceability hard gate', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  const P0_RISK = {
    id: 'risk_1a2b3c4d',
    display_id: 'RISK-1',
    kind: 'state-transition',
    priority: 'P0',
    source_refs: ['jira_issue_TEST.md#outline-toggle'],
    preconditions: ['grid report open in outline mode'],
    transitions: ['uncheck the hierarchical sort checkbox'],
    boundaries: [],
    oracle: 'rows reorder into hierarchical sort order',
    coordinates: ['Library-Report/grid'],
    evidence_status: 'available',
  }

  const P2_RISK = {
    id: 'risk_5e6f7a8b',
    display_id: 'RISK-2',
    kind: 'boundary',
    priority: 'P2',
    source_refs: ['jira_issue_TEST.md#large-grid'],
    preconditions: [],
    transitions: [],
    boundaries: ['ten thousand row grid'],
    oracle: 'grid renders without truncation',
    coordinates: ['Library-Report/grid'],
    evidence_status: 'available',
  }

  it('halts when a P0 risk is only partial and an uncovered P2 risk has no approved deferral', async () => {
    const featureId = 'TEST-6-RISK-TRACE'
    runDir = await buildFixture(featureId)
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), JSON.stringify({
      risk_vectors: [P0_RISK, P2_RISK],
      id_migrations: [],
    }))
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase6(runDir, state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase6 must reject non-direct P0 and unapproved P2 deferral').not.toBeNull()
    expect(caught.message).toContain('phase6 risk traceability')
    expect(caught.message).toContain('RISK-1 (P0)')
    expect(caught.message).toContain('deferred_coverage')

    const artifact = JSON.parse(readFileSync(join(runDir, 'context', `risk_traceability_${featureId}.json`), 'utf8'))
    expect(artifact.rows.map((row) => row.risk_id)).toEqual(['risk_1a2b3c4d', 'risk_5e6f7a8b'])
  })

  it('an approved deferred_coverage[] entry clears the P2 risk (only the P0 failure remains)', async () => {
    const featureId = 'TEST-6-RISK-DEFERRED'
    runDir = await buildFixture(featureId)
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), JSON.stringify({
      risk_vectors: [P2_RISK],
      id_migrations: [],
      deferred_coverage: [{
        risk_id: 'risk_5e6f7a8b',
        estimated_cost: '2 browser-units',
        reason: 'boundary canary exceeds remaining P2 budget; accepted-risk per capacity review',
        approval_role: 'planner maintainer',
        approved_by: 'qa-architect',
      }],
    }))
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase6(runDir, state)
    } catch (err) {
      caught = err
    }

    // The fixture still fails final layering, but risk traceability itself passes:
    expect(caught).not.toBeNull()
    expect(caught.message).not.toContain('phase6 risk traceability')
    const artifact = JSON.parse(readFileSync(join(runDir, 'context', `risk_traceability_${featureId}.json`), 'utf8'))
    expect(artifact.rows[0]).toMatchObject({ risk_id: 'risk_5e6f7a8b', coverage: 'deferred' })
  })
})

// Task 4 (checklist 4, fix B1): deterministic Requires↔Provides fixture-
// capability compatibility gate, wired as a zero-or-one appended check
// (fixtureCompatibilityContract.mjs's buildFixtureCompatibilityCheck, mirroring
// buildSpineValidationChecks' zero-or-N pattern).
const PRE_REQUISITES_TABLE = [
  '## Pre-Requisites',
  '',
  '### Test Fixtures',
  '| Name | Shape | Purpose |',
  '| --- | --- | --- |',
].join('\n')

const DRAFT_UNSATISFIED_CAPABILITY = [
  PRE_REQUISITES_TABLE,
  '| DSH_BasicGrid | grid | tests |',
  'Fixture: DSH_BasicGrid',
  'Provides fixture capabilities: column-axis',
  '',
  '- EndToEnd',
  '    * <P1> Reorder rows on DSH_BasicGrid',
  '        - Requires fixture capabilities: row-axis',
  '        - Open DSH_BasicGrid',
  '            - Drag a row',
  '                - Row order updates',
  '',
].join('\n')

const DRAFT_SATISFIED_CAPABILITY = [
  PRE_REQUISITES_TABLE,
  '| DSH_BasicGrid | grid | tests |',
  'Fixture: DSH_BasicGrid',
  'Provides fixture capabilities: column-axis; axis-cardinality=3',
  '',
  '- EndToEnd',
  '    * <P1> Reorder columns on DSH_BasicGrid',
  '        - Requires fixture capabilities: column-axis; axis-cardinality>=2',
  '        - Open DSH_BasicGrid',
  '            - Drag the third column left',
  '                - Column order updates',
  '',
].join('\n')

const DRAFT_NO_ANNOTATIONS = [
  '- EndToEnd',
  '    * <P1> Open the dashboard',
  '        - Open the dashboard',
  '            - Dashboard loads',
  '',
].join('\n')

async function buildFixtureCompatFixture(featureId, draft) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase6-fixture-compat-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), draft)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), draft)
  writeFileSync(join(runDir, 'context', `quality_delta_${featureId}.md`), QUALITY_DELTA)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

function readPostValidationRecord(runDir, phaseId) {
  return JSON.parse(readFileSync(join(runDir, 'eval', `${phaseId}_post_validation.json`), 'utf8'))
}

describe('postValidatePhase6 — fixture capability compatibility (Task 4, C4)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts and names the unmet fixture capability when no referenced fixture satisfies a scenario requirement', async () => {
    const featureId = 'TEST-6-FIXTURE-COMPAT-UNSATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_UNSATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase6(runDir, state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase6 must reject an unsatisfied fixture-capability requirement').not.toBeNull()
    expect(caught.message).toContain('phase6 fixture capability compatibility')
    expect(caught.message).toContain('DSH_BasicGrid [row-axis(absent)]')
  })

  it('appends an ok:true entry to the post-validation record when the requirement is satisfied', async () => {
    const featureId = 'TEST-6-FIXTURE-COMPAT-SATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_SATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    // Other phase6 checks (final layering, e2e minimum, etc.) may still fail
    // against this minimal draft — irrelevant here; only OUR check's own
    // entry in the post-validation record is under test.
    try {
      await postValidatePhase6(runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase6')
    const entry = record.validators.find((v) => v.name === 'phase6_fixture_capability_compatibility')
    expect(entry, 'fixture capability compatibility check must be wired into phase6').toBeDefined()
    expect(entry.ok).toBe(true)
    expect(entry.failures).toEqual([])
  })

  it('appends zero fixture-capability checks for a plan with no capability annotations (backward compatible)', async () => {
    const featureId = 'TEST-6-FIXTURE-COMPAT-ZERO-ANNOTATION'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_NO_ANNOTATIONS)
    const state = await loadState(featureId, runDir)

    try {
      await postValidatePhase6(runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase6')
    const entry = record.validators.find((v) => v.name === 'phase6_fixture_capability_compatibility')
    expect(entry, 'a zero-annotation plan must append zero fixture-capability checks').toBeUndefined()
  })
})

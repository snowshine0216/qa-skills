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

  it('halts when the final draft uses a non-canonical top-layer label with no exception comment', async () => {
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
    expect(caught.message).toContain('Final draft uses non-canonical top-layer label without exception comment: Sorting')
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

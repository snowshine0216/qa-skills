// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase5a.mjs
// (batch-8, Finding 2 fix). postValidatePhase5a wires
// validateCoveragePreservationAudit into runValidations as the "phase5a
// coverage preservation audit" check — a phase4b scenario silently missing
// from the phase5a draft, with no matching row in the review notes'
// `## Coverage Preservation Audit` table, must halt the phase. Neutralizing
// this check's `result` to `{ ok: true, failures: [] }` (the exact mutation
// the reviewer applied to phase5b's sibling check) must turn this test red.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase5a } from '../../lib/postValidate/postValidatePhase5a.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

const TWO_SCENARIOS = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '        - <P1> scenario beta',
  '            - Applies to: Library-Report/grid',
  '            - step beta',
  '',
].join('\n')

const ONE_SCENARIO_SILENTLY_DROPPED = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '',
].join('\n')

const REVIEW_NOTES_NO_AUDIT_ROW = '# Review Notes\n\nNo coverage preservation audit table supplied.\n'
const REVIEW_DELTA_RETURN = '## Final Disposition\n- return phase5a\n'

async function buildFixture(featureId, { afterDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5a-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), TWO_SCENARIOS)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'context', `review_notes_${featureId}.md`), REVIEW_NOTES_NO_AUDIT_ROW)
  writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), REVIEW_DELTA_RETURN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase5a — coverage preservation audit is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when phase5a silently drops a phase4b scenario with no audit row', async () => {
    const featureId = 'TEST-5A-COVERAGE-DROP'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5a must reject a silent scenario drop with no audit row').not.toBeNull()
    expect(caught.message).toContain('phase5a coverage preservation audit')
    expect(caught.message).toContain('## Coverage Preservation Audit is required')
  })

  it('a legacy run (no coverage_ledger JSON risk machinery) never fails risk traceability', async () => {
    const featureId = 'TEST-5A-LEGACY-INERT'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught).not.toBeNull()
    expect(caught.message).not.toContain('risk traceability')
    expect(existsSync(join(runDir, 'context', `risk_traceability_${featureId}.json`))).toBe(false)
  })
})

// Task 4 Step 5: the risk traceability hard gate. When the coverage ledger
// carries risk_vectors[], every P0/P1 risk must be DIRECT through a verified
// route before `accept` — a scenario that merely references the risk id without
// carrying its precondition/transition/typed oracle is `partial` and blocks.
describe('postValidatePhase5a — risk traceability hard gate', () => {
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

  const PARTIAL_RISK_REFS_DRAFT = [
    '- Sorting',
    '    - Ascending',
    '        - <P1> scenario alpha',
    '            - Applies to: Library-Report/grid',
    '            - Risk refs: risk_1a2b3c4d',
    '            - step alpha',
    '',
  ].join('\n')

  it('halts when a P0 risk vector has only partial coverage, and writes the traceability artifact', async () => {
    const featureId = 'TEST-5A-RISK-TRACE'
    runDir = await buildFixture(featureId, { afterDraft: PARTIAL_RISK_REFS_DRAFT })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), PARTIAL_RISK_REFS_DRAFT)
    writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), '## Final Disposition\n- accept\n')
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), JSON.stringify({ risk_vectors: [P0_RISK], id_migrations: [] }))

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5a must reject a partial-only P0 risk').not.toBeNull()
    expect(caught.message).toContain('phase5a risk traceability')
    expect(caught.message).toContain('RISK-1 (P0)')
    expect(caught.message).toContain('## Risk Traceability Audit')

    const artifact = JSON.parse(readFileSync(join(runDir, 'context', `risk_traceability_${featureId}.json`), 'utf8'))
    expect(artifact.rows).toHaveLength(1)
    expect(artifact.rows[0]).toMatchObject({ risk_id: 'risk_1a2b3c4d', coverage: 'partial', scenario_titles: ['scenario alpha'] })
    expect(typeof artifact.rows[0].reason).toBe('string')
  })
})

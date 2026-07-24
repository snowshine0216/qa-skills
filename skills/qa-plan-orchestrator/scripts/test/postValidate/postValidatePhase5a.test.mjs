// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase5a.mjs
// (batch-8, Finding 2 fix). postValidatePhase5a wires
// validateCoveragePreservationAudit into runValidations as the "phase5a
// coverage preservation audit" check — a phase4b scenario silently missing
// from the phase5a draft, with no matching row in the review notes'
// `## Coverage Preservation Audit` table, must halt the phase. Neutralizing
// this check's `result` to `{ ok: true, failures: [] }` (the exact mutation
// the reviewer applied to phase5b's sibling check) must turn this test red.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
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
})

// Task 4 (checklist 4, fix B1): deterministic Requires↔Provides fixture-
// capability compatibility gate, wired as a zero-or-one appended check
// (fixtureCompatibilityContract.mjs's buildFixtureCompatibilityCheck).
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

// Disposition = accept, so postValidatePhase5a's no-diff gate is satisfied
// even with before === after — isolates every OTHER phase5a check's outcome
// from this describe block's assertions (only the fixture-capability check's
// own record entry is under test).
const REVIEW_DELTA_ACCEPT = '## Final Disposition\n- accept\n'

async function buildFixtureCompatFixture(featureId, draft) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5a-fixture-compat-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), draft)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), draft)
  writeFileSync(join(runDir, 'context', `review_notes_${featureId}.md`), REVIEW_NOTES_NO_AUDIT_ROW)
  writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), REVIEW_DELTA_ACCEPT)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

function readPostValidationRecord(runDir, phaseId) {
  return JSON.parse(readFileSync(join(runDir, 'eval', `${phaseId}_post_validation.json`), 'utf8'))
}

describe('postValidatePhase5a — fixture capability compatibility (Task 4, C4)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts and names the unmet fixture capability when no referenced fixture satisfies a scenario requirement', async () => {
    const featureId = 'TEST-5A-FIXTURE-COMPAT-UNSATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_UNSATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5a must reject an unsatisfied fixture-capability requirement').not.toBeNull()
    expect(caught.message).toContain('phase5a fixture capability compatibility')
    expect(caught.message).toContain('DSH_BasicGrid [row-axis(absent)]')
  })

  it('appends an ok:true entry to the post-validation record when the requirement is satisfied', async () => {
    const featureId = 'TEST-5A-FIXTURE-COMPAT-SATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_SATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    try {
      await postValidatePhase5a(featureId, runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase5a')
    const entry = record.validators.find((v) => v.name === 'phase5a_fixture_capability_compatibility')
    expect(entry, 'fixture capability compatibility check must be wired into phase5a').toBeDefined()
    expect(entry.ok).toBe(true)
    expect(entry.failures).toEqual([])
  })

  it('appends zero fixture-capability checks for a plan with no capability annotations (backward compatible)', async () => {
    const featureId = 'TEST-5A-FIXTURE-COMPAT-ZERO-ANNOTATION'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_NO_ANNOTATIONS)
    const state = await loadState(featureId, runDir)

    try {
      await postValidatePhase5a(featureId, runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase5a')
    const entry = record.validators.find((v) => v.name === 'phase5a_fixture_capability_compatibility')
    expect(entry, 'a zero-annotation plan must append zero fixture-capability checks').toBeUndefined()
  })
})

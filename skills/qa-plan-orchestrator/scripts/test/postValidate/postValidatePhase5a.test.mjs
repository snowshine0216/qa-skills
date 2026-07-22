// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase5a.mjs
// (batch-8, Finding 2 fix). postValidatePhase5a wires
// validateCoveragePreservationAudit into runValidations as the "phase5a
// coverage preservation audit" check — a phase4b scenario silently missing
// from the phase5a draft, with no matching row in the review notes'
// `## Coverage Preservation Audit` table, must halt the phase. Neutralizing
// this check's `result` to `{ ok: true, failures: [] }` (the exact mutation
// the reviewer applied to phase5b's sibling check) must turn this test red.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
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

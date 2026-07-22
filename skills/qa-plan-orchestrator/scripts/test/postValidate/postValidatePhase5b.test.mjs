// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase5b.mjs
// (batch-8, Finding 2 fix — this is the reviewer's named worst case). Line
// ~48 wires validateDraftCoveragePreservation into runValidations as the
// "phase5b reviewed coverage preservation" check. The reviewer proved that
// neutralizing this exact check's `result` to `{ ok: true, failures: [] }`
// left the WHOLE 405-file / 3930-test batch-8 suite green — a phase5a
// scenario silently missing from the phase5b checkpoint draft, with no
// audit sidecar entry, must halt the phase. This test must go red under
// that same mutation.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase5b } from '../../lib/postValidate/postValidatePhase5b.mjs'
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

const CHECKPOINT_AUDIT = '# Checkpoint Audit\n\nNothing flagged.\n'
const CHECKPOINT_DELTA_RETURN = '## Final Disposition\n- return phase5b\n'

async function buildFixture(featureId, { afterDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5b-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), TWO_SCENARIOS)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), CHECKPOINT_AUDIT)
  writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), CHECKPOINT_DELTA_RETURN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase5b — reviewed coverage preservation is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when phase5b silently drops a phase5a scenario with no audit sidecar entry', async () => {
    const featureId = 'TEST-5B-COVERAGE-DROP'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })

    let caught = null
    try {
      await postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5b must reject a silent scenario drop with no audit sidecar entry').not.toBeNull()
    expect(caught.message).toContain('phase5b reviewed coverage preservation')
    expect(caught.message).toContain('silent coverage regression detected for prior reviewed scenario')
    expect(caught.message).toContain('scenario beta')
  })
})

// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase4c.mjs
// (batch-8, Finding 2 fix). postValidatePhase4c wires
// validateDraftCoveragePreservation into runValidations as the "phase4c
// coverage preservation" check — a scenario present in the phase4a candidate
// but silently missing from the phase4c compressed draft, with no
// coverage_preservation_audit_phase4c_r1.json entry justifying the removal,
// must halt the phase. This is the exact class of bug the reviewer proved
// batch-8's suite couldn't catch: neutralizing this check's `result` to
// `{ ok: true, failures: [] }` must turn this test file red.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase4c } from '../../lib/postValidate/postValidatePhase4c.mjs'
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

async function buildFixture(featureId, { compressedDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase4c-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), TWO_SCENARIOS)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'), compressedDraft)
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), '# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  const state = await loadState(featureId, runDir)
  return { runDir, state }
}

describe('postValidatePhase4c — coverage preservation is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when phase4c silently drops a phase4a scenario with no audit sidecar entry', async () => {
    const featureId = 'TEST-4C-COVERAGE-DROP'
    ;({ runDir } = await buildFixture(featureId, { compressedDraft: ONE_SCENARIO_SILENTLY_DROPPED }))

    let caught = null
    try {
      await postValidatePhase4c(featureId, runDir, (await loadState(featureId, runDir)))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase4c must reject a silent scenario drop').not.toBeNull()
    expect(caught.message).toContain('phase4c coverage preservation')
    expect(caught.message).toContain('silent coverage regression detected for prior reviewed scenario')
    expect(caught.message).toContain('scenario beta')
  })

  it('completes cleanly when every phase4a scenario survives into the compressed draft', async () => {
    const featureId = 'TEST-4C-COVERAGE-KEPT'
    ;({ runDir } = await buildFixture(featureId, { compressedDraft: TWO_SCENARIOS }))

    await expect(postValidatePhase4c(featureId, runDir, (await loadState(featureId, runDir)))).resolves.toBeUndefined()
  })
})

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
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  postValidatePhase5b,
  resolveAcceptedPhase5bDraftPath,
} from '../../lib/postValidate/postValidatePhase5b.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import {
  FOUNDATIONAL_CHECK_IDS,
  evaluateFoundationalReadiness,
} from '../../lib/reviewContracts/foundationalReadinessContract.mjs'
import { writeFoundationalReadinessCertificate } from '../../lib/reviewContracts/foundationalReadinessStore.mjs'
import { buildFoundationalEvidenceInputs } from '../../lib/reviewContracts/foundationalEvidenceInputs.mjs'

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

describe('resolveAcceptedPhase5bDraftPath', () => {
  it('advances a stale Phase 5a pointer when reconciliation made no rewrite', () => {
    expect(resolveAcceptedPhase5bDraftPath({
      draftPath: '/run/drafts/qa_plan_phase5b_r1.md',
      reconciledDraftPath: null,
    })).toBe('/run/drafts/qa_plan_phase5b_r1.md')
  })

  it('keeps an explicit reconciled Phase 5b rewrite', () => {
    expect(resolveAcceptedPhase5bDraftPath({
      draftPath: '/run/drafts/qa_plan_phase5b_r1.md',
      reconciledDraftPath: '/run/drafts/qa_plan_phase5b_r1_reconciled.md',
    })).toBe('/run/drafts/qa_plan_phase5b_r1_reconciled.md')
  })
})

async function buildFixture(featureId, { afterDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5b-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), TWO_SCENARIOS)
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  writeFileSync(ledgerPath, '{"candidates":[]}\n')
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), CHECKPOINT_AUDIT)
  writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), CHECKPOINT_DELTA_RETURN)
  writeFileSync(join(runDir, 'context', `review_notes_${featureId}.md`), 'review notes\n')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  const input = {
    featureId,
    draftPath: join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'),
    draftContent: TWO_SCENARIOS,
    ledgerPath,
    ledgerContent: '{"candidates":[]}\n',
    evidenceInputs: await buildFoundationalEvidenceInputs({
      runDir, featureId, round: 1,
      beforePath: join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'),
      reviewNotesPath: join(runDir, 'context', `review_notes_${featureId}.md`),
    }),
    results: Object.fromEntries(FOUNDATIONAL_CHECK_IDS.map((id) => [id, { ok: true, failures: [] }])),
  }
  await writeFoundationalReadinessCertificate({
    runDir,
    input,
    readiness: evaluateFoundationalReadiness(input),
  })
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

  it('prefers immutable round artifacts over conflicting legacy stable paths', async () => {
    const featureId = 'TEST-5B-ROUND-PATH'
    runDir = await buildFixture(featureId, { afterDraft: TWO_SCENARIOS })
    writeFileSync(
      join(runDir, 'context', `checkpoint_audit_${featureId}_phase5b_r1.md`),
      CHECKPOINT_AUDIT
    )
    writeFileSync(
      join(runDir, 'context', `checkpoint_delta_${featureId}_phase5b_r1.md`),
      '## Final Disposition\n- accept\n'
    )

    let caught = null
    try {
      await postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught?.message || '').not.toContain('phase5b-no-diff')
  })

  it('archives both agent outputs when a return verdict produced no draft change', async () => {
    const featureId = 'TEST-5B-NO-DIFF-ARCHIVE'
    runDir = await buildFixture(featureId, { afterDraft: TWO_SCENARIOS })
    const reviewOutput = join(runDir, 'phase5b_review_output_r1.md')
    const refactorOutput = join(runDir, 'phase5b_refactor_output_r1.md')
    writeFileSync(reviewOutput, '## Review Summary\n')
    writeFileSync(refactorOutput, '## Refactor Summary\n')

    await expect(
      postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir))
    ).rejects.toThrow(/phase5b-no-diff/)

    expect(existsSync(reviewOutput)).toBe(false)
    expect(existsSync(refactorOutput)).toBe(false)
  })
})

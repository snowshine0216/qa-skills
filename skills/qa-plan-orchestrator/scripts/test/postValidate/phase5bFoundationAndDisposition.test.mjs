import { describe, it, expect, afterEach, vi } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  postValidatePhase5b,
  resolveAcceptedPhase5bDraftPath,
} from "../../lib/postValidate/postValidatePhase5b.mjs"
import { Phase5bReviewReturn } from "../../lib/postValidate/phase5bCompletionPolicy.mjs"
import { claimsFromProposals } from "../../lib/clarification/closedClaims.mjs"
import { joinCoverings } from "../../lib/clarification/coveringJoin.mjs"
import { claimKeyFor } from "../../lib/clarification/identity.mjs"
import { COMPOSE, HASH, closedCoreProposals } from "../clarification/fixtures.mjs"
import { loadState } from "../../lib/workflowState/runStateIO.mjs"
import {
  FOUNDATIONAL_CHECK_IDS,
  evaluateFoundationalReadiness,
} from "../../lib/reviewContracts/foundationalReadinessContract.mjs"
import { writeFoundationalReadinessCertificate } from "../../lib/reviewContracts/foundationalReadinessStore.mjs"
import { buildFoundationalEvidenceInputs } from "../../lib/reviewContracts/foundationalEvidenceInputs.mjs"
import { TWO_SCENARIOS, ONE_SCENARIO_SILENTLY_DROPPED, CHECKPOINT_AUDIT, ACCEPTING_CHECKPOINT_AUDIT, ACCEPTING_CHECKPOINT_DELTA, buildFixture, RETURNING_CHECKPOINT_DELTA, HUMAN_PRODUCT_DRAFT, COVERING_AFTER_DRAFT, seedSimplifiedAcceptRun } from "./fixtures/phase5b.mjs"

describe('postValidatePhase5b — foundation gate follows the generator stamp', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('comprehensive without a cert throws HALT_PHASE5_FOUNDATION_DRIFT', async () => {
    const featureId = 'TEST-5B-FOUNDATION-COMP'
    runDir = mkdtempSync(join(tmpdir(), 'phase5b-foundation-comp-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }))

    await expect(postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir)))
      .rejects.toThrow(/HALT_PHASE5_FOUNDATION_DRIFT/)
  })

  it('simplified without a cert or ledger completes 5b post-validation', async () => {
    const featureId = 'TEST-5B-FOUNDATION-SIMP'
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    runDir = mkdtempSync(join(tmpdir(), 'phase5b-foundation-simp-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: featureId,
      generator: 'simplified',
    }))
    const executableDraft = [
      '- Sorting',
      '    - Ascending',
      '        - <P1> scenario alpha',
      '            - Applies to: Library-Report/grid',
      '            - Open the grid and sort ascending',
      '                - Rows appear in ascending order',
      '        - <P1> scenario beta',
      '            - Applies to: Library-Report/grid',
      '            - Open the grid and sort descending',
      '                - Rows appear in descending order',
      '',
    ].join('\n')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), executableDraft)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), executableDraft)
    writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), ACCEPTING_CHECKPOINT_AUDIT)
    writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), ACCEPTING_CHECKPOINT_DELTA)
    try {
      await expect(postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir)))
        .resolves.toBeUndefined()
      expect(logSpy).toHaveBeenCalledWith('PHASE_5B_COMPLETE')
      expect(existsSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`))).toBe(false)
      expect(existsSync(join(runDir, 'context', `foundational_readiness_${featureId}.json`))).toBe(false)
    } finally {
      logSpy.mockRestore()
    }
  })

  it('cannot accept generic actions through a passing checkpoint audit', async () => {
    const featureId = 'TEST-5B-GENERIC-ACTION'
    runDir = mkdtempSync(join(tmpdir(), 'phase5b-generic-action-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: featureId,
      generator: 'simplified',
    }))
    const genericDraft = [
      '- Core Functional Flows',
      '    - Save filter',
      '        - <P1> Save a selected qualification',
      '            - Exercise the source-backed change on the named product surface with the applicable fixture and supported user.',
      '                - The saved filter contains the selected qualification.',
      '',
    ].join('\n')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), genericDraft)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), genericDraft)
    writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), ACCEPTING_CHECKPOINT_AUDIT)
    writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), ACCEPTING_CHECKPOINT_DELTA)
    writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}_phase5b_r1.md`), ACCEPTING_CHECKPOINT_AUDIT)
    writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}_phase5b_r1.md`), ACCEPTING_CHECKPOINT_DELTA)
    writeFileSync(join(runDir, 'phase5b_review_output_r1.md'), '## Review Complete\n')
    writeFileSync(join(runDir, 'phase5b_refactor_output_r1.md'), '## Refactor Complete\n')

    await expect(postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir)))
      .rejects.toThrow(/phase5b executable steps.*GENERIC_ACTION/)
  })
})

describe('postValidatePhase5b — completion announcement follows disposition', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('throws Phase5bReviewReturn on return phase5b and does not print PHASE_5B_COMPLETE', async () => {
    const featureId = 'TEST-5B-RETURN-NO-COMPLETE'
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    runDir = mkdtempSync(join(tmpdir(), 'phase5b-return-complete-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: featureId,
      generator: 'simplified',
    }))
    const beforeDraft = [
      '- Sorting',
      '    - Ascending',
      '        - <P1> scenario alpha',
      '            - Applies to: Library-Report/grid',
      '            - Open the grid and sort ascending',
      '                - Rows appear in ascending order',
      '        - <P1> scenario beta',
      '            - Applies to: Library-Report/grid',
      '            - Open the grid and sort descending',
      '                - Rows appear in descending order',
      '',
    ].join('\n')
    const afterDraft = [
      '- Sorting',
      '    - Ascending',
      '        - <P1> scenario alpha',
      '            - Applies to: Library-Report/grid',
      '            - Open the grid and sort ascending',
      '                - Rows appear in ascending order',
      '        - <P1> scenario beta',
      '            - Applies to: Library-Report/grid',
      '            - Open the grid and sort descending',
      '                - Rows appear in descending order after the checkpoint rewrite',
      '',
    ].join('\n')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), beforeDraft)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), afterDraft)
    writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), ACCEPTING_CHECKPOINT_AUDIT)
    writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), RETURNING_CHECKPOINT_DELTA)

    try {
      await expect(postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir)))
        .rejects.toBeInstanceOf(Phase5bReviewReturn)
      expect(logSpy).not.toHaveBeenCalledWith('PHASE_5B_COMPLETE')
    } finally {
      logSpy.mockRestore()
    }
  })
})

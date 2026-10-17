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

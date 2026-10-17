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

describe('postValidatePhase5b — clarification covering is a 5b gate', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('throws on accept when closed claims have no covering pair and does not print PHASE_5B_COMPLETE', async () => {
    const featureId = 'TEST-5B-COVERING-MISSING'
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    runDir = seedSimplifiedAcceptRun(featureId, HUMAN_PRODUCT_DRAFT)

    try {
      await expect(postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir)))
        .rejects.toThrow(/phase5b clarification covering|no covering/)
      expect(logSpy).not.toHaveBeenCalledWith('PHASE_5B_COMPLETE')
    } finally {
      logSpy.mockRestore()
    }
  })

  it('accepts a draft with human P0 persist leaves and dedicated covering pairs', async () => {
    const featureId = 'TEST-5B-COVERING-PRESENT'
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    runDir = seedSimplifiedAcceptRun(featureId, COVERING_AFTER_DRAFT)
    const claims = claimsFromProposals(closedCoreProposals(), {}, featureId)

    try {
      await expect(postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir)))
        .resolves.toBeUndefined()
      expect(logSpy).toHaveBeenCalledWith('PHASE_5B_COMPLETE')
      expect(joinCoverings({ featureId, planText: COVERING_AFTER_DRAFT, claims }).ok).toBe(true)
    } finally {
      logSpy.mockRestore()
    }
  })
})

it('phase5b wording consumes complete current technical occupancy without changing native bytes', async () => {
  const { readFile, rm } = await import('node:fs/promises')
  const { writeProjectionPacket, technicalOccupancyFixture } = await import("../spineEvidence/fixtures/projectionFixture.mjs")
  const fixture = technicalOccupancyFixture()
  const runDir = await buildFixture('FIX-1', { afterDraft: fixture.planText })
  try {
    const packet = await writeProjectionPacket(runDir, { fixture })
    writeFileSync(join(runDir, 'drafts/qa_plan_phase5b_r1.md'), packet.planText)
    writeFileSync(join(runDir, 'drafts/qa_plan_phase4_5_r1.md'), TWO_SCENARIOS)
    const state = await loadState('FIX-1', runDir)
    Object.assign(state.task, { generator: 'simplified', spine_coverage_contract_version: 1 })
    await postValidatePhase5b('FIX-1', runDir, state).catch(() => {})
    const record = JSON.parse(await readFile(join(runDir, 'eval/phase5b_post_validation.json'), 'utf8'))
    expect(record.validators.find(row => row.name === 'phase5b_executable_steps')).toMatchObject({ ok: true, failures: [] })
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

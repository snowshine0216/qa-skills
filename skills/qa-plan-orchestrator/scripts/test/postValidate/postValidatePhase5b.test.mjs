// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase5b.mjs
// (batch-8, Finding 2 fix — this is the reviewer's named worst case). Line
// ~48 wires validateDraftCoveragePreservation into runValidations as the
// "phase5b reviewed coverage preservation" check. The reviewer proved that
// neutralizing this exact check's `result` to `{ ok: true, failures: [] }`
// left the WHOLE 405-file / 3930-test batch-8 suite green — a phase5a
// scenario silently missing from the phase5b checkpoint draft, with no
// audit sidecar entry, must halt the phase. This test must go red under
// that same mutation.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  postValidatePhase5b,
  resolveAcceptedPhase5bDraftPath,
} from '../../lib/postValidate/postValidatePhase5b.mjs'
import { Phase5bReviewReturn } from '../../lib/postValidate/phase5bCompletionPolicy.mjs'
import { claimsFromProposals } from '../../lib/clarification/closedClaims.mjs'
import { joinCoverings } from '../../lib/clarification/coveringJoin.mjs'
import { claimKeyFor } from '../../lib/clarification/identity.mjs'
import { COMPOSE, HASH, closedCoreProposals } from '../clarification/fixtures.mjs'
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

const ACCEPTING_CHECKPOINT_AUDIT = [
  '## Checkpoint Summary',
  '| group | checkpoint | status | evidence | required_action |',
  '| --- | --- | --- | --- | --- |',
  ...Array.from({ length: 17 }, (_, index) => (
    `| quality | Checkpoint ${index + 1} | pass | 4.5 draft | none |`
  )),
  '| readiness | supporting_context_and_gap_readiness | pass | no supporting issues requested | none |',
  '',
  '## Release Recommendation',
  '',
  '- Ship after the 4.5 draft checkpoint pass.',
  '',
].join('\n')

const ACCEPTING_CHECKPOINT_DELTA = [
  '## Blocking Checkpoint Resolution',
  '- none',
  '## Advisory Checkpoint Resolution',
  '- none',
  '## Final Disposition',
  '- accept',
  '',
].join('\n')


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

const RETURNING_CHECKPOINT_DELTA = [
  '## Blocking Checkpoint Resolution',
  '- none',
  '## Advisory Checkpoint Resolution',
  '- none',
  '## Final Disposition',
  '- return phase5b',
  '',
].join('\n')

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

const COMPOSE_KEY = claimKeyFor({
  coverage_coordinates: [COMPOSE],
  trigger: [HASH.trigger],
  affected_property: 'clock_label',
})

const HUMAN_PRODUCT_DRAFT = [
  '- Sorting',
  '    - Persist',
  '        * <P0> Saved filter remains listed',
  '            - Applies to: Library-Report/grid',
  '            - Save the filter as a standalone filter',
  '                - The saved filter remains listed as a standalone filter',
  '        * <P1> Public Filters folder still lists the saved filter',
  '            - Applies to: Library-Report/grid',
  '            - Open Public Filters after saving',
  '                - The saved filter remains listed as a standalone filter',
  '',
].join('\n')

const COVERING_AFTER_DRAFT = [
  '- Sorting',
  '    - Persist',
  '        * <P0> Saved filter remains listed',
  '            - Applies to: Library-Report/grid',
  '            - Save the filter as a standalone filter',
  '                - The saved filter remains listed as a standalone filter',
  '    - Clarification covering',
  `        * <P3> Covering ${COMPOSE_KEY}`,
  '            - Applies to: Overlay-Canvas/compose',
  '            - Open the widget',
  '                - Clock label: appear Clock label',
  '',
].join('\n')

function seedSimplifiedAcceptRun(featureId, afterDraft) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5b-covering-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: featureId,
    generator: 'simplified',
  }))
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), ACCEPTING_CHECKPOINT_AUDIT)
  writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), ACCEPTING_CHECKPOINT_DELTA)
  writeFileSync(
    join(runDir, 'clarification', 'candidate_claims.json'),
    `${JSON.stringify(closedCoreProposals(), null, 2)}\n`,
  )
  return runDir
}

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

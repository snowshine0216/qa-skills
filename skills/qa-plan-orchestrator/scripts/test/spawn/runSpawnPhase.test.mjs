// Mirrored leaf test for scripts/lib/spawn/runSpawnPhase.mjs (batch-8,
// spawn/CLI domain seam). This leaf owns the codebase's second
// `instanceof OrchestratorSpawnSignal` catch site (repairPoisonedCacheOnError)
// — see the module's own header comment on the high-risk-move invariant.
// The signal-propagation bypass paths (fresh signal / decided max-attempts
// error / genuine repair, all over a CACHED resume) are already
// characterized in scripts/test/runPhase.test.mjs's
// "repairPoisonedCacheOnError — OrchestratorSpawnSignal/OrchestratorMaxAttemptsError
// bypass" describe block (imported via the runPhase.mjs facade). This file
// adds the leaf's own mirrored coverage plus the one combination that suite
// does not exercise: a plain Error over a FRESH (non-cached) dispatch, where
// the repair wrapper must do nothing at all — no archive, no extra attempt,
// no round feedback — because "cachedResume entries only" (the header
// comment's own scoping) means a fresh dispatch has nothing cached to repair.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSpawnPhase } from '../../lib/spawn/runSpawnPhase.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { reviewRoundPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'
import { Phase5aReviewReturn } from '../../lib/postValidate/phase5aCompletionPolicy.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { frozenRuntimeDigest } from '../../lib/frozenEvidence/runtime.mjs'

vi.mock('../../lib/spawnAgents.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual }
})

vi.mock('../../lib/reviewLoop/runReviewRefactorRound.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual }
})

vi.mock('../../lib/postValidate/runPostValidation.mjs', () => ({ runPostValidation: vi.fn().mockResolvedValue(undefined) }))

async function withEnvOverride(overrides, fn) {
  const previous = {}
  for (const [k, v] of Object.entries(overrides)) {
    previous[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = String(v)
  }
  try {
    await fn()
  } finally {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

function buildFixture(featureId, taskOverrides) {
  const runDir = mkdtempSync(join(tmpdir(), 'run-spawn-phase-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, ...taskOverrides }, null, 2))
  return runDir
}

const PHASE5A_BASELINE_DRAFT = [
  '- Core',
  '    - Flow',
  '        - <P1> original',
  '            - verify original',
  '',
].join('\n')

const PHASE5A_REVISED_DRAFT = [
  '- Core',
  '    - Flow',
  '        - <P1> revised',
  '            - verify revised',
  '',
].join('\n')

function writeCompletePhase5aRound1(runDir, featureId) {
  const paths = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round: 1 })
  writeFileSync(join(runDir, 'context', `artifact_lookup_${featureId}.md`), '# Lookup\n')
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), PHASE5A_BASELINE_DRAFT)
  writeFileSync(paths.reviewOutput, '## Review Summary\n- BF-1\n')
  writeFileSync(paths.reviewNotes, '## Blocking Findings\n- BF-1\n')
  writeFileSync(paths.reviewDelta, '## Final Disposition\n- return phase5a\n')
  writeFileSync(paths.refactorOutput, '## Refactor Summary\n- BF-1 resolved\n')
  writeFileSync(paths.draft, PHASE5A_REVISED_DRAFT)
  return paths
}

describe('runSpawnPhase — already-complete gate resets the attempts counter', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('phase4a already past current_phase: logs PHASE_ALREADY_COMPLETE and resets phase4a_attempts to 0', async () => {
    const featureId = 'TEST-SPAWN-ALREADY-COMPLETE'
    runDir = buildFixture(featureId, {
      current_phase: 'phase_4c_compress', // past phase_4a_subcategory_draft in PHASE_ORDER
      phase4a_attempts: 3,
    })
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      await expect(runSpawnPhase(featureId, runDir, 'phase4a')).resolves.toBeUndefined()
    })

    expect(logSpy.mock.calls.some((c) => c[0] === 'PHASE_ALREADY_COMPLETE: phase4a')).toBe(true)
    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(taskAfter.phase4a_attempts).toBe(0)
  })
})

describe('runSpawnPhase — phase5a no longer gates on a dispatch mode', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  // Phases 5a/5b use a split review pattern: the subagent writes findings and the
  // orchestrator applies them into the output draft. That once needed a guard,
  // because an inline dispatch mode had no apply-fixes step and would leave the
  // draft unwritten. Dispatch is orchestrator-only now (CLAUDE.md "Spawn Bridge"),
  // so the guard was a tautology — and its removal must not turn a real
  // prerequisite failure into a pass, which is what this asserts.
  it('reaches its own prerequisite checks instead of rejecting on a dispatch mode', async () => {
    const featureId = 'TEST-SPAWN-PHASE5A-PREREQ'
    runDir = buildFixture(featureId, { current_phase: 'phase_4b_top_category_draft' })

    let caught = null
    try {
      await runSpawnPhase(featureId, runDir, 'phase5a')
    } catch (err) {
      caught = err
    }

    expect(caught, 'phase5a must still refuse an incomplete run').not.toBeNull()
    expect(caught.message).toMatch(/prerequisite/i)
  })
})

describe('runSpawnPhase — frozen Phase 1 public boundary', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('detects frozen runtime, runs ordinary Phase 1 finalization, and never dispatches source agents', async () => {
    const featureId = 'TEST-SPAWN-FROZEN-PHASE1'
    runDir = buildFixture(featureId, { requested_source_families: ['jira'] })
    writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# frozen Jira\n')
    writeFileSync(join(runDir, 'context', `jira_related_issues_${featureId}.md`), '# frozen related\n')
    const runtime = {
      manifestPath: '/locked/manifest.json', manifestDigest: 'a'.repeat(64), featureId,
      lane: 'cutoff_clean', trial: 1, asOf: '2026-08-01T00:00:00.000Z',
      families: { jira: { status: 'frozen', files: [{ target_path: `context/jira_issue_${featureId}.md` }] } },
    }
    const binding = {
      manifest_path: runtime.manifestPath, manifest_digest: runtime.manifestDigest,
      runtime_digest: frozenRuntimeDigest(runtime), lane: runtime.lane, trial: runtime.trial,
    }
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ ...task, frozen_evidence: binding }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ frozen_evidence: binding }))
    writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtime))
    const spawnModule = await import('../../lib/spawnAgents.mjs')
    const postValidation = await import('../../lib/postValidate/runPostValidation.mjs')
    const sourceDispatch = vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockImplementation(() => { throw new Error('LIVE_SOURCE_DISPATCH_TOUCHED') })

    await runSpawnPhase(featureId, runDir, 'phase1')

    expect(sourceDispatch).not.toHaveBeenCalled()
    expect(postValidation.runPostValidation).toHaveBeenCalledWith(featureId, runDir, 'phase1', 0)
    expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).spawn_history[0]).toMatchObject({
      source_family: 'jira', status: 'completed',
    })
  })

  it('fails binding integrity before live Phase 1 dispatch when persisted frozen provenance has no runtime marker', async () => {
    const featureId = 'TEST-SPAWN-FROZEN-PHASE1-GAP'
    const binding = {
      manifest_path: '/locked/manifest.json', manifest_digest: 'a'.repeat(64), lane: 'cutoff_clean', trial: 1,
      runtime_digest: 'c'.repeat(64),
    }
    runDir = buildFixture(featureId, { requested_source_families: ['jira'], frozen_evidence: binding })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ frozen_evidence: binding }))
    const spawnModule = await import('../../lib/spawnAgents.mjs')
    const sourceDispatch = vi.spyOn(spawnModule, 'runSourceFamilyAgents')
      .mockImplementation(() => { throw new Error('LIVE_SOURCE_DISPATCH_TOUCHED') })

    await expect(runSpawnPhase(featureId, runDir, 'phase1'))
      .rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP)/)
    expect(sourceDispatch).not.toHaveBeenCalled()
  })
})

describe('runSpawnPhase — repairPoisonedCacheOnError leaves a FRESH (non-cached) plain-Error dispatch untouched', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('a plain Error over cachedResume=false is rethrown unmodified with no archive/attempt-double-count/feedback side effects', async () => {
    const featureId = 'TEST-SPAWN-FRESH-PLAIN-ERROR'
    // No compress_group_g0_r1.json on disk -> isCachedOutputResume resolves false (the file
    // read fails), i.e. a genuinely fresh dispatch — same "cachedOutput: null" shape
    // scripts/test/runPhase.test.mjs uses for its one fresh-dispatch scenario, but with a plain
    // Error instead of OrchestratorSpawnSignal. The two candidate scenarios below are
    // near-duplicates (same steps, one Iterates value differs) so formPhase4cCompressGroups
    // actually forms a multi-member group and dispatchAndApplyPhase4cGroups calls
    // runSourceFamilyAgents — two dissimilar scenarios would take the "nothing to compress"
    // shortcut and never reach the mocked call at all.
    runDir = buildFixture(featureId, {
      current_phase: 'phase_4a_subcategory_draft',
      phase4c_attempts: 0,
    })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), [
      '- Sorting',
      '    - Ascending',
      '        - <P1> sort ascending — currency',
      '            - Applies to: Library-Report/grid',
      '            - Iterates: metric-data-type-rows = currency',
      '            - open and sort',
      '        - <P1> sort ascending — date',
      '            - Applies to: Library-Report/grid',
      '            - Iterates: metric-data-type-rows = date',
      '            - open and sort',
      '',
    ].join('\n'))
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), '# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n')

    let caught = null
    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      const spawnModule = await import('../../lib/spawnAgents.mjs')
      vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockRejectedValue(new Error('PHASE_4C_AGENT_FAILED: fresh dispatch boom'))
      try {
        await runSpawnPhase(featureId, runDir, 'phase4c')
      } catch (err) {
        caught = err
      }
    })

    expect(caught).not.toBeNull()
    expect(caught.message).toBe('PHASE_4C_AGENT_FAILED: fresh dispatch boom')
    // No repair side effects: nothing was ever written to archive, and no round
    // feedback was authored, because repairPoisonedCacheOnError's guard
    // (`!cachedResume` -> rethrow untouched) skipped the whole repair block.
    expect(existsSync(join(runDir, 'context', 'phase4c_round_feedback.md'))).toBe(false)
    // Exactly ONE increment — from the OUTER guardrail in applyMaxAttemptsGuardrail
    // (which runs before dispatch, since cachedResume=false) — not a second one from
    // inside the (skipped) repair block.
    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(taskAfter.phase4c_attempts).toBe(1)
  })
})

describe('runSpawnPhase — Phase 5a review return dispatches the next round', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('propagates OrchestratorSpawnSignal from the next 5a review round', async () => {
    const featureId = 'TEST-SPAWN-PHASE5A-REVIEW-RETURN'
    runDir = buildFixture(featureId, { current_phase: 'phase_5a_review_refactor' })

    const { Phase5aReviewReturn } = await import('../../lib/postValidate/phase5aCompletionPolicy.mjs')
    const { runPostValidation } = await import('../../lib/postValidate/runPostValidation.mjs')
    const { OrchestratorSpawnSignal } = await import('../../lib/spawnAgents.mjs')
    const reviewModule = await import('../../lib/reviewLoop/runReviewRefactorRound.mjs')
    const spawnSignal = new OrchestratorSpawnSignal('/tmp/phase5a-r2.json')
    vi.mocked(runPostValidation).mockRejectedValueOnce(new Phase5aReviewReturn())
    const reviewSpy = vi.spyOn(reviewModule, 'runReviewRefactorRound')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(spawnSignal)

    await expect(runSpawnPhase(featureId, runDir, 'phase5a')).rejects.toBe(spawnSignal)
    expect(reviewSpy).toHaveBeenCalled()
    expect(reviewSpy).toHaveBeenLastCalledWith({
      phaseId: 'phase5a',
      featureId,
      runDir,
      task: expect.any(Object),
    })
  })

  it('fails closed if the next 5a round returns without a spawn signal', async () => {
    const featureId = 'TEST-SPAWN-PHASE5A-REVIEW-RETURN-NO-SPAWN'
    runDir = buildFixture(featureId, { current_phase: 'phase_5a_review_refactor' })

    const { Phase5aReviewReturn } = await import('../../lib/postValidate/phase5aCompletionPolicy.mjs')
    const { runPostValidation } = await import('../../lib/postValidate/runPostValidation.mjs')
    const reviewModule = await import('../../lib/reviewLoop/runReviewRefactorRound.mjs')
    vi.mocked(runPostValidation).mockRejectedValueOnce(new Phase5aReviewReturn())
    vi.spyOn(reviewModule, 'runReviewRefactorRound').mockResolvedValue(undefined)

    await expect(runSpawnPhase(featureId, runDir, 'phase5a')).rejects.toThrow(
      /expected SPAWN_MANIFEST for the next review round/,
    )
  })

  it('after r1 complete, return-phase5a postValidate dispatches r2 qa-reviewer spawn', async () => {
    const featureId = 'TEST-SPAWN-PHASE5A-R2-REAL'
    runDir = buildFixture(featureId, {
      current_phase: 'phase_5a_review_refactor',
      phase5a_round: 0,
      phase5a_disk_round: 0,
      phase5a_review_seed_enabled: false,
    })
    writeCompletePhase5aRound1(runDir, featureId)
    const initialTaskPath = join(runDir, 'task.json')
    writeFileSync(initialTaskPath, JSON.stringify({
      ...JSON.parse(readFileSync(initialTaskPath, 'utf8')),
      latest_draft_path: join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
    }, null, 2))

    const { runPostValidation } = await import('../../lib/postValidate/runPostValidation.mjs')
    vi.mocked(runPostValidation).mockImplementationOnce(async () => {
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      writeFileSync(taskPath, JSON.stringify({
        ...task,
        phase5a_round: 1,
        latest_draft_phase: 'phase5a',
        latest_draft_path: join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'),
      }, null, 2))
      throw new Phase5aReviewReturn()
    })

    const error = await runSpawnPhase(featureId, runDir, 'phase5a').catch((caught) => caught)
    expect(error).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(error.message).not.toMatch(/expected SPAWN_MANIFEST for the next review round/)
    const manifest = JSON.parse(readFileSync(error.manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-reviewer')
    expect(manifest.requests[0].dispatch.args.output_file).toMatch(/phase5a_review_output_r2\.md$/)
  })

  it('fail closed when return-phase5a does not advance phase5a_round', async () => {
    const featureId = 'TEST-SPAWN-PHASE5A-R2-NO-ROUND'
    runDir = buildFixture(featureId, {
      current_phase: 'phase_5a_review_refactor',
      phase5a_round: 0,
      phase5a_disk_round: 0,
      phase5a_review_seed_enabled: false,
    })
    writeCompletePhase5aRound1(runDir, featureId)
    const initialTaskPath = join(runDir, 'task.json')
    writeFileSync(initialTaskPath, JSON.stringify({
      ...JSON.parse(readFileSync(initialTaskPath, 'utf8')),
      latest_draft_path: join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
    }, null, 2))

    const { runPostValidation } = await import('../../lib/postValidate/runPostValidation.mjs')
    vi.mocked(runPostValidation).mockRejectedValueOnce(new Phase5aReviewReturn())

    await expect(runSpawnPhase(featureId, runDir, 'phase5a')).rejects.toThrow(
      /expected SPAWN_MANIFEST for the next review round/,
    )
  })
})

describe('runSpawnPhase — Phase 5b review return dispatches the next round', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('propagates OrchestratorSpawnSignal from the next 5b review round', async () => {
    const featureId = 'TEST-SPAWN-PHASE5B-REVIEW-RETURN'
    runDir = buildFixture(featureId, {
      generator: 'simplified',
      current_phase: 'phase_5b_checkpoint_refactor',
    })

    const { Phase5bReviewReturn } = await import('../../lib/postValidate/phase5bCompletionPolicy.mjs')
    const { runPostValidation } = await import('../../lib/postValidate/runPostValidation.mjs')
    const { OrchestratorSpawnSignal } = await import('../../lib/spawnAgents.mjs')
    const reviewModule = await import('../../lib/reviewLoop/runReviewRefactorRound.mjs')
    const spawnSignal = new OrchestratorSpawnSignal('/tmp/phase5b-r2.json')
    vi.mocked(runPostValidation).mockRejectedValueOnce(new Phase5bReviewReturn())
    const reviewSpy = vi.spyOn(reviewModule, 'runReviewRefactorRound')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(spawnSignal)

    await expect(runSpawnPhase(featureId, runDir, 'phase5b')).rejects.toBe(spawnSignal)
    expect(reviewSpy).toHaveBeenCalled()
    expect(reviewSpy).toHaveBeenLastCalledWith({
      phaseId: 'phase5b',
      featureId,
      runDir,
      task: expect.any(Object),
    })
  })

  it('fails closed if the next 5b round returns without a spawn signal', async () => {
    const featureId = 'TEST-SPAWN-PHASE5B-REVIEW-RETURN-NO-SPAWN'
    runDir = buildFixture(featureId, {
      generator: 'simplified',
      current_phase: 'phase_5b_checkpoint_refactor',
    })

    const { Phase5bReviewReturn } = await import('../../lib/postValidate/phase5bCompletionPolicy.mjs')
    const { runPostValidation } = await import('../../lib/postValidate/runPostValidation.mjs')
    const reviewModule = await import('../../lib/reviewLoop/runReviewRefactorRound.mjs')
    vi.mocked(runPostValidation).mockRejectedValueOnce(new Phase5bReviewReturn())
    vi.spyOn(reviewModule, 'runReviewRefactorRound').mockResolvedValue(undefined)

    await expect(runSpawnPhase(featureId, runDir, 'phase5b')).rejects.toThrow(
      /expected SPAWN_MANIFEST for the next review round/,
    )
  })
})

describe('runSpawnPhase — phase5b foundation gate follows the generator stamp', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('comprehensive 5b without a foundation cert throws HALT_PHASE5_FOUNDATION_DRIFT', async () => {
    const featureId = 'TEST-SPAWN-5B-FOUNDATION'
    runDir = buildFixture(featureId, { current_phase: 'phase_5a_review_refactor' })
    const reviewModule = await import('../../lib/reviewLoop/runReviewRefactorRound.mjs')
    const reviewSpy = vi.spyOn(reviewModule, 'runReviewRefactorRound').mockResolvedValue(undefined)

    await expect(runSpawnPhase(featureId, runDir, 'phase5b')).rejects.toThrow(/HALT_PHASE5_FOUNDATION_DRIFT/)
    expect(reviewSpy).not.toHaveBeenCalled()
  })

  it('simplified 5b without a foundation cert still dispatches the review round', async () => {
    const featureId = 'TEST-SPAWN-5B-SIMPLIFIED'
    runDir = buildFixture(featureId, {
      generator: 'simplified',
      current_phase: 'phase_4_5_xf_audit',
    })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), '# v5 draft\n')
    const reviewModule = await import('../../lib/reviewLoop/runReviewRefactorRound.mjs')
    const reviewSpy = vi.spyOn(reviewModule, 'runReviewRefactorRound').mockResolvedValue(undefined)

    await expect(runSpawnPhase(featureId, runDir, 'phase5b')).resolves.toBeUndefined()
    expect(reviewSpy).toHaveBeenCalledWith({
      phaseId: 'phase5b',
      featureId,
      runDir,
      task: expect.objectContaining({ generator: 'simplified' }),
    })
  })
})

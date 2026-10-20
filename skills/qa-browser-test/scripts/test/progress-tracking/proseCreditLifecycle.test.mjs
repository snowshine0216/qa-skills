import { expect, it } from 'vitest'
import { proseFixture } from './proseLifecycle.fixtures.mjs'
import { deriveCheckResults, effectiveCheckStatus, canCarryForwardCheck } from '../../lib/coverage-contract/checkResult.mjs'
import { appendCheckEvent } from '../../lib/coverage-contract/checkJournal.mjs'
import { statusForScheduling } from '../../lib/coverage-contract/unitScheduling.mjs'
import { aggregateStatus } from '../../lib/coverage-contract/statusAggregate.mjs'
import { checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
it('preserves recorded A history while B and rollback require replay; only admitted matching events restore credit', () => {
  const ctx = proseFixture()
  const check = ctx.coverageManifest.checks[0]
  const A = ctx.checkpointPresentation
  const B = { ...A, entries: A.entries.map((e) => ({ ...e, text: `${e.text} Confirm once.` })) }
  const base = { check_id: check.check_id, status: 'pass', evidence: 'Observed Sort panel', attempt: 1, generation: 1 }
  const legacy = appendCheckEvent([], base)
  expect(deriveCheckResults(legacy, ctx.coverageManifest, { checkpointPresentation: B })[0]).toMatchObject({ status: 'pass', credit_status: 'pending', presentation_compatibility: 'unknown', checkpoint_presentation_sha256: null })
  const provenance = { schema: 'qa-browser-checkpoint-execution-provenance/v1', format: 'prose-v1', generator_contract_version: 1, coverage_manifest_content_hash: ctx.coverageManifest.content_hash, source_plan_sha256: ctx.sourcePlanSha256, checkpoint_presentation_sha256: checkpointPresentationSha256(A), checkpoint_description_sha256: sha256Bytes(A.entries[0].text), attempt_authority_sha256: 'd'.repeat(64) }
  const journal = appendCheckEvent([], { ...base, presentation_provenance: provenance })
  const before = JSON.stringify(journal)
  const mismatch = deriveCheckResults(journal, ctx.coverageManifest, { checkpointPresentation: B })[0]
  expect(mismatch).toMatchObject({ status: 'pass', credit_status: 'pending', presentation_compatibility: 'mismatch', checkpoint_presentation_sha256: checkpointPresentationSha256(A) })
  expect(deriveCheckResults(journal, ctx.coverageManifest)[0]).toMatchObject({ status: 'pass', credit_status: 'pending', presentation_compatibility: 'mismatch' })
  const match = deriveCheckResults(journal, ctx.coverageManifest, { checkpointPresentation: A })[0]
  expect(effectiveCheckStatus(match)).toBe('pass')
  expect(canCarryForwardCheck(match, mismatch)).toBe(false)
  expect(statusForScheduling({ status: 'pass', credit_status: mismatch.credit_status })).toBe('pending')
  expect(aggregateStatus(ctx.coverageManifest, [mismatch]).counts.pass).toBe(0)
  expect(JSON.stringify(journal)).toBe(before)
})

it('restarts a completed unit under B with pending credit, rejects stale A, then accepts freshly admitted B', async () => {
  const { mkdtemp, mkdir, writeFile, readFile, rm } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const { initializeProgressStore } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { readProgress } = await import('../../lib/progress-tracking/progressRepository.mjs')
  const { checkpointGenerationFingerprint, publishCheckpointGeneration } = await import('../../lib/progress-tracking/presentationPublication.mjs')
  const { freezeCheckpointAttemptAuthority } = await import('../../lib/unit-commit/checkpointAttemptAuthority.mjs')
  const { commitCheckLocked } = await import('../../lib/unit-commit/atomicCheckCommit.mjs')
  const { rebuildExecutionScenarios } = await import('../../lib/scenario-execution/executionScenarioRebuild.mjs')
  const { reconcileProgress } = await import('../../lib/progress-tracking/progressReconciler.mjs')
  const { buildScenarioPrompt } = await import('../../lib/scenario-execution/scenarioRunner.mjs')
  const { formatVerificationEvidence } = await import('../../lib/run-reporting/verificationEvidence.mjs')
  const root = await mkdtemp(join(tmpdir(), 'prose-credit-restart-')), runDir = join(root, 'live'), candidateDir = join(root, 'candidate')
  try {
    const A = proseFixture(), unitId = A.coverageManifest.execution_units[0].id, checkId = A.coverageManifest.checks[0].check_id
    const B = { ...A, checkpointPresentation: { ...A.checkpointPresentation, entries: A.checkpointPresentation.entries.map((e) => ({ ...e, text: `${e.text} Confirm once.` })) } }
    await mkdir(join(runDir, 'context'), { recursive: true })
    await writeFile(join(runDir, 'context/qa_plan_input.md'), A.sourcePlanBytes)
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(A.coverageManifest))
    await writeFile(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
    const task = { run_id: 'test', scenarios: A.coverageManifest.execution_units.map((u) => ({ id: u.id, status: 'pass' })), stages: { review: { status: 'completed' }, execution: { status: 'completed' } }, user_plan_approved_checkpoint_presentation_sha256: checkpointPresentationSha256(A.checkpointPresentation) }
    await writeFile(join(runDir, 'task.json'), JSON.stringify(task))
    await writeFile(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_start', stage: 'execution', scenario_id: unitId, id: unitId, attempt: 1 }) + '\n')
    await initializeProgressStore(runDir, A)
    const { approveProseFixture } = await import('./proseLifecycle.fixtures.mjs')
    await approveProseFixture(runDir, A, task)
    await freezeCheckpointAttemptAuthority({ runDir, unitId, attempt: 1, generation: 1 })
    const args = { runDir, kind: 'scenario', unitId, checkId, status: 'pass', attempt: 1, generation: 1, evidence: 'Panel observed under A' }
    await commitCheckLocked(args)
    const journalPath = join(runDir, 'scenarios', unitId, 'check_journal.json')
    const journalBytes = await readFile(journalPath, 'utf8')
    await writeFile(join(runDir, 'scenarios', unitId, 'result.json'), JSON.stringify({ scenario_id: unitId, status: 'pass', steps_total: 1, steps_pass: 1, check_results: [{ check_id: checkId, status: 'pass' }] }))
    await writeFile(join(runDir, 'events.jsonl'), ['scenario_start', 'scenario_end'].map((kind) => JSON.stringify({ kind, stage: 'execution', scenario_id: unitId, id: unitId, attempt: 1 })).join('\n') + '\n')
    const second = A.coverageManifest.checks[1]
    await freezeCheckpointAttemptAuthority({ runDir, unitId: second.unit_id, attempt: 1, generation: 1 })
    await writeFile(join(runDir, 'events.jsonl'), (await readFile(join(runDir, 'events.jsonl'), 'utf8')) + JSON.stringify({ kind: 'scenario_start', stage: 'execution', scenario_id: second.unit_id, id: second.unit_id, attempt: 1 }) + '\n')
    await commitCheckLocked({ ...args, unitId: second.unit_id, checkId: second.check_id, checkKind: 'setup', status: 'blocked', evidence: 'A preparation failed' })
    await writeFile(join(runDir, 'events.jsonl'), (await readFile(join(runDir, 'events.jsonl'), 'utf8')) + JSON.stringify({ kind: 'scenario_end', stage: 'execution', scenario_id: second.unit_id, id: second.unit_id, attempt: 1 }) + '\n')
    await initializeProgressStore(candidateDir, B)
    await publishCheckpointGeneration(runDir, { stagedDirectory: join(candidateDir, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')), validationContext: B, replacements: { 'task.json': JSON.stringify({ ...task, user_plan_approved_checkpoint_presentation_sha256: null }) }, archiveDirectory: join(runDir, 'archive', 'B') })
    await expect(commitCheckLocked(args)).rejects.toThrow('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
    await reconcileProgress(runDir)
    const progress = await readProgress(runDir)
    expect(progress.parsed.scenarios[0]).toMatchObject({ credit_status: 'pending' })
    expect(progress.assembledText).toContain('- Completed: 0')
    const rebuilt = await rebuildExecutionScenarios({ runDir, task, testProgressText: progress.assembledText, coverageManifest: A.coverageManifest })
    expect(statusForScheduling(rebuilt.task.scenarios[0])).toBe('pending')
    const { buildEligibilityInputs } = await import('../../lib/coverage-contract/eligibilityInputs.mjs')
    const scheduling = await buildEligibilityInputs({ runDir, task: rebuilt.task, coverageManifest: A.coverageManifest })
    expect(scheduling.evaluate(rebuilt.scenarios[1]).eligible).toBe(true)
    const prompt = buildScenarioPrompt(rebuilt.scenarios[0], {}, '', false, runDir, { strategyTestRunDir: join(root, 'strategy-test') })
    expect(prompt).toContain(B.checkpointPresentation.entries[0].text)
    const rows = deriveCheckResults(JSON.parse(journalBytes), A.coverageManifest, B)
    expect(formatVerificationEvidence([{ scenario_id: unitId, status: 'pass' }], rows, B)).toContain('current credit: pending')
    expect(await readFile(journalPath, 'utf8')).toBe(journalBytes)
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ ...task, user_plan_approved_checkpoint_presentation_sha256: checkpointPresentationSha256(B.checkpointPresentation) }))
    const events = await readFile(join(runDir, 'events.jsonl'), 'utf8')
    await writeFile(join(runDir, 'events.jsonl'), events + JSON.stringify({ kind: 'scenario_start', stage: 'execution', scenario_id: unitId, id: unitId, attempt: 2 }) + '\n')
    await approveProseFixture(runDir, B, task)
    await freezeCheckpointAttemptAuthority({ runDir, unitId, attempt: 2, generation: 2 })
    await commitCheckLocked({ ...args, attempt: 2, generation: 2, evidence: 'Panel observed under B' })
    expect((await readProgress(runDir)).parsed.scenarios[0].credit_status).toBe('pass')
    await writeFile(join(runDir, 'events.jsonl'), (await readFile(join(runDir, 'events.jsonl'), 'utf8')) + JSON.stringify({ kind: 'scenario_start', stage: 'execution', scenario_id: second.unit_id, id: second.unit_id, attempt: 2 }) + '\n')
    await freezeCheckpointAttemptAuthority({ runDir, unitId: second.unit_id, attempt: 2, generation: 2 })
    const replay = await commitCheckLocked({ ...args, unitId: second.unit_id, checkId: second.check_id, attempt: 2, generation: 2, evidence: 'B preparation now succeeds' })
    expect(replay.unit_blocked).toBe(false)
    await writeFile(join(runDir, 'events.jsonl'), (await readFile(join(runDir, 'events.jsonl'), 'utf8')) + JSON.stringify({ kind: 'scenario_end', stage: 'execution', scenario_id: second.unit_id, id: second.unit_id, attempt: 2 }) + '\n')
    const retainedB = await readFile(journalPath, 'utf8')
    const { mutateProgressUnit } = await import('../../lib/progress-tracking/progressStore.mjs')
    const { updateUnitStatus, updateCheckBoxById } = await import('../../lib/progress-tracking/progressMdWriter.mjs')
    const legacyDir = join(root, 'legacy'), legacyContext = { ...A, checkpointPresentation: null }
    await initializeProgressStore(legacyDir, legacyContext)
    await mutateProgressUnit(legacyDir, unitId, 'runtime', (block) => updateCheckBoxById(updateUnitStatus(block, 'pass'), checkId, 'pass'), legacyContext)
    await writeFile(join(runDir, 'events.jsonl'), (await readFile(join(runDir, 'events.jsonl'), 'utf8')) + JSON.stringify({ kind: 'scenario_end', stage: 'execution', scenario_id: unitId, id: unitId, attempt: 2 }) + '\n')
    await publishCheckpointGeneration(runDir, { stagedDirectory: join(legacyDir, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')), validationContext: legacyContext, archiveDirectory: join(runDir, 'archive', 'legacy-rollback') })
    const restored = await readProgress(runDir)
    expect(restored.parsed.scenarios[0]).toMatchObject({ status: 'pass', credit_status: 'pending' })
    expect(restored.assembledText).toContain('- Completed: 0')
    const rollback = await rebuildExecutionScenarios({ runDir, task, testProgressText: restored.assembledText, coverageManifest: A.coverageManifest })
    expect(statusForScheduling(rollback.task.scenarios[0])).toBe('pending')
    expect(formatVerificationEvidence([{ scenario_id: unitId, status: 'pass' }], deriveCheckResults(JSON.parse(retainedB), A.coverageManifest))).toContain('current credit: pending')
    expect(await readFile(journalPath, 'utf8')).toBe(retainedB)

  } finally { await rm(root, { recursive: true, force: true }) }
})

it('keeps a dormant conditional check dormant when no execution observation exists', () => {
  const ctx = proseFixture(), check = ctx.coverageManifest.checks[0]
  const manifest = { ...ctx.coverageManifest, checks: [{ ...check, status_kind: 'conditional' }] }
  const journal = appendCheckEvent([], { check_id: check.check_id, status: 'conditional', attempt: 1, generation: 1 })
  expect(deriveCheckResults(journal, manifest, ctx)[0].credit_status).toBe('conditional')
})
it('preserves the classified event authority when appending a same-attempt flaky classification', () => {
  const ctx = proseFixture(), check = ctx.coverageManifest.checks[0]
  const provenance = { schema: 'qa-browser-checkpoint-execution-provenance/v1', format: 'prose-v1', generator_contract_version: 1, coverage_manifest_content_hash: ctx.coverageManifest.content_hash, source_plan_sha256: ctx.sourcePlanSha256, checkpoint_presentation_sha256: checkpointPresentationSha256(ctx.checkpointPresentation), checkpoint_description_sha256: sha256Bytes(ctx.checkpointPresentation.entries[0].text), attempt_authority_sha256: 'd'.repeat(64) }
  const first = appendCheckEvent([], { check_id: check.check_id, status: 'fail', attempt: 1, generation: 1, evidence: 'Sort panel did not appear', presentation_provenance: provenance })
  const classified = appendCheckEvent(first, { check_id: check.check_id, status: 'flaky', attempt: 1, generation: 1 })
  expect(classified[1].presentation_provenance).toEqual(provenance)
})

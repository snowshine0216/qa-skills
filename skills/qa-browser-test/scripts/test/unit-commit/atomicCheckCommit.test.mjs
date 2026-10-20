import { expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { commitCheckLocked } from '../../lib/unit-commit/atomicCheckCommit.mjs'
import { freezeCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
it('requires admitted authority before writing original-ID prose verdicts and rejects tampered authority', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'prose-commit-'))
  try {
    const ctx = proseFixture(), unitId = ctx.coverageManifest.execution_units[0].id
    await mkdir(join(runDir, 'context'), { recursive: true })
    await writeFile(join(runDir, 'context/qa_plan_input.md'), ctx.sourcePlanBytes)
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(ctx.coverageManifest))
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ stages: { review: { status: 'completed' } }, user_plan_approved_checkpoint_presentation_sha256: checkpointPresentationSha256(ctx.checkpointPresentation) }))
    await writeFile(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_start', stage: 'execution', scenario_id: unitId, id: unitId, attempt: 1 }) + '\n')
    await initializeProgressStore(runDir, ctx)
    const { approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
    await approveProseFixture(runDir, ctx)
    const input = { runDir, kind: 'scenario', unitId, checkId: ctx.coverageManifest.checks[0].check_id, status: 'pass', attempt: 1, generation: 1, evidence: 'Sort panel observed' }
    await expect(commitCheckLocked(input)).rejects.toThrow('CHECKPOINT_ATTEMPT_AUTHORITY_REQUIRED')
    await freezeCheckpointAttemptAuthority({ ...input, validationContext: ctx })
    const committed = await commitCheckLocked(input)
    expect(committed.journal[0]).toMatchObject({ check_id: input.checkId, status: 'pass', presentation_provenance: { checkpoint_presentation_sha256: checkpointPresentationSha256(ctx.checkpointPresentation) } })
    const path = join(runDir, 'scenarios', unitId, 'check_journal.json')
    const before = await readFile(path, 'utf8')
    const authorityPath = join(runDir, 'scenarios', unitId, 'attempts/1/checkpoint_authority.json')
    const authority = JSON.parse(await readFile(authorityPath, 'utf8'))
    authority.checkpoint_presentation_sha256 = 'e'.repeat(64)
    const { canonicalLeanJson } = await import('../../../../../lib/canonical-json.mjs')
    await writeFile(authorityPath, canonicalLeanJson(authority))
    await expect(commitCheckLocked(input)).rejects.toThrow('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
    expect(await readFile(path, 'utf8')).toBe(before)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('rejects the first A verdict after a real B publication without creating a journal', async () => {
  const { approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const { publishCheckpointGeneration, checkpointGenerationFingerprint } = await import('../../lib/progress-tracking/presentationPublication.mjs')
  const root = await mkdtemp(join(tmpdir(), 'prose-first-verdict-'))
  const runDir = join(root, 'live'), candidateDir = join(root, 'candidate')
  try {
    const A = proseFixture(), check = A.coverageManifest.checks[0]
    const B = { ...A, checkpointPresentation: { ...A.checkpointPresentation, entries: A.checkpointPresentation.entries.map((entry) => ({ ...entry, text: `${entry.text} Confirm once.` })) } }
    await mkdir(join(runDir, 'context'), { recursive: true })
    await writeFile(join(runDir, 'context/qa_plan_input.md'), A.sourcePlanBytes)
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(A.coverageManifest))
    await initializeProgressStore(runDir, A)
    await approveProseFixture(runDir, A)
    const input = { runDir, kind: 'scenario', unitId: check.unit_id, checkId: check.check_id, status: 'pass', attempt: 1, generation: 1, evidence: 'Late A observation' }
    await freezeCheckpointAttemptAuthority({ ...input, validationContext: A })
    await writeFile(join(runDir, 'events.jsonl'), ['scenario_start', 'scenario_end'].map((kind) => JSON.stringify({ kind, stage: 'execution', id: check.unit_id, scenario_id: check.unit_id, attempt: 1 })).join('\n') + '\n')
    const path = join(runDir, 'scenarios', check.unit_id, 'check_journal.json')
    await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' })
    await initializeProgressStore(candidateDir, B)
    await publishCheckpointGeneration(runDir, { stagedDirectory: join(candidateDir, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')), validationContext: B, archiveDirectory: join(runDir, 'archive', 'B') })
    await expect(commitCheckLocked(input)).rejects.toThrow('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
    await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { await rm(root, { recursive: true, force: true }) }
})

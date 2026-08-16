import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  completeRefactorRepair,
  loadPendingRefactorRepair,
  partitionReviewRoundOutputs,
  prepareRefactorOnlyRepair,
  refactorRepairStatePath,
} from '../../lib/reviewLoop/refactorRepairPaths.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { reviewRoundPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'

describe('refactor-only repair state', () => {
  let runDir

  afterEach(async () => {
    if (runDir) await rm(runDir, { recursive: true, force: true })
  })

  it('preserves phase5a mechanical seed evidence with the reviewer analysis', () => {
    const seed = '/run/seeds/phase5a_review_r5.md'
    const draft = '/run/drafts/qa_plan_phase5a_r5.md'

    expect(partitionReviewRoundOutputs([seed, draft])).toEqual({
      reviewer: [seed],
      refactor: [draft],
    })
  })

  it('pins reviewer bytes, accumulates failure labels, and completes without changing reviewer artifacts', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'qpo-refactor-repair-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    const paths = reviewRoundPaths({ phaseId: 'phase5b', featureId: 'FEAT-1', runDir, round: 2 })
    await Promise.all([
      writeFile(paths.reviewOutput, 'review output\n'),
      writeFile(paths.reviewNotes, 'review notes\n'),
      writeFile(paths.reviewDelta, 'review delta\n'),
      writeFile(paths.refactorOutput, 'bad refactor\n'),
      writeFile(paths.draft, 'bad draft\n'),
    ])
    const finding = {
      id: 'rvw_1', owner: 'phase5b-refactor', label: 'phase5b executable steps', failure: 'missing oracle',
    }
    const repair = await prepareRefactorOnlyRepair({
      phaseId: 'phase5b', runDir, outputFiles: Object.values(paths), findings: [finding],
    })

    expect(repair.attempt).toBe(1)
    expect(await readFile(paths.reviewNotes, 'utf8')).toBe('review notes\n')
    expect((await loadPendingRefactorRepair({ phaseId: 'phase5b', runDir, round: 2 })).failure_history)
      .toEqual([{ failures: ['phase5b executable steps: missing oracle'], finding_ids: ['rvw_1'] }])

    await writeFile(paths.refactorOutput, 'fixed refactor\n')
    await writeFile(paths.draft, 'fixed draft\n')
    const completed = await completeRefactorRepair({
      phaseId: 'phase5b', runDir, outputFiles: Object.values(paths),
    })
    expect(completed.status).toBe('completed')
    expect(completed.attempts).toEqual([
      expect.objectContaining({ attempt: 1, status: 'passed' }),
    ])
  })

  it('fails closed when reviewer analysis drifts between repairs', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'qpo-refactor-drift-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    const paths = reviewRoundPaths({ phaseId: 'phase5a', featureId: 'FEAT-1', runDir, round: 1 })
    await Promise.all(Object.entries(paths).map(([key, path]) => writeFile(path, `${key}\n`)))
    await prepareRefactorOnlyRepair({
      phaseId: 'phase5a', runDir, outputFiles: Object.values(paths),
      findings: [{ id: 'rvw_1', owner: 'phase5a-refactor', label: 'phase5a draft', failure: 'bad draft' }],
    })
    await writeFile(paths.reviewDelta, 'mutated review delta\n')

    await expect(loadPendingRefactorRepair({ phaseId: 'phase5a', runDir, round: 1 }))
      .rejects.toThrow(/REVIEWER_ANALYSIS_DRIFT/)
  })

  it('allocates distinct refactor, draft, and preservation artifacts for both repair calls', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'qpo-distinct-repairs-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    const paths = reviewRoundPaths({ phaseId: 'phase5b', featureId: 'FEAT-1', runDir, round: 2 })
    await Promise.all(Object.entries(paths).map(([key, path]) => writeFile(path, `${key}\n`)))
    const finding = [{ id: 'rvw_1', owner: 'phase5b-refactor', label: 'draft', failure: 'bad' }]
    const first = await prepareRefactorOnlyRepair({ phaseId: 'phase5b', runDir, outputFiles: Object.values(paths), findings: finding })
    const firstAttempt = first.state.attempts[0]
    await Promise.all([
      writeFile(firstAttempt.refactor_output_path, 'repair one'),
      writeFile(firstAttempt.output_draft_path, 'draft one'),
      writeFile(firstAttempt.preservation_audit_path, '{}'),
    ])
    const second = await prepareRefactorOnlyRepair({
      phaseId: 'phase5b', runDir,
      outputFiles: [...Object.values(paths), firstAttempt.refactor_output_path, firstAttempt.output_draft_path, firstAttempt.preservation_audit_path],
      findings: finding,
    })
    const secondAttempt = second.state.attempts[1]

    expect(secondAttempt.refactor_output_path).not.toBe(firstAttempt.refactor_output_path)
    expect(secondAttempt.output_draft_path).not.toBe(firstAttempt.output_draft_path)
    expect(secondAttempt.preservation_audit_path).not.toBe(firstAttempt.preservation_audit_path)
    expect(secondAttempt.refactor_output_path).toContain('_repair_a2.md')
  })

  it('keeps a receipt-pinned legacy draft untouched and allocates repair-specific round-5 drafts', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'qpo-legacy-repair-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    const paths = reviewRoundPaths({ phaseId: 'phase5a', featureId: 'FEAT-1', runDir, round: 5 })
    await Promise.all(Object.entries(paths).map(([key, path]) => writeFile(path, `${key}\n`)))
    const original = await readFile(paths.draft, 'utf8')
    const repair = await prepareRefactorOnlyRepair({
      phaseId: 'phase5a', runDir, outputFiles: Object.values(paths),
      protectedOutputFiles: [paths.draft],
      findings: [{ id: 'rvw_1', owner: 'phase5a-refactor', label: 'phase5a draft', failure: 'bad draft' }],
    })

    expect(await readFile(paths.draft, 'utf8')).toBe(original)
    expect(repair.outputDraftPath).toBe(join(runDir, 'drafts', 'qa_plan_phase5a_r5_repair_a1.md'))
  })

  it('persists repair intent atomically before archiving failed outputs', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'qpo-repair-intent-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    const paths = reviewRoundPaths({ phaseId: 'phase5a', featureId: 'FEAT-1', runDir, round: 3 })
    await Promise.all(Object.entries(paths).map(([key, path]) => writeFile(path, `${key}\n`)))

    await expect(prepareRefactorOnlyRepair({
      phaseId: 'phase5a', runDir, outputFiles: Object.values(paths),
      findings: [{ id: 'rvw_1', owner: 'phase5a-refactor', label: 'draft', failure: 'bad' }],
      archiveOutputs: async () => { throw new Error('CRASH_AFTER_INTENT') },
    })).rejects.toThrow('CRASH_AFTER_INTENT')

    expect(await readJson(refactorRepairStatePath(runDir, 'phase5a', 3))).toEqual(
      expect.objectContaining({ status: 'pending', round: 3 }),
    )
  })
})

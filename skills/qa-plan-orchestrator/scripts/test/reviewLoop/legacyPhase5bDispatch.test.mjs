import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runReviewRefactorRound } from '../../lib/reviewLoop/runReviewRefactorRound.mjs'
import { buildReviewRefactorAgent } from '../../lib/reviewLoop/refactorAgentBuilder.mjs'
import { buildSinglePhaseReviewAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'
import { reviewRoundPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'

describe('legacy migration Phase5b continuation', () => {
  let runDir
  afterEach(async () => { if (runDir) await rm(runDir, { recursive: true, force: true }) })

  it('dispatches a fresh Phase5b reviewer at N+1 and never selects stale N', async () => {
    const featureId = 'TEST-LEGACY-NEXT'
    runDir = await mkdtemp(join(tmpdir(), 'legacy-next-'))
    await mkdir(join(runDir, 'context')); await mkdir(join(runDir, 'drafts'))
    const phase5a = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round: 5 })
    const phase5b = reviewRoundPaths({ phaseId: 'phase5b', featureId, runDir, round: 1 })
    await writeFile(phase5a.draft, 'accepted r5'); await writeFile(phase5b.draft, 'stale r1')
    await writeFile(join(runDir, 'context', `review_notes_${featureId}.md`), 'review')
    await writeFile(join(runDir, 'context', `review_delta_${featureId}.md`), '## Final Disposition\n- accept')
    const task = { feature_id: featureId, phase5a_round: 5, phase5a_disk_round: 5, phase5b_round: 1, phase5b_disk_round: 1, latest_draft_path: phase5a.draft, review_transition: { action: 'self_loop', currentPhase: 'phase5b', nextPhase: 'phase5b' } }
    await writeFile(join(runDir, 'task.json'), JSON.stringify(task))
    await writeFile(join(runDir, 'context', `artifact_lookup_${featureId}.md`), '# Lookup')
    const seen = []
    await expect(runReviewRefactorRound({
      phaseId: 'phase5b', featureId, runDir,
      task,
      runSingleAgentFn: async (_id, _prompt, output, meta) => { seen.push({ output, meta }); throw new Error('stop') },
    })).rejects.toThrow('stop')
    expect(seen[0]).toMatchObject({ meta: { phaseId: 'phase5b', agentName: 'qa-reviewer' } })
    expect(seen[0].output).toContain('phase5b_review_output_r2.md')
  })

  it('recovers an already-revalidated post-backedge counter by opening fresh Phase5b round 2', async () => {
    const featureId = 'TEST-LEGACY-COUNTER'
    runDir = await mkdtemp(join(tmpdir(), 'legacy-counter-'))
    await mkdir(join(runDir, 'context')); await mkdir(join(runDir, 'drafts'))
    const phase5a = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round: 5 })
    const stale = reviewRoundPaths({ phaseId: 'phase5b', featureId, runDir, round: 1 })
    await writeFile(phase5a.draft, 'accepted repaired r5')
    await writeFile(stale.draft, 'stale legacy r1')
    await writeFile(stale.reviewOutput, 'legacy review')
    await writeFile(stale.reviewNotes, 'legacy audit')
    await writeFile(stale.reviewDelta, '## Final Disposition\n- return phase5a')
    const task = {
      feature_id: featureId, phase5a_round: 5, phase5b_round: 0, phase5b_attempts: 1,
      latest_draft_path: phase5a.draft,
      review_transition: { action: 'self_loop', currentPhase: 'phase5b', nextPhase: 'phase5b' },
      legacy_review_backedge_migration: { schema_version: 1, status: 'boundary_revalidated' },
    }
    await writeFile(join(runDir, 'task.json'), JSON.stringify(task))
    await writeFile(join(runDir, 'context', `artifact_lookup_${featureId}.md`), '# Lookup')
    await writeFile(join(runDir, 'context', `review_notes_${featureId}.md`), 'review')
    await writeFile(join(runDir, 'context', `review_delta_${featureId}.md`), '## Final Disposition\n- accept')
    const seen = []

    await expect(runReviewRefactorRound({
      phaseId: 'phase5b', featureId, runDir, task,
      runSingleAgentFn: async (_id, _prompt, output, meta) => { seen.push({ output, meta }); throw new Error('stop') },
    })).rejects.toThrow('stop')

    expect(seen[0]).toMatchObject({ meta: { phaseId: 'phase5b', agentName: 'qa-reviewer' } })
    expect(seen[0].output).toContain('phase5b_review_output_r2.md')
  })

  it('seeds the first Phase5b refactor from the certified repaired Phase5a draft', async () => {
    const featureId = 'TEST-CERTIFIED-INPUT'
    runDir = await mkdtemp(join(tmpdir(), 'legacy-certified-input-'))
    await mkdir(join(runDir, 'context')); await mkdir(join(runDir, 'drafts'))
    const original = join(runDir, 'drafts', 'qa_plan_phase5a_r5.md')
    const repaired = join(runDir, 'drafts', 'qa_plan_phase5a_r5_repair_a1.md')
    await writeFile(original, 'original')
    await writeFile(repaired, 'repaired')
    const phase5b = reviewRoundPaths({ phaseId: 'phase5b', featureId, runDir, round: 2 })
    await writeFile(phase5b.reviewNotes, 'audit')
    await writeFile(phase5b.reviewDelta, '## Final Disposition\n- return phase5b')
    const task = { feature_id: featureId, phase5a_round: 5, phase5b_round: 0, latest_draft_path: original }
    await writeFile(join(runDir, 'task.json'), JSON.stringify(task))
    await writeFile(join(runDir, 'context', `artifact_lookup_${featureId}.md`), '# Lookup')
    await writeFile(join(runDir, 'context', `review_notes_${featureId}_phase5a_r5.md`), 'review')
    await writeFile(join(runDir, 'context', `review_delta_${featureId}_phase5a_r5.md`), '## Final Disposition\n- accept')
    await writeFile(join(runDir, 'context', `foundational_readiness_${featureId}.json`), JSON.stringify({
      schema_version: 1, feature_id: featureId, status: 'ready', inputs: { draft: { path: repaired, sha256: 'digest' } },
    }))

    const agent = await buildReviewRefactorAgent('phase5b', featureId, runDir, task, { round: 2 })
    const reviewer = await buildSinglePhaseReviewAgent('phase5b', featureId, runDir, task, { round: 2 })

    expect(agent.inputDraftPath).toBe(repaired)
    expect(agent.prompt).toContain(`current_draft_path: ${repaired}`)
    expect(reviewer.inputDraftPath).toBe(repaired)
    expect(reviewer.prompt).toContain(`Read ${repaired}`)

    await mkdir(join(runDir, 'eval'))
    const feedbackPath = join(runDir, 'context', 'phase5b_refactor_repair_feedback_r2_a1.md')
    await writeFile(phase5b.draft, 'failed phase5b draft')
    await writeFile(feedbackPath, '# exact repair feedback')
    await writeFile(join(runDir, 'eval', 'phase5b_refactor_repairs_r2.json'), JSON.stringify({
      schema_version: 1, phase_id: 'phase5b', round: 2, status: 'pending',
      protected_output_files: [], output_draft_path: join(runDir, 'drafts', 'qa_plan_phase5b_r2_repair_a1.md'),
      attempts: [{ attempt: 1, status: 'pending', feedback_path: feedbackPath }],
    }))
    const repair = await buildReviewRefactorAgent('phase5b', featureId, runDir, task, { round: 2 })
    expect(repair.inputDraftPath).toBe(phase5b.draft)
    expect(repair.prompt).toContain(`current_draft_path: ${phase5b.draft}`)

    const archivedDraft = `${phase5b.draft}.rejected-20260812_122440Z`
    await rename(phase5b.draft, archivedDraft)
    const archivedRepair = await buildReviewRefactorAgent('phase5b', featureId, runDir, task, { round: 2 })
    expect(archivedRepair.inputDraftPath).toBe(archivedDraft)
    expect(archivedRepair.prompt).toContain(`current_draft_path: ${archivedDraft}`)

    const selfLoopTask = {
      ...task, phase5b_round: 2, latest_draft_phase: 'phase5b', latest_draft_path: archivedDraft,
    }
    const selfLoopReviewer = await buildSinglePhaseReviewAgent(
      'phase5b', featureId, runDir, selfLoopTask, { round: 3 },
    )
    expect(selfLoopReviewer.inputDraftPath).toBe(archivedDraft)
    expect(selfLoopReviewer.prompt).toContain(`Read ${archivedDraft}`)
    expect(selfLoopReviewer.prompt).toContain(join(
      runDir, 'context', `review_notes_${featureId}_phase5a_r5.md`,
    ))
    expect(selfLoopReviewer.prompt).toContain(join(
      runDir, 'context', `review_delta_${featureId}_phase5a_r5.md`,
    ))
  })
})

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runReviewRefactorRound } from '../../lib/reviewLoop/runReviewRefactorRound.mjs'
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
})

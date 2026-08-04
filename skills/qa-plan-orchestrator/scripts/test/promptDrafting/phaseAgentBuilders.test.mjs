import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSinglePhaseAgent, buildSinglePhaseReviewAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'

let toCleanup = []
function makeRunDir(featureId) {
  const dir = mkdtempSync(join(tmpdir(), 'phase-agent-builders-test-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n')
  writeFileSync(join(dir, 'context', `review_notes_${featureId}.md`), '# rn\n')
  writeFileSync(join(dir, 'context', `review_delta_${featureId}.md`), '# rd\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4a_r1.md'), '- <P1> Scenario one\n    - step\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  toCleanup.push(dir)
  return dir
}

afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phaseAgentBuilders.mjs ->
// test/promptDrafting/phaseAgentBuilders.test.mjs). This is the buildSinglePhaseAgent /
// buildSinglePhaseReviewAgent half of the original combined
// "phaseTaskPrompt.mjs / phaseAgentBuilders.mjs" test -- see phaseTaskPrompt.test.mjs for
// the buildSingleRequest half. Sequencing and every write/assert step are unchanged.
describe('phaseAgentBuilders.mjs (batch-5 leaf)', () => {
  it('builds phase5a reviewer paths with immutable phase and round identity', async () => {
    const dir = makeRunDir('FEAT1')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '- <P1> Scenario one\n    - step\n')

    const review = await buildSinglePhaseReviewAgent('phase5a', 'FEAT1', dir, {
      feature_id: 'FEAT1',
      phase5a_round: 0,
      phase5a_disk_round: 0,
    })

    expect(review.outputFile).toBe(join(dir, 'phase5a_review_output_r1.md'))
    expect(review.outputDraftPath).toBe(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'review_notes_FEAT1_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'review_delta_FEAT1_phase5a_r1.md'))
    expect(review.prompt).not.toContain(join(dir, 'context', 'review_notes_FEAT1.md'))
  })

  it('builds a full phase3 agent descriptor, then a phase5b review agent descriptor', async () => {
    const dir = makeRunDir('FEAT1')
    const agent = await buildSinglePhaseAgent('phase3', 'FEAT1', dir, { feature_id: 'FEAT1' })
    expect(agent.agentId).toBe('phase3')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '- <P1> Scenario one\n    - step\n')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '- <P1> Scenario one\n    - step\n')
    unlinkSync(join(dir, 'context', 'review_notes_FEAT1.md'))
    unlinkSync(join(dir, 'context', 'review_delta_FEAT1.md'))
    writeFileSync(join(dir, 'context', 'review_notes_FEAT1_phase5a_r1.md'), '# rn\n')
    writeFileSync(join(dir, 'context', 'review_delta_FEAT1_phase5a_r1.md'), '# rd\n')
    writeFileSync(join(dir, 'context', `checkpoint_audit_FEAT1.md`), '# ca\n')
    writeFileSync(join(dir, 'context', `checkpoint_delta_FEAT1.md`), '# cd\n')
    const review = await buildSinglePhaseReviewAgent('phase5b', 'FEAT1', dir, {
      feature_id: 'FEAT1',
      latest_draft_path: join(dir, 'drafts', 'qa_plan_phase5a_r1.md'),
    })
    expect(review.agentName).toBe('qa-reviewer')
    expect(review.prompt).toContain(join(dir, 'context', 'review_notes_FEAT1_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'review_delta_FEAT1_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'checkpoint_audit_FEAT1_phase5b_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'checkpoint_delta_FEAT1_phase5b_r1.md'))
  })

  it('gives phase6 the accepted round-specific review and checkpoint artifacts', async () => {
    const dir = makeRunDir('FEAT1')
    const draft = join(dir, 'drafts', 'qa_plan_phase5b_r2.md')
    writeFileSync(draft, '- <P1> Scenario one\n    - step\n')
    writeFileSync(join(dir, 'task.json'), JSON.stringify({
      feature_id: 'FEAT1', latest_draft_path: draft, phase5a_round: 7, phase5b_round: 2,
    }))
    for (const name of [
      'review_notes_FEAT1_phase5a_r7.md',
      'review_delta_FEAT1_phase5a_r7.md',
      'checkpoint_audit_FEAT1_phase5b_r2.md',
      'checkpoint_delta_FEAT1_phase5b_r2.md',
    ]) writeFileSync(join(dir, 'context', name), `# ${name}\n`)

    const agent = await buildSinglePhaseAgent('phase6', 'FEAT1', dir, {
      feature_id: 'FEAT1',
      latest_draft_path: draft,
      phase5a_round: 7,
      phase5b_round: 2,
    })

    expect(agent.prompt).toContain(join(dir, 'context', 'review_notes_FEAT1_phase5a_r7.md'))
    expect(agent.prompt).toContain(join(dir, 'context', 'review_delta_FEAT1_phase5a_r7.md'))
    expect(agent.prompt).toContain(join(dir, 'context', 'checkpoint_audit_FEAT1_phase5b_r2.md'))
    expect(agent.prompt).toContain(join(dir, 'context', 'checkpoint_delta_FEAT1_phase5b_r2.md'))
    expect(agent.prompt).not.toContain(join(dir, 'context', 'review_notes_FEAT1.md'))
  })
})

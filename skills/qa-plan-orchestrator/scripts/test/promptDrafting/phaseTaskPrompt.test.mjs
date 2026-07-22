import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSingleRequest } from '../../lib/promptDrafting/phaseTaskPrompt.mjs'

let toCleanup = []
function makeRunDir(featureId) {
  const dir = mkdtempSync(join(tmpdir(), 'phase-task-prompt-test-'))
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
// leaf has its own mirrored test file (lib/promptDrafting/phaseTaskPrompt.mjs ->
// test/promptDrafting/phaseTaskPrompt.test.mjs). The original aggregate had one combined
// test ("phaseTaskPrompt.mjs / phaseAgentBuilders.mjs: build a full phase3 agent
// descriptor") spanning two leaves; its buildSingleRequest step is the part that exercises
// phaseTaskPrompt.mjs directly and moves here unchanged. The buildSinglePhaseAgent /
// buildSinglePhaseReviewAgent steps (phaseAgentBuilders.mjs, which wraps buildSingleRequest
// internally) moved to phaseAgentBuilders.test.mjs with their own copy of this same
// makeRunDir fixture.
describe('phaseTaskPrompt.mjs (batch-5 leaf)', () => {
  it('builds a full phase3 request', async () => {
    const dir = makeRunDir('FEAT1')
    const request = await buildSingleRequest('phase3', 'FEAT1', dir, { feature_id: 'FEAT1' })
    expect(request.source.phase).toBe('phase3')
  })
})

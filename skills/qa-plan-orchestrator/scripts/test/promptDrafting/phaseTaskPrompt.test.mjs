import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildFrozenSupplementalResearchBlock, buildSingleRequest } from '../../lib/promptDrafting/phaseTaskPrompt.mjs'
import { frozenRuntimeDigest } from '../../lib/frozenEvidence/runtime.mjs'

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

function writeFrozenRuntime(dir, featureId) {
  const runtime = {
    manifestPath: '/frozen/manifest.json', manifestDigest: 'a'.repeat(64), featureId,
    lane: 'cutoff_clean', trial: 1, asOf: '2026-01-01T00:00:00.000Z',
    families: {
      supplemental_research: {
        status: 'frozen', files: [{ target_path: 'context/research.md' }],
      },
    },
  }
  const binding = {
    manifest_path: runtime.manifestPath, manifest_digest: runtime.manifestDigest,
    runtime_digest: frozenRuntimeDigest(runtime), lane: runtime.lane, trial: runtime.trial,
  }
  const task = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8'))
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ ...task, frozen_evidence: binding }))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ frozen_evidence: binding }))
  writeFileSync(join(dir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtime))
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
  it('in frozen mode forbids live supplemental research and names only materialized reservoir files', async () => {
    const block = await buildFrozenSupplementalResearchBlock('phase4a', '/trial', async () => ({
      families: { supplemental_research: { status: 'frozen', files: [{ target_path: 'context/research.md' }] } },
    }))
    expect(block).toContain('/trial/context/research.md')
    expect(block).toContain('do not invoke any live research skill')
    expect(block).toContain('frozen_evidence_gap_phase4a.json')
    expect(block).toMatch(/^\n\nFrozen evidence mode:/)
    expect(block).toMatch(/and stop\.\n$/)
  })

  it('preserves blank-line separators around frozen instructions in a phase task', async () => {
    const dir = makeRunDir('FEAT1')
    writeFrozenRuntime(dir, 'FEAT1')

    const request = await buildSingleRequest('phase4a', 'FEAT1', dir, { feature_id: 'FEAT1' })
    const prompt = request.request.task

    expect(prompt).toContain('- Do not invoke a live supplemental-research skill.\n\nFrozen evidence mode:')
    expect(prompt).toContain('and stop.\n\n- Return the written artifact paths in the session result.')
    expect(prompt).not.toContain('skill.\n\n\nFrozen evidence mode:')
  })

  it('builds a full phase3 request', async () => {
    const dir = makeRunDir('FEAT1')
    const request = await buildSingleRequest('phase3', 'FEAT1', dir, { feature_id: 'FEAT1' })
    expect(request.source.phase).toBe('phase3')
  })
})

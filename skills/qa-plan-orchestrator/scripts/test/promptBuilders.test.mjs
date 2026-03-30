import { describe, it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildSinglePhaseReviewAgent } from '../lib/promptBuilders.mjs'

async function makeRunDir(featureId) {
  const dir = await mkdtemp(join(tmpdir(), 'fqpo-prompt-test-'))
  await mkdir(join(dir, 'drafts'), { recursive: true })
  await mkdir(join(dir, 'context'), { recursive: true })
  // Write prerequisite files so assertPhasePrerequisites passes for phase5a and phase5b
  await writeFile(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# draft\n')
  await writeFile(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# artifact lookup\n')
  await writeFile(join(dir, 'context', `review_notes_${featureId}.md`), '# review notes\n')
  await writeFile(join(dir, 'context', `review_delta_${featureId}.md`), '# review delta\n')
  await writeFile(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: '' }))
  return dir
}

describe('buildSinglePhaseReviewAgent', () => {
  it('returns agentId matching phaseId for phase5a', async () => {
    const dir = await makeRunDir('TEST-1')
    try {
      const agent = await buildSinglePhaseReviewAgent('phase5a', 'TEST-1', dir, {})
      expect(agent.agentId).toBe('phase5a')
      expect(agent.agentName).toBe('qa-reviewer')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('returns agentId matching phaseId for phase5b', async () => {
    const dir = await makeRunDir('TEST-1')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
      const agent = await buildSinglePhaseReviewAgent('phase5b', 'TEST-1', dir, {})
      expect(agent.agentId).toBe('phase5b')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase5a prompt contains report-only instruction', async () => {
    const dir = await makeRunDir('TEST-2')
    try {
      const agent = await buildSinglePhaseReviewAgent('phase5a', 'TEST-2', dir, {})
      expect(agent.prompt).toContain('do NOT edit or write the draft file')
      expect(agent.prompt).toContain('report-only')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase5b prompt contains report-only instruction', async () => {
    const dir = await makeRunDir('TEST-3')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
      const agent = await buildSinglePhaseReviewAgent('phase5b', 'TEST-3', dir, {})
      expect(agent.prompt).toContain('do NOT edit or write the draft file')
      expect(agent.prompt).toContain('report-only')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('throws for unsupported phaseId', async () => {
    const dir = await makeRunDir('TEST-4')
    try {
      await expect(buildSinglePhaseReviewAgent('phase4a', 'TEST-4', dir, {})).rejects.toThrow('only supports phase5a and phase5b')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

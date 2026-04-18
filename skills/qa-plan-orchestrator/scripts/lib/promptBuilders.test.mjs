import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildPhase1Agents,
  buildSinglePhaseAgent,
  buildSinglePhaseReviewAgent,
  USAGE_REPORTING_INSTRUCTION,
} from './promptBuilders.mjs'

const tempDirs = []

async function makeRunDir() {
  const runDir = await mkdtemp(join(tmpdir(), 'qa-plan-orch-'))
  tempDirs.push(runDir)
  return runDir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(async (dir) => {
    await import('node:fs/promises').then(({ rm }) => rm(dir, { recursive: true, force: true }))
  }))
})

describe('promptBuilders prompt extraction', () => {
  it('buildPhase1Agents returns non-empty prompts from normalized request payload', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCIN-2681',
      runDir,
      { has_supporting_artifacts: false },
      { requested_source_families: ['jira', 'confluence'] }
    )

    expect(agents).toHaveLength(2)
    expect(agents[0].prompt).toBeTypeOf('string')
    expect(agents[0].prompt.length).toBeGreaterThan(0)
    expect(agents[1].prompt).toBeTypeOf('string')
    expect(agents[1].prompt.length).toBeGreaterThan(0)
  })

  it('buildSinglePhaseAgent returns non-empty prompt for phase3', async () => {
    const runDir = await makeRunDir()
    await mkdir(join(runDir, 'context'), { recursive: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ latest_draft_path: null }, null, 2))
    await writeFile(join(runDir, 'context', 'artifact_lookup_BCIN-2681.md'), '# artifact lookup\n')

    const agent = await buildSinglePhaseAgent('phase3', 'BCIN-2681', runDir, {})
    expect(agent.prompt).toBeTypeOf('string')
    expect(agent.prompt.length).toBeGreaterThan(0)
  })
})

describe('usage reporting instruction is appended to every phase prompt', () => {
  const featureId = 'BCIN-999'

  async function seedMinimalContext(runDir) {
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ latest_draft_path: null }, null, 2))
    await writeFile(join(runDir, 'context', `artifact_lookup_${featureId}.md`), '# artifact lookup\n')
    await writeFile(join(runDir, 'context', `review_notes_${featureId}.md`), '# review notes\n')
    await writeFile(join(runDir, 'context', `review_delta_${featureId}.md`), '# review delta\n')
    await writeFile(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), '# checkpoint audit\n')
    await writeFile(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), '# checkpoint delta\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n')
  }

  it('instruction block references ## Usage with input_tokens/output_tokens', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/## Usage/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/input_tokens/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/output_tokens/)
  })

  it.each(['jira', 'confluence', 'github', 'figma'])(
    'phase1 %s agent prompt ends with the instruction',
    async (family) => {
      const runDir = await makeRunDir()
      const agents = await buildPhase1Agents(
        featureId,
        runDir,
        { has_supporting_artifacts: false },
        { requested_source_families: [family] },
      )
      expect(agents[0].prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )

  it.each(['phase3', 'phase4a', 'phase4b', 'phase6'])(
    '%s single-phase agent prompt contains the instruction',
    async (phaseId) => {
      const runDir = await makeRunDir()
      await seedMinimalContext(runDir)
      const agent = await buildSinglePhaseAgent(phaseId, featureId, runDir, {})
      expect(agent.prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )

  it.each(['phase5a', 'phase5b'])(
    '%s review agent prompt contains the instruction',
    async (phaseId) => {
      const runDir = await makeRunDir()
      await seedMinimalContext(runDir)
      const agent = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, {})
      expect(agent.prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )
})

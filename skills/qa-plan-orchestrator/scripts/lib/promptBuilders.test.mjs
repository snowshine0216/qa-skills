import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildPhase1Agents, buildSinglePhaseAgent } from './promptBuilders.mjs'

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

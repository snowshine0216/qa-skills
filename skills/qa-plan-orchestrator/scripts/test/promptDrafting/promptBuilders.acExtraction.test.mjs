import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { rm } from 'node:fs/promises'
import { buildPhase1Agents } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'

const tempDirs = []
async function makeRunDir() {
  const runDir = await mkdtemp(join(tmpdir(), 'qa-plan-orch-jira-ac-'))
  tempDirs.push(runDir)
  return runDir
}
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('jira sub-agent — three-tier Acceptance Criteria extraction', () => {
  it('embeds the "## Acceptance Criteria" section instruction with three-tier rules', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false },
      { requested_source_families: ['jira'] }
    )

    expect(agents).toHaveLength(1)
    const prompt = agents[0].prompt

    expect(prompt).toContain('## Acceptance Criteria')
    expect(prompt).toMatch(/tier 1/i)
    expect(prompt).toMatch(/tier 2/i)
    expect(prompt).toMatch(/tier 3/i)
    expect(prompt).toContain('| ac_id |')
    expect(prompt).toContain('source')
    expect(prompt).toContain('explicit')
    expect(prompt).toContain('derived')
    expect(prompt).toContain('_no acceptance criteria found_')
  })
})

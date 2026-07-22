import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { rm } from 'node:fs/promises'
import { buildPhase1Agents } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'

const tempDirs = []
async function makeRunDir() {
  const runDir = await mkdtemp(join(tmpdir(), 'qa-plan-orch-confluence-contracts-'))
  tempDirs.push(runDir)
  return runDir
}
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('confluence sub-agent — testable contracts extraction', () => {
  it('instructs the agent to write a second artifact `design_contracts_<feature-id>.md`', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false, seed_confluence_url: 'https://example.atlassian.net/wiki/p/1' },
      { requested_source_families: ['confluence'] },
    )
    expect(agents).toHaveLength(1)
    const prompt = agents[0].prompt
    expect(prompt).toContain(`design_contracts_BCED-4819.md`)
  })

  it('names the five contract-extraction lenses in the confluence prompt', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false, seed_confluence_url: 'https://example.atlassian.net/wiki/p/1' },
      { requested_source_families: ['confluence'] },
    )
    const prompt = agents[0].prompt
    // The five contract categories the agent must extract verbatim from the design doc.
    expect(prompt).toMatch(/normative clauses/i)
    expect(prompt).toMatch(/key risk area/i)
    expect(prompt).toMatch(/internal[- ]state contracts/i)
    expect(prompt).toMatch(/negative requirements/i)
    expect(prompt).toMatch(/permutation/i)
  })

  it('instructs the agent to capture verbatim "MUST" / "MUST NOT" / "should" / "should NOT" clauses', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false, seed_confluence_url: 'https://example.atlassian.net/wiki/p/1' },
      { requested_source_families: ['confluence'] },
    )
    const prompt = agents[0].prompt
    expect(prompt).toContain('MUST')
    expect(prompt).toContain('MUST NOT')
    expect(prompt).toMatch(/verbatim/i)
  })

  it('includes a worked example showing the design_contracts schema columns', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false, seed_confluence_url: 'https://example.atlassian.net/wiki/p/1' },
      { requested_source_families: ['confluence'] },
    )
    const prompt = agents[0].prompt
    expect(prompt).toContain('| contract_id |')
    expect(prompt).toContain('| category |')
    expect(prompt).toContain('| source_section |')
    expect(prompt).toContain('| verbatim_text |')
  })

  it('does not instruct the agent to invent contracts when the design doc has none', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false, seed_confluence_url: 'https://example.atlassian.net/wiki/p/1' },
      { requested_source_families: ['confluence'] },
    )
    const prompt = agents[0].prompt
    // The fallback line must be present so the agent does not hallucinate contracts.
    expect(prompt).toMatch(/_no .* (extracted|found)_/i)
  })

  it('only enables the contracts artifact when confluence source family is requested', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false },
      { requested_source_families: ['jira'] },
    )
    expect(agents).toHaveLength(1)
    const prompt = agents[0].prompt
    expect(prompt).not.toContain('design_contracts_BCED-4819.md')
  })
})

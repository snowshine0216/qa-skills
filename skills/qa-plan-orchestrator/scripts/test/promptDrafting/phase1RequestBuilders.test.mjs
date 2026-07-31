import { describe, it, expect } from 'vitest'
import { buildPhase1Request, buildPhase1Agents, buildFigmaRecapturePrompt } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase1RequestBuilders.mjs ->
// test/promptDrafting/phase1RequestBuilders.test.mjs). Assertion unchanged. (The AC-11
// sentinel-specific coverage for this same module lives separately in
// promptBuilders.figmaSentinel.test.mjs -- pre-existing, out of this finding's scope.)
describe('phase1RequestBuilders.mjs (batch-5 leaf)', () => {
  it('builds a phase1 request and agent list', async () => {
    const req = buildPhase1Request('jira', 'FEAT1', '/rd', { has_supporting_artifacts: false }, {})
    expect(req.source.source_family).toBe('jira')
    const agents = await buildPhase1Agents('FEAT1', '/rd', { has_supporting_artifacts: false }, { requested_source_families: ['jira'] })
    expect(agents.length).toBe(1)
    expect(buildFigmaRecapturePrompt('FEAT1', '/rd', {}, {})).toContain('figma evidence sub-agent')
  })
})

describe('buildPhase1Agents — evidence carry-forward', () => {
  const task = { requested_source_families: ['jira', 'confluence', 'figma', 'github'] }

  // runSourceFamilyAgents short-circuits ONLY when every agent is precomputed, so
  // leaving a carried-forward family in the list would re-dispatch all four the
  // moment one live family (github) needs to run. Dropping it from the list is
  // what actually saves the dispatch.
  it('drops the families whose evidence was carried forward', async () => {
    const run = {
      has_supporting_artifacts: false,
      evidence_reused_from: '20260727T111947Z-b9510658',
      evidence_reuse: { families_reused: ['jira', 'confluence', 'figma'] },
    }

    const agents = await buildPhase1Agents('FEAT1', '/rd', run, task)

    expect(agents.map((a) => a.agentId)).toEqual(['github'])
  })

  it('dispatches every family when nothing was carried forward', async () => {
    const agents = await buildPhase1Agents('FEAT1', '/rd', { has_supporting_artifacts: false }, task)

    expect(agents.map((a) => a.agentId)).toEqual(['jira', 'confluence', 'figma', 'github'])
  })

  it('still dispatches a family the reuse manifest reports as re-fetched', async () => {
    const run = {
      has_supporting_artifacts: false,
      evidence_reused_from: 'r1',
      evidence_reuse: { families_reused: ['jira'] },
    }

    const agents = await buildPhase1Agents('FEAT1', '/rd', run, task)

    expect(agents.map((a) => a.agentId)).toEqual(['confluence', 'figma', 'github'])
  })

  it('keeps the supporting-issue agents, which reuse never covers', async () => {
    const run = {
      has_supporting_artifacts: true,
      evidence_reused_from: 'r1',
      evidence_reuse: { families_reused: ['jira', 'confluence', 'figma', 'github'] },
    }

    const agents = await buildPhase1Agents('FEAT1', '/rd', run, { ...task, supporting_issue_keys: ['SUP-1'] })

    expect(agents.map((a) => a.agentId)).toEqual(['supporting-SUP-1'])
  })

  it('feeds the same prepared retained/excluded inventory to the github dispatch', async () => {
    const keyInventory = {
      status: 'ok', as_of: '2026-07-19', exclude_defects: false,
      retained_keys: ['BCIN-8194', 'BCIN-7815', 'BCIN-9107'],
      excluded_keys: ['BCIN-9168'],
      rows: [
        { key: 'BCIN-8194', excluded: false },
        { key: 'BCIN-7815', excluded: false },
        { key: 'BCIN-9107', excluded: false },
        { key: 'BCIN-9168', excluded: true },
      ],
      gaps: [],
    }
    const agents = await buildPhase1Agents(
      'BCIN-8194', '/rd', { has_supporting_artifacts: false },
      { requested_source_families: ['github'], backtest: { as_of: '2026-07-19' } },
      { keyInventory },
    )
    const prompt = agents[0].prompt
    const dispatchLine = prompt.split('\n').find((line) => line.includes('at dispatch time'))

    expect(dispatchLine).toContain('BCIN-7815')
    expect(dispatchLine).toContain('BCIN-9107')
    expect(dispatchLine).not.toContain('BCIN-9168')
    expect(prompt).toContain('BCIN-9168')
    expect(prompt).toContain('Do NOT search for these keys')
  })
})

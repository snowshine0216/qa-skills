import { describe, it, expect } from 'vitest'
import { buildStageFileMap } from '../lib/costHookBridge.mjs'

const featureId = 'BCIN-7289'

describe('buildStageFileMap', () => {
  it('maps single-round phases (phase0, phase2, phase7) to their primary artifact or null', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    // Phase 0/2/7 are orchestrator-only; no agent file → no usage mapping
    expect(map.phase0).toBeUndefined()
    expect(map.phase2).toBeUndefined()
    expect(map.phase7).toBeUndefined()
  })

  it('maps phase1 per source family with sub-stage ids', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: ['jira', 'confluence'], deep_research_topics: [] },
    })
    expect(map['phase1::jira']).toEqual({
      path: 'phase1_jira_output.md',
      attempt: 1,
    })
    expect(map['phase1::confluence']).toEqual({
      path: 'phase1_confluence_output.md',
      attempt: 1,
    })
  })

  it('maps phase3 coverage ledger and per-topic research artifacts', () => {
    const map = buildStageFileMap({
      featureId,
      task: {
        requested_source_families: [],
        deep_research_topics: ['report_editor_workstation_functionality'],
      },
    })
    expect(map.phase3).toEqual({
      path: 'phase3_output.md',
      attempt: 1,
    })
    expect(map['phase3::research::report_editor_workstation_functionality']).toEqual({
      path: `context/deep_research_tavily_report_editor_workstation_${featureId}.md`,
      attempt: 1,
    })
  })

  it('maps phase4a/4b/5a/5b/6 with their current round number from task', () => {
    const map = buildStageFileMap({
      featureId,
      task: {
        requested_source_families: [],
        deep_research_topics: [],
        phase4a_round: 2,
        phase5a_round: 1,
      },
    })
    expect(map.phase4a).toEqual({
      path: 'drafts/qa_plan_phase4a_r2.md',
      attempt: 2,
    })
    expect(map.phase5a).toEqual({
      path: 'phase5a_review_output.md',
      attempt: 1,
    })
  })

  it('defaults round to 1 when task does not have the round key', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    expect(map.phase4a.attempt).toBe(1)
    expect(map.phase4a.path).toBe('drafts/qa_plan_phase4a_r1.md')
  })

  it('phase1 source families map to *_output.md files, not context/* side-effects', () => {
    const map = buildStageFileMap({ featureId: 'F123', task: { requested_source_families: ['jira', 'confluence', 'github', 'figma'] } })
    expect(map['phase1::jira'].path).toBe('phase1_jira_output.md')
    expect(map['phase1::confluence'].path).toBe('phase1_confluence_output.md')
    expect(map['phase1::github'].path).toBe('phase1_github_output.md')
    expect(map['phase1::figma'].path).toBe('phase1_figma_output.md')
  })

  it('phase3/5a/5b/6 map to *_output.md files, not context/* side-effects', () => {
    const map = buildStageFileMap({
      featureId: 'F123',
      task: { phase5a_round: 1, phase5b_round: 1, phase6_round: 1 },
    })
    expect(map['phase3'].path).toBe('phase3_output.md')
    expect(map['phase5a'].path).toBe('phase5a_review_output.md')
    expect(map['phase5b'].path).toBe('phase5b_output.md')
    expect(map['phase6'].path).toBe('phase6_output.md')
  })
})

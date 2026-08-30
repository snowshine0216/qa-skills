import { describe, it, expect } from 'vitest'
import { buildStageFileMap, completedRounds } from '../../lib/cost/costHookBridge.mjs'

const featureId = 'BCIN-7289'

describe('buildStageFileMap', () => {
  it('maps single-round phases (phase0, phase2) as unmapped and phase7 to LLM artifacts', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    // Phase 0/2 are orchestrator-only; no agent file → no usage mapping
    expect(map.phase0).toBeUndefined()
    expect(map.phase2).toBeUndefined()
    expect(map.phase7).toBeUndefined()
    expect(map['phase7::classifier']).toEqual({
      stage: 'phase7::classifier',
      attempt: 1,
      candidates: [
        { path: 'objects_classifier_output.md.usage.json', estimate: false },
        { path: 'objects_classifier_output.md', estimate: true },
      ],
    })
    expect(map['phase7::wiki']).toEqual({
      stage: 'phase7::wiki',
      attempt: 1,
      candidates: [
        { path: `context/wiki_article_${featureId}.md.usage.json`, estimate: false },
        { path: `context/wiki_article_${featureId}.md`, estimate: true },
      ],
    })
  })

  it('maps simplified v5 stages to usage sidecars and skips nested plus unrun Current-QPO phases', () => {
    const map = buildStageFileMap({
      featureId,
      task: {
        generator: 'simplified',
        requested_source_families: ['jira'],
        deep_research_topics: [],
        phase4a_shards: ['grid'],
        phase4a_round: 1,
        phase4b_round: 1,
        phase5a_round: 1,
        phase5b_round: 2,
        phase6_round: 1,
      },
    })

    expect(map.phase_v5_analyze).toEqual({
      stage: 'phase_v5_analyze',
      attempt: 1,
      path: 'coverage_brief.json.usage.json',
    })
    expect(map.phase_v5_draft).toEqual({
      stage: 'phase_v5_draft',
      attempt: 1,
      path: 'qa_plan_final.md.usage.json',
    })
    expect(map.phase_v5_review).toEqual({
      stage: 'phase_v5_review',
      attempt: 1,
      path: 'review_findings.md.usage.json',
    })
    expect(map.phase_v5_refactor).toEqual({
      stage: 'phase_v5_refactor',
      attempt: 1,
      path: 'qa_plan_refactored.md.usage.json',
    })

    expect(map.evidence_analysis).toBeUndefined()
    expect(map.plan_generation).toBeUndefined()
    expect(map.conditional_review).toBeUndefined()
    expect(map['phase4a::attempt::1']).toBeUndefined()
    expect(map['phase4b::attempt::1']).toBeUndefined()
    expect(map['phase5a::attempt::1']).toBeUndefined()
    expect(map['phase6::attempt::1']).toBeUndefined()
    expect(map['phase4a::shard::grid::attempt::1']).toBeUndefined()

    expect(map.phase4_5).toBeDefined()
    expect(map['phase5b::attempt::1']).toMatchObject({ stage: 'phase5b', attempt: 1 })
    expect(map['phase5b::attempt::2']).toMatchObject({ stage: 'phase5b', attempt: 2 })
    expect(map['phase1::jira']).toBeDefined()
    expect(map['phase7::classifier']).toBeDefined()
    expect(map['phase7::wiki']).toBeDefined()
  })

  it('keeps Current-QPO mappings when generator is unset', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    expect(map['phase4a::attempt::1']).toMatchObject({ stage: 'phase4a', attempt: 1 })
    expect(map.phase_v5_analyze).toBeUndefined()
    expect(map.phase_v5_draft).toBeUndefined()
    expect(map.phase_v5_review).toBeUndefined()
    expect(map.phase_v5_refactor).toBeUndefined()
  })

  it('maps phase4_5 (xf-audit) to its JSON deliverable with estimate fallback (BCIN-8324 #5 / BCVE-8234 #3)', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    expect(map.phase4_5).toBeDefined()
    expect(map.phase4_5.stage).toBe('phase4_5')
    const candidate = map.phase4_5.candidates.find((c) => c.path === 'xf_audit.json')
    expect(candidate).toBeDefined()
    // Estimate must be enabled so the stage reports `estimated` (input augmented
    // from xf_audit.json.prompt.txt) instead of `not_reported`.
    expect(candidate.estimate).toBe(true)
  })

  it('maps phase1 per source family with sub-stage ids', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: ['jira', 'confluence'], deep_research_topics: [] },
    })
    expect(map['phase1::jira']).toEqual({
      stage: 'phase1',
      path: 'phase1_jira_output.md',
      attempt: 1,
    })
    expect(map['phase1::confluence']).toEqual({
      stage: 'phase1',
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
    expect(map.phase3).toMatchObject({ stage: 'phase3', attempt: 1 })
    expect(map.phase3.candidates[0].path).toBe('phase3_output.md')
    expect(map['phase3::research::report_editor_workstation_functionality']).toEqual({
      path: `context/deep_research_tavily_report_editor_workstation_${featureId}.md`,
      attempt: 1,
    })
  })

  it('maps every discovered round for phase4a/4b/5a/5b/6', () => {
    const map = buildStageFileMap({
      featureId,
      task: {
        requested_source_families: [],
        deep_research_topics: [],
        phase4a_round: 3,
        phase4b_round: 3,
        phase5a_round: 3,
        phase5b_round: 3,
        phase6_round: 3,
      },
    })

    expect(map['phase4a::attempt::1']).toMatchObject({ stage: 'phase4a', attempt: 1 })
    expect(map['phase4a::attempt::2']).toMatchObject({ stage: 'phase4a', attempt: 2 })
    expect(map['phase4a::attempt::3']).toMatchObject({ stage: 'phase4a', attempt: 3 })
    expect(map['phase5b::attempt::3'].candidates[0].path).toBe('phase5b_review_output_r3.md')
    expect(map['phase5b::attempt::3'].candidates[1].path).toBe('phase5b_review_output.md')
    expect(map['phase5b::attempt::3'].candidates[2].path).toBe('drafts/qa_plan_phase5b_r3.md')
  })

  it('maps every exhaustive Phase 4a shard usage sidecar as its own cost row', () => {
    const map = buildStageFileMap({
      featureId: 'F123',
      task: { phase4a_round: 2, phase4a_shards: ['grid', 'history'] },
    })
    expect(map['phase4a::shard::grid::attempt::2']).toEqual({
      stage: 'phase4a::shard::grid',
      attempt: 2,
      path: 'drafts/qa_plan_phase4a_shard_grid_r2.md.usage.json',
    })
    expect(map['phase4a::shard::history::attempt::1'].path)
      .toBe('drafts/qa_plan_phase4a_shard_history_r1.md.usage.json')
  })

  it('defaults attempt 1 when task does not have the round key', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    expect(map['phase4a::attempt::1']).toMatchObject({ stage: 'phase4a', attempt: 1 })
    expect(map['phase4a::attempt::1'].candidates[0].path).toBe('phase4a_output_r1.md')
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
    expect(map['phase3'].candidates[0].path).toBe('phase3_output.md')
    expect(map['phase5a::attempt::1'].candidates[0].path).toBe('phase5a_review_output_r1.md')
    expect(map['phase5b::attempt::1'].candidates[0].path).toBe('phase5b_review_output_r1.md')
    expect(map['phase6::attempt::1'].candidates[0].path).toBe('phase6_output_r1.md')
  })
})

describe('completedRounds — disk_round inclusion', () => {
  it('returns [1] when round=0 and disk_round=1', () => {
    expect(completedRounds({ phase4a_round: 0, phase4a_disk_round: 1 }, 'phase4a')).toEqual([1])
  })

  it('returns [1,2,3] when round=2 and disk_round=3', () => {
    expect(completedRounds({ phase4a_round: 2, phase4a_disk_round: 3 }, 'phase4a')).toEqual([1, 2, 3])
  })

  it('returns [1,2] when round=2 and disk_round=0 (legacy/edge)', () => {
    expect(completedRounds({ phase4a_round: 2, phase4a_disk_round: 0 }, 'phase4a')).toEqual([1, 2])
  })

  it('returns [1] when both are 0 (preserve existing minimum-1 behavior)', () => {
    expect(completedRounds({}, 'phase4a')).toEqual([1])
  })
})

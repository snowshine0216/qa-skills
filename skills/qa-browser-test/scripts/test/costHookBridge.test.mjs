import { describe, it, expect } from 'vitest'
import { buildStageFileMap } from '../lib/costHookBridge.mjs'

describe('buildStageFileMap', () => {
  it('returns the 8 base stages for an empty task (no scenarios, no wiki injection)', () => {
    const map = buildStageFileMap({ runDir: '/tmp/run', task: {} })
    expect(Object.keys(map)).toEqual(expect.arrayContaining([
      'dependency_classification',
      'test_plan',
      'review',
      'final_report',
      'knowledge_retrieval',
      'suggestion_generation',
      'learning',
    ]))
  })

  it('maps dependency_classification to dependency_classification.md', () => {
    const map = buildStageFileMap({ runDir: '/tmp/run', task: {} })
    const entry = map.dependency_classification
    expect(typeof entry === 'string' ? entry : entry.path).toBe('dependency_classification.md')
  })

  it('expands task.scenarios into per-scenario execution entries', () => {
    const map = buildStageFileMap({
      runDir: '/tmp/run',
      task: { scenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }] },
    })
    expect(map['execution::scenario-01']).toBeDefined()
    expect(map['execution::scenario-02']).toBeDefined()
    const entry = map['execution::scenario-01']
    const path = typeof entry === 'string' ? entry : entry.path
    expect(path).toBe('scenario_result_scenario-01.json')
  })

  it('omits init, user_plan_approval, object_creation, github_issues (no LLM output)', () => {
    const map = buildStageFileMap({ runDir: '/tmp/run', task: {} })
    expect(map.init).toBeUndefined()
    expect(map.user_plan_approval).toBeUndefined()
    expect(map.object_creation).toBeUndefined()
    expect(map.github_issues).toBeUndefined()
  })

  it('maps knowledge_injection to a raw-dir path derived from task.run_id + source', () => {
    const map = buildStageFileMap({
      runDir: '/tmp/run',
      task: { run_id: 'BCIN-2681' },
    })
    const entry = map.knowledge_injection
    const path = typeof entry === 'string' ? entry : entry.path
    expect(path).toContain('llm_compile_output.md')
    expect(path).toContain('BCIN-2681')
  })
})

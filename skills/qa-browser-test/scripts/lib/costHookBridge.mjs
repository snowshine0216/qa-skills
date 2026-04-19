const BASE_MAP = {
  dependency_classification: 'dependency_classification.md',
  test_plan: 'test_plan_agent_output.md',
  review: 'review_result.md',
  final_report: 'final_report.md',
  knowledge_retrieval: 'context/wiki_knowledge.md',
  suggestion_generation: 'improvement_suggestions.md',
  learning: 'lessons_learned.md',
}

function knowledgeInjectionEntry(task) {
  const runId = task?.run_id || task?.issue_key
  if (!runId) return null
  const source = task?.source || 'qa-browser-test'
  return `../../knowledge/raw/${source}/${runId}/llm_compile_output.md`
}

export function buildStageFileMap({ runDir: _runDir, task = {} }) {
  const map = { ...BASE_MAP }

  const injection = knowledgeInjectionEntry(task)
  if (injection) map.knowledge_injection = injection

  const scenarios = Array.isArray(task?.scenarios) ? task.scenarios : []
  for (const s of scenarios) {
    if (s && typeof s.id === 'string') {
      map[`execution::${s.id}`] = `scenario_result_${s.id}.json`
    }
  }

  return map
}

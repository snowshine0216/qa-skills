// Pure: maps each cost-tracker stage (phase + optional sub-id) to the artifact
// file whose ## Usage block should be parsed. The hook uses this map to call
// collectUsageReportsWithFallback. Multi-subagent phases produce one entry
// per subagent so each gets its own row in cost_report.md.
//
// Stage keys use `::` as a separator since cost-tracker's keyOf() uses it
// internally for (stage, attempt) — double-colons in stage names are safe.

const ROUND_TRACKED = ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']

function currentRound(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0)
  return round > 0 ? round : 1
}

function phase1Entry(sourceFamily, featureId) {
  switch (sourceFamily) {
    case 'jira':      return { path: `context/jira_issue_${featureId}.md`, attempt: 1 }
    case 'confluence':return { path: `context/confluence_design_${featureId}.md`, attempt: 1 }
    case 'github':    return { path: `context/github_issue_${featureId}.md`, attempt: 1 }
    case 'figma':     return { path: `context/figma_${featureId}.md`, attempt: 1 }
    default:          return null
  }
}

function phase3ResearchEntry(topic, featureId) {
  // The orchestrator maps a handful of topics to friendlier filenames; for
  // anything else the default filename is deep_research_tavily_<topic>_<id>.md
  const RENAMED = {
    report_editor_workstation_functionality: 'report_editor_workstation',
    report_editor_library_vs_workstation_gap: 'library_vs_workstation_gap',
  }
  const slug = RENAMED[topic] || topic
  return { path: `context/deep_research_tavily_${slug}_${featureId}.md`, attempt: 1 }
}

function phasePrimaryEntry(phaseId, featureId, attempt) {
  switch (phaseId) {
    case 'phase3': return { path: `context/coverage_ledger_${featureId}.md`, attempt: 1 }
    case 'phase4a':return { path: `drafts/qa_plan_phase4a_r${attempt}.md`, attempt }
    case 'phase4b':return { path: `drafts/qa_plan_phase4b_r${attempt}.md`, attempt }
    case 'phase5a':return { path: `context/review_notes_${featureId}.md`, attempt }
    case 'phase5b':return { path: `context/checkpoint_audit_${featureId}.md`, attempt }
    case 'phase6': return { path: `context/quality_delta_${featureId}.md`, attempt }
    default: return null
  }
}

export function buildStageFileMap({ featureId, task = {} }) {
  const map = {}

  for (const family of task.requested_source_families || []) {
    const entry = phase1Entry(family, featureId)
    if (entry) map[`phase1::${family}`] = entry
  }

  const primaryPhases = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']
  for (const phaseId of primaryPhases) {
    const attempt = ROUND_TRACKED.includes(phaseId) ? currentRound(task, phaseId) : 1
    const entry = phasePrimaryEntry(phaseId, featureId, attempt)
    if (entry) map[phaseId] = entry
  }

  for (const topic of task.deep_research_topics || []) {
    map[`phase3::research::${topic}`] = phase3ResearchEntry(topic, featureId)
  }

  return map
}

// Pure: maps each cost-tracker stage (phase + optional sub-id) to the artifact
// file whose ## Usage block should be parsed. The hook uses this map to call
// collectUsageReportsWithFallback. Multi-subagent phases produce one entry
// per subagent so each gets its own row in cost_report.md.
//
// Stage keys use `::` as a separator since cost-tracker's keyOf() uses it
// internally for (stage, attempt) — double-colons in stage names are safe.

const ROUND_TRACKED = ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']
const SIMPLIFIED_SKIPPED_ROUNDS = new Set(['phase4a', 'phase4b', 'phase5a', 'phase6'])
const V5_USAGE_SIDECARS = Object.freeze({
  phase_v5_analyze: 'coverage_brief.json.usage.json',
  phase_v5_draft: 'qa_plan_final.md.usage.json',
  phase_v5_review: 'review_findings.md.usage.json',
  phase_v5_refactor: 'qa_plan_refactored.md.usage.json',
})

function isSimplified(task) {
  return task.generator === 'simplified'
}

function addV5StageEntries(map) {
  for (const [stage, path] of Object.entries(V5_USAGE_SIDECARS)) {
    map[stage] = { stage, attempt: 1, path }
  }
}

function addPhase7Entries(map, featureId) {
  map['phase7::classifier'] = {
    stage: 'phase7::classifier',
    attempt: 1,
    candidates: [
      { path: 'objects_classifier_output.md.usage.json', estimate: false },
      { path: 'objects_classifier_output.md', estimate: true },
    ],
  }
  map['phase7::wiki'] = {
    stage: 'phase7::wiki',
    attempt: 1,
    candidates: [
      { path: `context/wiki_article_${featureId}.md.usage.json`, estimate: false },
      { path: `context/wiki_article_${featureId}.md`, estimate: true },
    ],
  }
}

export function completedRounds(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0)
  const diskRound = Number(task?.[`${phaseId}_disk_round`] || 0)
  const max = Math.max(round, diskRound, 1)
  return Array.from({ length: max }, (_, index) => index + 1)
}

function phase1Entry(sourceFamily) {
  switch (sourceFamily) {
    case 'jira':      return { stage: 'phase1', path: 'phase1_jira_output.md',      attempt: 1 }
    case 'confluence':return { stage: 'phase1', path: 'phase1_confluence_output.md', attempt: 1 }
    case 'github':    return { stage: 'phase1', path: 'phase1_github_output.md',     attempt: 1 }
    case 'figma':     return { stage: 'phase1', path: 'phase1_figma_output.md',      attempt: 1 }
    default:          return null
  }
}

function phase3ResearchEntry(topic, featureId) {
  const RENAMED = {
    report_editor_workstation_functionality: 'report_editor_workstation',
    report_editor_library_vs_workstation_gap: 'library_vs_workstation_gap',
  }
  const slug = RENAMED[topic] || topic
  return { path: `context/deep_research_tavily_${slug}_${featureId}.md`, attempt: 1 }
}

function phaseEntry(phaseId, attempt) {
  const draft = `drafts/qa_plan_${phaseId}_r${attempt}.md`
  if (phaseId === 'phase4a') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `phase4a_output_r${attempt}.md`, estimate: false },
        { path: 'phase4a_output.md', estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  if (phaseId === 'phase4b') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `phase4b_output_r${attempt}.md`, estimate: false },
        { path: 'phase4b_output.md', estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  if (phaseId === 'phase5a' || phaseId === 'phase5b') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `${phaseId}_review_output_r${attempt}.md`, estimate: false },
        { path: `${phaseId}_review_output.md`, estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  if (phaseId === 'phase6') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `phase6_output_r${attempt}.md`, estimate: false },
        { path: 'phase6_output.md', estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  return null
}

function addPhase4aShardEntries(map, task) {
  for (const slug of task.phase4a_shards || []) {
    for (const attempt of completedRounds(task, 'phase4a')) {
      map[`phase4a::shard::${slug}::attempt::${attempt}`] = {
        stage: `phase4a::shard::${slug}`,
        attempt,
        path: `drafts/qa_plan_phase4a_shard_${slug}_r${attempt}.md.usage.json`,
      }
    }
  }
}

function addRoundTrackedEntries(map, task) {
  const simplified = isSimplified(task)
  for (const phaseId of ROUND_TRACKED) {
    if (simplified && SIMPLIFIED_SKIPPED_ROUNDS.has(phaseId)) continue
    if (phaseId === 'phase4a' && Array.isArray(task.phase4a_shards) && task.phase4a_shards.length > 0) continue
    for (const attempt of completedRounds(task, phaseId)) {
      const entry = phaseEntry(phaseId, attempt)
      if (entry) map[`${phaseId}::attempt::${attempt}`] = entry
    }
  }
}

function addPhase3Entries(map, featureId, task) {
  map.phase3 = {
    stage: 'phase3',
    attempt: 1,
    candidates: [
      { path: 'phase3_output.md', estimate: false },
      { path: `context/coverage_ledger_${featureId}.md`, estimate: true },
    ],
  }
  for (const topic of task.deep_research_topics || []) {
    map[`phase3::research::${topic}`] = phase3ResearchEntry(topic, featureId)
  }
}

function addPhase45Entry(map) {
  // Phase 4.5 writes xf_audit.json (pure JSON, no ## Usage). Estimate from that
  // deliverable plus xf_audit.json.prompt.txt (BCIN-8324 #5 / BCVE-8234 #3).
  map.phase4_5 = {
    stage: 'phase4_5',
    attempt: 1,
    candidates: [{ path: 'xf_audit.json', estimate: true }],
  }
}

export function buildStageFileMap({ featureId, task = {} }) {
  const map = {}
  const simplified = isSimplified(task)
  for (const family of task.requested_source_families || []) {
    const entry = phase1Entry(family)
    if (entry) map[`phase1::${family}`] = entry
  }
  if (simplified) addV5StageEntries(map)
  addRoundTrackedEntries(map, task)
  if (!simplified) addPhase4aShardEntries(map, task)
  addPhase3Entries(map, featureId, task)
  addPhase45Entry(map)
  addPhase7Entries(map, featureId)
  return map
}

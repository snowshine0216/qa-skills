// Pure: maps each cost-tracker stage (phase + optional sub-id) to the artifact
// file whose ## Usage block should be parsed. The hook uses this map to call
// collectUsageReportsWithFallback. Multi-subagent phases produce one entry
// per subagent so each gets its own row in cost_report.md.
//
// Stage keys use `::` as a separator since cost-tracker's keyOf() uses it
// internally for (stage, attempt) — double-colons in stage names are safe.

const ROUND_TRACKED = ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']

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

export function buildStageFileMap({ featureId, task = {} }) {
  const map = {}

  for (const family of task.requested_source_families || []) {
    const entry = phase1Entry(family)
    if (entry) map[`phase1::${family}`] = entry
  }

  for (const phaseId of ROUND_TRACKED) {
    if (phaseId === 'phase4a' && Array.isArray(task.phase4a_shards) && task.phase4a_shards.length > 0) continue
    for (const attempt of completedRounds(task, phaseId)) {
      const entry = phaseEntry(phaseId, attempt)
      if (entry) map[`${phaseId}::attempt::${attempt}`] = entry
    }
  }

  addPhase4aShardEntries(map, task)

  map.phase3 = {
    stage: 'phase3',
    attempt: 1,
    candidates: [
      { path: 'phase3_output.md', estimate: false },
      { path: `context/coverage_ledger_${featureId}.md`, estimate: true },
    ],
  }

  // Phase 4.5 (cross-functional audit) writes its verdict to xf_audit.json (pure
  // JSON, no ## Usage block) so it previously aggregated as `not_reported` despite
  // being the largest single un-costed stage (a ~156KB prompt). Map it to that
  // deliverable with estimate enabled: output is estimated from the audit JSON and
  // input is augmented from the dispatched xf_audit.json.prompt.txt sidecar, so the
  // stage reports `estimated` like its neighbors. (BCIN-8324 #5 / BCVE-8234 #3)
  map.phase4_5 = {
    stage: 'phase4_5',
    attempt: 1,
    candidates: [
      { path: 'xf_audit.json', estimate: true },
    ],
  }

  for (const topic of task.deep_research_topics || []) {
    map[`phase3::research::${topic}`] = phase3ResearchEntry(topic, featureId)
  }

  return map
}

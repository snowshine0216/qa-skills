const publicRoots = roots => ({
  code_root: roots.codeRoot,
  main_root: roots.mainRoot,
  knowledge_root: roots.knowledgeRoot,
  knowledge_display_root: roots.displayKnowledgeRoot ?? roots.knowledgeRoot,
  output_root: roots.outputRoot,
  evaluation_root: roots.evaluationRoot,
  state_root: roots.stateRoot,
})

export const buildSummary = ({ releases, artifacts, evalInventory, feedback, syncRuns, roots }) => ({
  schema_version: 1,
  counts: {
    releases: releases.length,
    pages: releases.reduce((sum, release) => sum + release.pages.length, 0),
    artifacts: artifacts.filter(artifact => artifact.category !== 'system').length,
    evaluation_runs: evalInventory.runs.length,
    evaluation_cases: evalInventory.runs.reduce((sum, run) => sum + run.case_count, 0),
    pending_feedback: feedback.filter(event => event.status === 'pending').length,
  },
  release_gate_blockers: releases.reduce((sum, release) => sum + release.counts.blockers, 0),
  evaluation_state: evalInventory.state,
  evaluation_diagnostics: evalInventory.diagnostics,
  latest_evaluation: evalInventory.runs[0] ?? null,
  latest_sync: syncRuns[0] ?? null,
  roots: publicRoots(roots),
})

export const publicArtifact = artifact => ({
  ...artifact,
})

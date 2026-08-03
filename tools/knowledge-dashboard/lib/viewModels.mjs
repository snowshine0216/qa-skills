export const buildSummary = ({ releases, artifacts, evalRuns, feedback, syncRuns }) => ({
  schema_version: 1,
  counts: {
    releases: releases.length,
    pages: releases.reduce((sum, release) => sum + release.pages.length, 0),
    artifacts: artifacts.length,
    evaluation_runs: evalRuns.length,
    evaluation_cases: evalRuns.reduce((sum, run) => sum + run.case_count, 0),
    pending_feedback: feedback.filter(event => event.status === 'pending').length,
  },
  release_gate_blockers: releases.reduce((sum, release) => sum + release.counts.blockers, 0),
  latest_evaluation: evalRuns[0] ?? null,
  latest_sync: syncRuns[0] ?? null,
})

export const publicArtifact = artifact => ({
  ...artifact,
  path: undefined,
})

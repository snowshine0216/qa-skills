// Phase 1 console summary (spec §11, plan Task 13 split). Pure builder +
// a thin console.log edge. Never includes credentials, auth headers, or
// attachment URLs — only counts, hashes, and repo-relative paths already
// present on the manifest.

export function buildRetrievalSummary({ manifest, reused = false, failed = false }) {
  const convertedXmindCount = (manifest.artifacts || []).filter((a) => a.kind === 'xmind-md' && a.status === 'usable').length
  return {
    outcome: manifest.outcome,
    reused,
    failed,
    candidates_considered: (manifest.selected || []).length + (manifest.rejected || []).length,
    selected_count: manifest.count,
    converted_xmind_count: convertedXmindCount,
    rejected_count: (manifest.rejected || []).length,
    degraded: manifest.degraded,
    failure_count: (manifest.failures || []).length,
    ranker_version: manifest.ranker_version,
    manifest_generation_path: manifest.generation_path,
  }
}

function formatSummaryLine(summary) {
  return (
    `PHASE_1_SIBLING_RETRIEVAL: outcome=${summary.outcome} ` +
    `candidates=${summary.candidates_considered} selected=${summary.selected_count} ` +
    `xmind_converted=${summary.converted_xmind_count} rejected=${summary.rejected_count} ` +
    `degraded=${summary.degraded} failures=${summary.failure_count} ` +
    `ranker=${summary.ranker_version} generation=${summary.manifest_generation_path}` +
    (summary.reused ? ' (reused)' : '') +
    (summary.failed ? ' (unexpected failure — see failures[])' : '')
  )
}

export function printRetrievalSummary(summary) {
  console.log(formatSummaryLine(summary))
}

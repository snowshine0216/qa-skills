const unavailable = 'Unavailable — not observed yet.'
const lines = (rows, numbered = false) => rows?.length
  ? rows.map((row, index) => `${numbered ? `${index + 1}.` : '-'} ${row}`).join('\n') : unavailable
function provenance(row) {
  return row.provenance?.kind === 'reconstructed'
    ? `Reconstructed at: ${row.provenance.reconstructed_at}\nObservation time: ${row.provenance.observation_time}\nSource artifact: ${row.provenance.source_path}\nSource SHA-256: ${row.provenance.source_sha256}\n` : ''
}
function recipe(row) {
  if (!row.steps) return 'Full historical recipe unavailable — this observation predates recipe snapshots.'
  return `URL: ${row.context.url}\nUsername: ${row.context.username}\nRole: ${row.context.role}
Environment: ${row.context.environment}\nProject: ${row.context.project}\nBuild: ${row.context.build}
Source revision: ${row.context.source_revision}${row.context.source_shard ? `\nSource shard: ${row.context.source_shard}` : ''}\nObserved object state: ${row.context.object_state ?? unavailable}

Exact objects:\n${lines(row.object_names)}
Prerequisites:\n${lines(row.prerequisites)}
Reproduction steps:\n${lines(row.steps, true)}
${row.intended_steps?.length ? `Intended steps — not attempted:\n${lines(row.intended_steps, true)}\n` : ''}${row.original_disposition ? `Original decision: ${row.original_disposition}\nReason: ${row.original_decision_reason}\n` : ''}Expected result: ${row.expected}\nReset or cleanup: ${row.reset}
Disposition: ${row.disposition}\nTrials: ${row.trials}\nControls: ${row.controls}\nLimitations: ${row.limitations}`
}
export function historySection(history) {
  return `## Observation history\n\n${history.map((row) =>
    `### ${row.observed_at} — ${row.state}\n\nAttempt: ${row.attempt}\nRecorded at: ${row.recorded_at ?? row.observed_at}\n${row.observation}
${provenance(row)}${recipe(row)}
Affected cases:\n${lines(row.affected_cases?.map((item) => item.name))}
Actual result: ${row.actual}\nCurrent state: ${row.current_state}\nNext action: ${row.next_action}${row.evidence?.length ? `\nSupporting evidence: ${row.evidence.join(', ')}` : ''}`).join('\n\n')}`
}

import { el, tag } from '../core/dom.mjs'
import { stamp } from '../core/format.mjs'

const recordRow = (ctx, key, value, cls) => [
  el(ctx, 'dt', { text: key }),
  el(ctx, 'dd', { cls: cls || (value ? '' : 'null'), text: value || 'not recorded' }),
]

const unreadableRows = (ctx, run) => run.state_read_failure ? [
  el(ctx, 'dt', { text: 'run.json' }),
  el(ctx, 'dd', {}, [
    tag(ctx, 'unreadable', 'red'), ' ', run.state_read_failure.reason || 'no reason recorded',
    el(ctx, 'div', { cls: 'none', text: 'every field below is read out of this file, so “not recorded” '
      + 'here means “could not look”, not “nothing was written”' }),
  ]),
] : []

const workflowRows = (ctx, run) => {
  const phase = run.phase_state || null
  return [
    ...recordRow(ctx, 'task.json', run.task_state_read_failure
      ? 'unreadable — ' + (run.task_state_read_failure.reason || 'no reason recorded') : 'readable or absent'),
    ...recordRow(ctx, 'run_key', run.run_key),
    ...recordRow(ctx, 'status', run.status),
    ...recordRow(ctx, 'effective phase', phase?.effective_phase),
    ...recordRow(ctx, 'phase source', phase?.source ? phase.source.replace(/_/g, ' ') : null),
    ...recordRow(ctx, 'task current phase', phase?.task_current_phase),
    ...recordRow(ctx, 'terminal trace', phase?.terminal_trace
      ? phase.terminal_trace.stage + ' attempt ' + phase.terminal_trace.attempt + ' ' + phase.terminal_trace.lifecycle
        + (phase.terminal_trace.error ? ' — ' + phase.terminal_trace.error : '') : null),
    ...recordRow(ctx, 'started_at', stamp(ctx, run.started_at)),
    ...recordRow(ctx, 'finalized_at', stamp(ctx, run.finalized_at)),
  ]
}

const decisionChainRows = (ctx, run) => {
  const chain = Array.isArray(run.decision_chain) ? run.decision_chain : []
  if (chain.length === 0) return []
  const text = chain.map((entry) => {
    const event = entry?.event || 'event'
    const extra = entry?.feature_type || entry?.phase_id || ''
    return extra ? `${event} · ${extra}` : event
  }).join(' → ')
  return recordRow(ctx, 'decision chain', text)
}

const identityRows = (ctx, run) => [
  ...recordRow(ctx, 'feature_type', run.feature_type),
  ...recordRow(ctx, 'routing source', run.routing_source),
  ...recordRow(ctx, 'legacy reference', run.legacy_reference),
  ...decisionChainRows(ctx, run),
  ...recordRow(ctx, 'evidence reused from', run.evidence_reused_from),
  el(ctx, 'dt', { text: 'VERSION' }),
  el(ctx, 'dd', {}, [
    el(ctx, 'span', { text: run.version || 'unstamped' }),
    run.version_drifted ? el(ctx, 'span', {}, [' ', tag(ctx, 'drifted → ' + (run.version_at_finalize || '?'), 'amber')]) : null,
  ]),
  ...recordRow(ctx, 'git sha', run.git_sha),
  el(ctx, 'dt', { text: 'fingerprint' }),
  el(ctx, 'dd', {}, [run.fingerprint && run.fingerprint !== 'unknown'
    ? tag(ctx, run.fingerprint, 'cyan')
    : el(ctx, 'span', { cls: 'null', text: 'unknown — this run is not comparable to any other' })]),
]

const diagnosticRows = (ctx, run) => {
  const flags = (run.flag_values || []).map((entry) => entry.flag + '=' + String(entry.value)).join(' ')
  const markers = ((run.provisional && run.provisional.markers) || []).map((marker) => marker.kind).join(', ')
  const diagnostic = run.priority_budget_diagnostic || null
  const advisories = (run.advisories || []).map((entry) => (
    (entry.phaseId ? entry.phaseId + ' · ' : '') + (entry.validator ? entry.validator + ': ' : '') + (entry.message || 'no message recorded')
  )).join(' | ')
  return [
    ...recordRow(ctx, 'flags', run.flags.join(' ')),
    ...recordRow(ctx, 'flag values', flags),
    ...recordRow(ctx, 'provisional decision', run.provisional?.fired ? 'fired — ' + (markers || 'marker kind not recorded') : 'not fired'),
    ...recordRow(ctx, 'priority budget diagnostic', diagnostic
      ? 'candidates ' + diagnostic.candidate_count + ', compressed ' + diagnostic.compressed_count
        + ', budget ' + diagnostic.budget + ', band ' + diagnostic.band + (diagnostic.formula ? ', formula ' + diagnostic.formula : '') : null),
    ...recordRow(ctx, 'advisories', advisories),
    ...recordRow(ctx, 'blocking issues', (run.blocking_issues || []).map((issue) => issue.message || issue.reason || JSON.stringify(issue)).join(' | ')),
  ]
}

const experimentRows = (ctx, run) => {
  const experiment = run.experiment || null
  if (!experiment) return []
  const budget = Number.isInteger(experiment.subagent_budget)
    ? `${Number.isInteger(experiment.subagent_calls_used) ? experiment.subagent_calls_used : '?'} / ${experiment.subagent_budget}`
    : null
  return [
    ...recordRow(ctx, 'experiment', experiment.experiment_id),
    ...recordRow(ctx, 'arm', experiment.arm_id),
    ...recordRow(ctx, 'trial', experiment.trial_id),
    ...recordRow(ctx, 'source snapshot sha256', experiment.source_snapshot_sha256),
    ...recordRow(ctx, 'template sha256', experiment.template_sha256),
    ...recordRow(ctx, 'workflow', experiment.workflow_id),
    ...recordRow(ctx, 'subagent calls', budget),
  ]
}

export function runRecordCard(ctx, run, source) {
  const rows = [
    ...unreadableRows(ctx, run),
    ...workflowRows(ctx, run),
    ...identityRows(ctx, run),
    ...experimentRows(ctx, run),
    ...diagnosticRows(ctx, run),
  ]
  return el(ctx, 'div', { cls: 'card' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      el(ctx, 'h3', { text: 'Run record' }), el(ctx, 'span', { cls: 'spacer' }),
      tag(ctx, source === 'on_disk' ? 'committed report' : source.replace(/_/g, ' '), source === 'on_disk' ? 'cyan' : 'amber'),
    ]),
    el(ctx, 'div', { cls: 'card-bd' }, [el(ctx, 'dl', { cls: 'kv' }, rows)]),
  ])
}

import { historySection } from './historyPresentation.mjs'
import { CATEGORY_DIRS } from './model.mjs'

const list = (rows) => rows.length ? rows.map((row) => `- ${row}`).join('\n') : 'Unavailable — not observed yet.'
const steps = (rows) => rows.length ? rows.map((row, index) => `${index + 1}. ${row}`).join('\n') : 'Unavailable — not attempted yet.'
const section = (title, body) => `## ${title}\n\n${body}`
const categoryName = (category) => ({ issue: 'Issue', blocker: 'Case blocker', excluded_case: 'Excluded case' })[category]

function applicationSection(context) {
  return section('Application and account', `URL: ${context.url}\nUsername: ${context.username}\nRole: ${context.role}
Environment: ${context.environment}\nProject: ${context.project}\nBuild: ${context.build}${context.object_state ? `\nObserved object state: ${context.object_state}` : ''}`)
}
function outcomeSections(record) {
  return [section('Expected result', record.expected), section('Actual result', record.actual),
    section('Current state and next action', `Current state: ${record.current_state}\nNext action: ${record.next_action}`),
    section('Reset or cleanup', record.reset),
    section('Disposition and reproduction outcome', `${record.disposition}\nTrials: ${record.trials}\nControls: ${record.controls}\nLimitations: ${record.limitations}`)]
}
function metadataSection(record) {
  const context = record.context
  return section('Capture metadata', `Run: ${context.run_id}\nUnit: ${context.unit_id}\nCheck: ${context.check_id}\nMode: ${context.mode}\nAttempt: ${context.attempt}\nSource revision: ${context.source_revision}${context.source_shard ? `\nSource shard: ${context.source_shard}` : ''}\nRecord: ${record.record_id}
${record.readiness.reasons.length ? `\nMissing details: ${record.readiness.reasons.join('; ')}\n` : ''}`)
}
export function renderFinding(record) {
  return [`# ${record.title}\n\nState: ${record.state}\nReadiness: ${record.readiness.state}`,
    applicationSection(record.context), section('Exact objects', list(record.object_names)),
    section('Prerequisites', list(record.prerequisites)), section(record.category === 'issue' ? 'Reproduction steps' : 'Actual attempted steps', steps(record.steps)),
    ...(record.intended_steps?.length ? [section('Intended steps — not attempted', steps(record.intended_steps))] : []),
    ...(record.original_disposition ? [section('Original decision', `${record.original_disposition}\nReason: ${record.original_decision_reason}`)] : []),
    ...(record.related_records?.length ? [section('Related findings — supporting context', list(record.related_records.map((row) =>
      `[${row.title}](../${CATEGORY_DIRS[row.category]}/${row.record_id}.md)`)))] : []),
    ...outcomeSections(record), section('Affected cases', list(record.affected_cases.map((row) => row.name))),
    historySection(record.history), metadataSection(record)].join('\n\n') + '\n'
}
export function buildFindingIndex(records) {
  return { schema_version: 'qbt-execution-findings-index/v1', index_path: 'execution-findings/index.md',
    records, unresolved: records.filter((record) => !['resolved', 'recovered', 'closed'].includes(record.state)).length }
}
export function renderFindingIndex(index) {
  return `# Execution findings\n\n${index.unresolved} unresolved finding(s).\n\n${index.records.map((record) =>
    `## ${record.title}\n\nCategory: ${categoryName(record.category)}\nState: ${record.state}; readiness: ${record.readiness.state}\nAffected cases: ${record.affected_cases.map((row) => row.name).join(', ') || 'Unavailable'}\nExact objects: ${record.object_names.join('; ') || 'Unavailable — not observed yet.'}\nLatest attempt: ${record.context.attempt}\nNext action: ${record.next_action}\nRecord: [${record.title}](${record.record_path.replace('execution-findings/', '')})`).join('\n\n')}\n`
}

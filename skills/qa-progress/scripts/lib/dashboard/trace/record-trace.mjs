import { outcomeOfLabels, parseVerifyComment } from '../../rtt/ai-verify.mjs'
import { commentView, fixLine, labelChanges, verifyLine } from './comment-trace.mjs'

// M3: why one RTT event is timed and valued the way it is, read back from the sealed Jira observation (pure).
// The event ID names the chosen fact: `rtt:<site>:<issueId>:comment:<id>` or `rtt:<site>:<issueId>:label-history:<id>`.
const SCHEMA = 'qa-progress-record-trace/v1'
const EVENT_ID = /^rtt:([^:]+):([^:]+):(comment|label-history):([^:]+)$/

const readOf = part => ({ status: part?.status ?? null, terminalReached: part?.terminalReached ?? null, count: part?.entries?.length ?? 0 })
const labelsOf = issue => Array.isArray(issue.fields?.labels) ? [...issue.fields.labels] : []

function outcomeOf(labels, chosen) {
  const line = chosen ? verifyLine(chosen) : null
  if (line) {
    const parsed = parseVerifyComment(line)
    return { value: parsed.outcome, from: 'comment', line, code: parsed.code }
  }
  const label = labels.find(name => name.startsWith('ai-verify-')) ?? labels.find(name => name === 'ai-fix-confirmation') ?? null
  return { value: outcomeOfLabels(labels), from: 'label', label }
}

function ruleOf(kind, chosen) {
  if (kind === 'label-history') return 'label-history'
  if (chosen && verifyLine(chosen)) return 'ai-verify'
  return chosen && fixLine(chosen) ? 'fix-comment' : 'comment'
}

const queryOf = (evidence, sourceId) => ({ sourceId, jql: evidence?.sources?.find(entry => entry.sourceId === sourceId)?.query ?? null })

function found(observation, [, site, , kind, factId], eventId, evidenceRef, evidence) {
  const entries = observation.comments?.entries ?? []
  const chosen = kind === 'comment' ? entries.find(entry => String(entry.id) === factId) ?? null : null
  const history = (observation.history?.entries ?? []).find(entry => String(entry.id) === factId)
  const labels = labelsOf(observation.issue)
  return { schema: SCHEMA, found: true, eventId, evidence: evidenceRef,
    issue: { id: String(observation.issue.id), key: observation.issue.key, url: `https://${site}/browse/${observation.issue.key}`,
      status: observation.issue.fields?.status?.name ?? null, labels },
    clock: kind === 'comment' ? { kind: 'comment', id: factId, created: chosen?.created ?? null }
      : { kind: 'changelog', id: factId, created: history?.created ?? null },
    comment: chosen ? commentView(chosen) : null,
    outcome: outcomeOf(labels, chosen),
    decision: { rule: ruleOf(kind, chosen), fixComments: entries.filter(fixLine).length, verifyComments: entries.filter(verifyLine).length },
    labelChanges: labelChanges(observation.history, kind === 'label-history' ? factId : null),
    query: queryOf(evidence, observation.sourceId),
    read: { comments: readOf(observation.comments), history: readOf(observation.history) } }
}

export function rttRecordTrace({ evidence, eventId, evidenceRef }) {
  const parts = EVENT_ID.exec(eventId ?? '')
  if (!parts) return { schema: SCHEMA, found: false, eventId, evidence: evidenceRef, reason: 'INVALID_EVENT_ID' }
  const observation = (evidence?.observations ?? []).find(entry => String(entry.issue?.id) === parts[2])
  if (!observation) return { schema: SCHEMA, found: false, eventId, evidence: evidenceRef, reason: 'ISSUE_NOT_IN_EVIDENCE' }
  return found(observation, parts, eventId, evidenceRef, evidence)
}

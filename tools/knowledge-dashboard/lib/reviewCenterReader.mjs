import { join } from 'node:path'
import { artifactFileName } from './artifactFileName.mjs'
import { visibleStatus } from './knowledgeInventory.mjs'
import { eventAppliesToDigest } from './reviewStateProjection.mjs'

const STATUS_ORDER = Object.freeze([
  'changes-requested', 'needs-review', 'needs-process', 'draft', 'published', 'processed', 'rejected',
])
const STATUS_LABELS = Object.freeze({
  draft: 'Draft', 'needs-review': 'Needs review', 'needs-process': 'Needs process',
  'changes-requested': 'Changes requested', published: 'Published', processed: 'Processed', rejected: 'Rejected',
})
const HUMAN_DECISIONS = new Set([
  'review.approved', 'review.rejected', 'review.change-requested', 'review.change-request.retracted', 'review.promoted',
])

const timestamp = value => value.created_at ?? value.updated_at ?? ''
const newestFirst = (left, right) => `${timestamp(right)}\u0000${right.event_id ?? ''}`.localeCompare(`${timestamp(left)}\u0000${left.event_id ?? ''}`)
const statusKey = value => STATUS_ORDER.includes(value) ? value
  : Object.entries(STATUS_LABELS).find(([, label]) => label === value)?.[0] ?? null
const publicStatus = value => STATUS_LABELS[value] ?? STATUS_LABELS.draft
const queueOrder = (left, right) => STATUS_ORDER.indexOf(statusKey(left.visible_status)) - STATUS_ORDER.indexOf(statusKey(right.visible_status))
  || newestFirst(left, right) || left.artifact_id.localeCompare(right.artifact_id)
const currentState = (artifact, event) => Boolean(artifact && eventAppliesToDigest(event, artifact.digest))
const evidencePaths = ({ artifact, roots }) => Object.freeze({
  artifact_path: artifact?.path ? join(roots.knowledgeRoot, artifact.path) : null,
  feedback_path: join(roots.stateRoot, 'feedback', 'feedback-events.jsonl'),
  journal_path: join(roots.stateRoot, 'journal', 'events.jsonl'),
  review_state_path: join(roots.reviewStateRoot ?? join(roots.stateRoot, 'review-state'), 'current.json'),
})
const matches = (row, filters = {}) => Object.entries(filters).every(([key, value]) => {
  if (value === undefined || value === null || value === '' || value === 'all') return true
  if (key === 'status') return statusKey(row.visible_status) === statusKey(value)
  if (key === 'current') return row.current === (value === true || value === 'true')
  if (key === 'author') return row.actor === value
  if (key === 'feedback_type') return row.feedback_type === value
  if (key === 'from') return timestamp(row) >= value
  if (key === 'to') return timestamp(row) <= value
  if (key === 'query' || key === 'text') {
    const corpus = [row.file_name, row.title, row.artifact_id, row.source, row.source_path, row.comment, row.reason, row.query].filter(Boolean).join(' ').toLocaleLowerCase()
    return String(value).toLocaleLowerCase().trim().split(/\s+/).every(token => corpus.includes(token))
  }
  return row[key] === value
})
const decisionStatus = type => ({
  'review.approved': 'needs-process', 'review.rejected': 'rejected',
  'review.change-requested': 'changes-requested', 'review.change-request.retracted': 'needs-review',
  'review.promoted': 'published',
})[type] ?? null

const createArtifactIndex = artifacts => new Map(artifacts.map(artifact => [artifact.artifact_id, artifact]))
const rowState = (artifact, event) => currentState(artifact, event) ? 'current' : 'stale'
const artifactStatus = artifact => visibleStatus(artifact)
const artifactName = artifact => artifact.file_name ?? artifactFileName(artifact)
const queueActions = artifact => Object.freeze([...(artifact.review?.available_actions ?? [])])
const eventName = (artifact, event) => currentState(artifact, event)
  ? artifactName(artifact)
  : artifactFileName({
    source_path: event.source_path,
    path: event.source_path ?? artifact?.path,
    title: artifact?.title,
    artifact_id: event.artifact_id,
  })

const queueRow = ({ artifact, roots }) => {
  const status = artifactStatus(artifact)
  const review = artifact.review ?? {}
  return Object.freeze({
    artifact_id: artifact.artifact_id, artifact_digest: artifact.digest, title: artifact.title ?? artifact.artifact_id, file_name: artifactName(artifact),
    kind: artifact.kind ?? null, source: artifact.source ?? null, source_path: artifact.path ?? null,
    visible_status: publicStatus(status), status: publicStatus(status), latest_comment: artifact.latest_reason ?? null, comment: artifact.latest_reason ?? null,
    reason: artifact.latest_reason ?? null, actor: artifact.review_actor ?? null, updated_at: artifact.review_updated_at ?? artifact.updated_at ?? null,
    projected_status: review.projected_status, expected_version: review.expected_version,
    current: review.current === undefined ? true : review.current === true,
    promotion_eligibility: review.promotion_eligibility,
    state: review.current === false ? 'stale' : 'current', evidence_refs: Object.freeze([...(artifact.evidence_refs ?? [])]),
    available_actions: queueActions(artifact), feedback_allowed: artifact.feedback_allowed === true,
    evidence: evidencePaths({ artifact, roots }),
  })
}

const eventRow = ({ event, artifacts, roots, decision = false, feedback = false }) => {
  const artifact = artifacts.get(event.artifact_id)
  const status = decision ? decisionStatus(event.type)
    : feedback && event.submission_status != null ? event.submission_status
      : artifact ? artifactStatus(artifact) : null
  const current = currentState(artifact, event)
  const action = event.action ?? ({ 'review.promoted': 'promote', 'review.approved': 'approve', 'review.change-requested': 'request-changes', 'review.rejected': 'reject' })[event.type] ?? null
  return Object.freeze({
    event_id: event.event_id, type: event.type ?? null, action,
    artifact_id: event.artifact_id, artifact_digest: event.artifact_digest, title: artifact?.title ?? event.artifact_id, file_name: eventName(artifact, event),
    kind: artifact?.kind ?? null, source: artifact?.source ?? null, source_path: event.source_path ?? artifact?.path ?? null, visible_status: publicStatus(status), status: publicStatus(status),
    latest_comment: event.note ?? event.reason ?? event.comment ?? null, comment: event.note ?? event.reason ?? event.comment ?? null,
    reason: event.reason ?? event.comment ?? event.note ?? null, actor: event.reviewer ?? event.actor ?? null,
    created_at: timestamp(event) || null, updated_at: event.updated_at ?? null, current, state: rowState(artifact, event),
    submission_status: event.submission_status ? publicStatus(event.submission_status) : null,
    previous_status: event.previous_status ? publicStatus(event.previous_status) : null,
    resulting_status: event.resulting_status ? publicStatus(event.resulting_status) : null,
    reviewed_digest: event.reviewed_digest ?? null, resulting_digest: event.resulting_digest ?? null,
    feedback_type: event.feedback_type ?? (event.query ? 'retrieval' : 'artifact'), query: event.query ?? null,
    evidence_refs: Object.freeze([...(event.evidence_refs ?? [])]), evidence: evidencePaths({ artifact, roots }),
  })
}

export function createReviewCenterReader({ artifacts = [], feedback = [], journal = [], roots }) {
  const artifactRows = Object.freeze([...artifacts])
  const feedbackRows = Object.freeze([...feedback])
  const journalRows = Object.freeze([...journal])
  const artifactIndex = createArtifactIndex(artifactRows)
  const queue = Object.freeze(artifactRows.filter(artifact => artifact.category !== 'system')
    .map(artifact => queueRow({ artifact, roots })).toSorted(queueOrder))
  const feedbackProjection = Object.freeze(feedbackRows.map(event => eventRow({ event, artifacts: artifactIndex, roots, feedback: true })).toSorted(newestFirst))
  const decisions = Object.freeze(journalRows.filter(event => HUMAN_DECISIONS.has(event.type))
    .map(event => eventRow({ event, artifacts: artifactIndex, roots, decision: true })).toSorted(newestFirst))
  const readQueue = filters => Object.freeze(queue.filter(row => matches(row, filters)))
  const readFeedback = filters => Object.freeze(feedbackProjection.filter(row => matches(row, filters)))
  const readDecisions = filters => Object.freeze(decisions.filter(row => matches(row, filters)))
  const summary = () => {
    const counts = queue.reduce((result, row) => ({ ...result, [row.visible_status]: result[row.visible_status] + 1 }),
      Object.fromEntries(Object.values(STATUS_LABELS).map(label => [label, 0])))
    return Object.freeze({ counts: Object.freeze(counts), attention_count: counts['Needs review'] + counts['Needs process'] + counts['Changes requested'] })
  }
  return Object.freeze({ readQueue, readFeedback, readDecisions, summary })
}

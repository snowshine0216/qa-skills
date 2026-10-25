import { projectRead } from '../collection/project.mjs'
import { outcomeOfLabels, parseVerifyComment } from '../rtt/ai-verify.mjs'
import { instant, inWindow } from './window.mjs'
const textOf = body => typeof body === 'string' ? body : body?.text ?? (body?.type === 'hardBreak' ? '\n' :
  (body?.content ?? []).map(textOf).join(['paragraph', 'heading', 'codeBlock'].includes(body?.type) ? '' : '\n'))
const timeGap = (key, time) => ({ code: time ? 'invalid-event-time' : 'missing-event-time', key,
  message: 'Excluded observation: authoritative event timestamp is missing or invalid.' })
function verification(issue) {
  const labels = issue.fields?.labels ?? [], page = issue.fields?.comment
  const outcome = outcomeOfLabels(labels), comments = page?.comments ?? []
  if ((page?.total ?? comments.length) > comments.length || (page?.startAt ?? 0) > 0) {
    return { gap: { code: 'comments-truncated', key: issue.key, message: 'Cannot establish the latest outcome from truncated comments.' } }
  }
  const matching = comments.map(comment => ({ comment, parsed: parseVerifyComment(textOf(comment.body)) }))
    .filter(({ parsed }) => parsed.ok && parsed.outcome === outcome).at(-1)
  const time = matching?.comment.created
  if (!instant(time)) return { gap: timeGap(issue.key, time) }
  return { member: { issueId: String(issue.id), key: issue.key, outcome, code: matching.parsed.code,
    note: matching.parsed.note, time: new Date(time).toISOString() } }
}
const eventTime = (member, kind) => ({ 'ai-close': member.resolvedAt, 'ai-label': member.createdAt,
  'qa-plans': member.startedAt, 'ai-verify': member.time, 'pull-request': member.mergedAt }[kind])
export function normalizeRead({ definition, search, histories, window }) {
  const projected = projectRead({ definition, search, histories, conflicts: [], periodStart: window.start })
  const verified = definition.kind === 'ai-verify' ? search.issues.map(verification) : []
  const members = definition.kind === 'ai-verify' ? verified.flatMap(item => item.member ? [item.member] : []) : projected.observed
  const timed = members.map(member => ({ member, time: eventTime(member, definition.kind) }))
  const gaps = [...projected.gaps, ...verified.flatMap(item => item.gap ? [item.gap] : []),
    ...timed.filter(({ time }) => !instant(time)).map(({ member, time }) => timeGap(member.key, time))]
  const status = gaps.length && projected.status === 'complete' ? 'partial' : projected.status
  return { status, gaps, observed: timed.filter(({ time }) => inWindow(time, window))
    .map(({ member, time }) => ({ ...member, sourceId: definition.sourceId, kind: definition.kind, time: new Date(time).toISOString() })) }
}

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
  const time = providerTime(matching?.comment.created)
  if (!instant(time)) return { gap: timeGap(issue.key, time) }
  return { member: { issueId: String(issue.id), key: issue.key, outcome, code: matching.parsed.code,
    note: matching.parsed.note, time: new Date(time).toISOString() } }
}
// The general inventory intentionally stores coarse display times. Daily admission
// must retain provider precision and calendar validity from the authoritative fields.
const providerTime = value => typeof value === 'string' ? value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : null
function preciseCandidates(members, issues, kind) {
  const field = { 'ai-close': ['resolvedAt', 'resolutiondate'], 'ai-label': ['createdAt', 'created'] }[kind]
  if (!field) return members
  return members.map(member => {
    const raw = providerTime(issues.find(issue => issue.key === member.key)?.fields?.[field[1]])
    const time = instant(raw) ? `${new Date(Date.parse(raw) + 28800000).toISOString().slice(0, -1)}+08:00` : raw
    return { ...member, [field[0]]: time }
  })
}
const eventTime = (member, kind) => ({ 'ai-close': member.resolvedAt, 'ai-label': member.createdAt,
  'qa-plans': member.startedAt, 'ai-verify': member.time, 'pull-request': member.mergedAt }[kind])
export function normalizeRead({ definition, search, histories, window }) {
  const projected = projectRead({ definition, search, histories, conflicts: [], periodStart: window.start })
  const verified = definition.kind === 'ai-verify' ? search.issues.map(verification) : []
  const members = definition.kind === 'ai-verify' ? verified.flatMap(item => item.member ? [item.member] : []) : preciseCandidates(projected.observed, search.issues, definition.kind)
  const timed = members.map(member => ({ member, time: eventTime(member, definition.kind) }))
  const gaps = [...projected.gaps, ...verified.flatMap(item => item.gap ? [item.gap] : []),
    ...timed.filter(({ time }) => !instant(time)).map(({ member, time }) => timeGap(member.key, time))]
  const status = gaps.length && projected.status === 'complete' ? 'partial' : projected.status
  return { status, gaps, observed: timed.filter(({ time }) => inWindow(time, window))
    .map(({ member, time }) => ({ ...member, sourceId: definition.sourceId, kind: definition.kind, time: new Date(time).toISOString() })) }
}

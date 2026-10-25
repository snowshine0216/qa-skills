import { outcomeOfLabels, verifyItemOf } from '../rtt/ai-verify.mjs'
import { uniqueByKey } from './unique.mjs'

const INLINE_TEXT_BLOCKS = new Set(['paragraph', 'heading', 'codeBlock'])

const textOf = value => {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  if (typeof value.text === 'string') return value.text
  if (value.type === 'hardBreak') return '\n'
  if (!Array.isArray(value.content)) return ''
  const children = value.content.map(textOf).filter(Boolean)
  return children.join(INLINE_TEXT_BLOCKS.has(value.type) ? '' : '\n')
}

const commentPageOf = issue => {
  const page = issue.fields?.comment
  const comments = Array.isArray(page?.comments) ? page.comments : []
  const truncated = (Number.isInteger(page?.total) && page.total > comments.length) ||
    (Number.isInteger(page?.startAt) && page.startAt > 0)
  return { comments: comments.map(comment => textOf(comment?.body)), truncated }
}

const memberOf = (issue, sourceId) => {
  const labels = issue.fields?.labels ?? []
  const { comments, truncated } = commentPageOf(issue)
  const outcome = outcomeOfLabels(labels)
  const reason = truncated
    ? { issueKey: issue.key, outcome, code: 'unknown', note: '', reasonComment: 'truncated' }
    : verifyItemOf({ key: issue.key, labels }, comments)
  const { issueKey: _issueKey, ...verification } = reason
  return { issueId: String(issue.id), key: issue.key, membership: 'member',
    reason: `matches-${sourceId}-query`, ...verification }
}

export function projectAiVerify({ definition, search }) {
  const issues = uniqueByKey(search.issues).filter(issue => outcomeOfLabels(issue.fields?.labels ?? []))
  const observed = issues.map(issue => memberOf(issue, definition.sourceId))
  const gaps = issues.flatMap(issue => {
    const page = commentPageOf(issue)
    return page.truncated ? [{ code: 'comments-truncated', issueId: String(issue.id), key: issue.key,
      returned: page.comments.length, total: Number.isInteger(issue.fields?.comment?.total) ? issue.fields.comment.total : null }] : []
  })
  return { observed, memberUpdates: {}, gaps }
}

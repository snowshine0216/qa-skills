import defaultPolicy from '../../../config/comment-author-policy.json' with { type: 'json' }
import { classifyAuthor } from '../author-kind.mjs'
import { processorsOf } from './processed.mjs'

const authorOf = (item) => {
  if (item == null) return null
  if (typeof item === 'string') return { displayName: item, accountId: null }
  if (item.author && typeof item.author === 'object') return item.author
  if (typeof item.author === 'string') return { displayName: item.author, accountId: null }
  return item
}

const commentsOf = (row) => {
  if (Array.isArray(row?.comments) && row.comments.length) return row.comments
  if (Array.isArray(row?.commentAuthors) && row.commentAuthors.length) return row.commentAuthors
  return []
}

const latestDisplayName = (row) => {
  const name = row?.latestComment?.authorDisplayName ?? row?.latestComment?.author
  return typeof name === 'string' && name.trim() ? name.trim() : null
}

const displayNameIsHuman = (name, policy) => {
  const kind = classifyAuthor({ displayName: name, accountId: null }, policy)
  return kind === 'human' || kind === 'unknown'
}

export const humanLookedIn = (comments, policy = defaultPolicy) =>
  (comments ?? []).some((item) => classifyAuthor(authorOf(item), policy) === 'human')

export const rowHumanLookedIn = (row, policy = defaultPolicy) => {
  const comments = commentsOf(row)
  if (comments.length) return humanLookedIn(comments, policy)
  const name = latestDisplayName(row)
  return name ? displayNameIsHuman(name, policy) : false
}

export const needsAttention = (row, policy = defaultPolicy) => {
  if (typeof row?.needsAttention === 'boolean') return row.needsAttention
  if (row?.escalated === true || row?.movedOutOfScope === true) return false
  if (processorsOf(row).length > 0) return false
  const comments = commentsOf(row)
  if (comments.length) return !humanLookedIn(comments, policy)
  const name = latestDisplayName(row)
  if (name) return !displayNameIsHuman(name, policy)
  return true
}

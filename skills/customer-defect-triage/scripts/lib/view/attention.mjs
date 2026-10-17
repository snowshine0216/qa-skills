import defaultPolicy from '../../../config/comment-author-policy.json' with { type: 'json' }
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { classifyAuthor } from '../author-kind.mjs'
import { processorsOf } from './processed.mjs'

const LINK_NOTE = /^Linked to Strategy Service case\b/
const CLOSE_COMMENT_WINDOW_MS = 10 * 60 * 1000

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

const plainBody = (body) => {
  if (typeof body === 'string') return body
  if (body && typeof body === 'object') return adfToText(body).replace(/\s+/g, ' ').trim()
  return ''
}

const commentText = (item) => {
  if (typeof item?.excerpt === 'string') return item.excerpt
  if (typeof item?.text === 'string') return item.text
  return plainBody(item?.body)
}

const isSupportSnowLinkNote = (author, text) =>
  author?.displayName === 'supportsnow' && LINK_NOTE.test(text ?? '')

const carriesLinkNote = (item) => isSupportSnowLinkNote(authorOf(item), commentText(item))

const hourLinkNote = (row, comments) => {
  if (comments.length !== 1) return false
  const latest = row?.latestComment
  return latest?.authorDisplayName === 'supportsnow'
    && isSupportSnowLinkNote(authorOf(comments[0]), latest?.excerpt)
}

const singleSupportsnow = (comments) =>
  comments.length === 1 && authorOf(comments[0])?.displayName === 'supportsnow'

const commentInstant = (item) => {
  const raw = item?.created ?? item?.at ?? item?.createdAt ?? null
  const time = Date.parse(typeof raw === 'string' ? raw : '')
  return Number.isFinite(time) ? time : null
}

const commentsWithinWindow = (comments) => {
  if (comments.length !== 2) return false
  const times = comments.map(commentInstant)
  if (times.some((time) => time == null)) return false
  return Math.abs(times[0] - times[1]) <= CLOSE_COMMENT_WINDOW_MS
}

export const humanLookedIn = (comments, policy = defaultPolicy) =>
  (comments ?? []).some((item) => !carriesLinkNote(item)
    && classifyAuthor(authorOf(item), policy) === 'human')

export const rowHumanLookedIn = (row, policy = defaultPolicy) => {
  const comments = commentsOf(row)
  if (singleSupportsnow(comments) || commentsWithinWindow(comments)) return false
  if (hourLinkNote(row, comments)) return false
  if (comments.length) return humanLookedIn(comments, policy)
  const name = latestDisplayName(row)
  return name ? displayNameIsHuman(name, policy) : false
}

export const needsAttention = (row, policy = defaultPolicy) => {
  if (typeof row?.needsAttention === 'boolean') return row.needsAttention
  if (row?.escalated === true || row?.movedOutOfScope === true) return false
  if (processorsOf(row).length > 0) return false
  return !rowHumanLookedIn(row, policy)
}

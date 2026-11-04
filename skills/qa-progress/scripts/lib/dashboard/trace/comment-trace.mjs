import { commentText, FIX_LINE } from '../../rtt/verification/comment-facts.mjs'
import { parseVerifyComment } from '../../rtt/ai-verify.mjs'
import { verificationInstant } from '../../rtt/verification/instant.mjs'

// M3: one Jira comment or changelog entry as the record trace shows it (pure).
export const TEXT_LIMIT = 2000
const VERIFY_LINE = /^\s*ai-verify:/i

export const linesOf = comment => commentText(comment?.body).split('\n')
export const fixLine = comment => linesOf(comment).find(line => FIX_LINE.test(line))?.trim() ?? null
export const verifyLine = comment => linesOf(comment).find(line => VERIFY_LINE.test(line) && parseVerifyComment(line).ok)?.trim() ?? null

const edited = comment => comment.updated != null &&
  verificationInstant(comment.updated) !== verificationInstant(comment.created, comment.createdPrecision)

export function commentView(comment) {
  const text = commentText(comment.body).replace(/\n{3,}/g, '\n\n').trim()
  return { id: comment.id == null ? null : String(comment.id), created: comment.created ?? null, updated: comment.updated ?? null,
    edited: edited(comment), text: text.slice(0, TEXT_LIMIT), matchedLine: verifyLine(comment) ?? fixLine(comment),
    truncated: text.length > TEXT_LIMIT }
}

const labelList = value => typeof value === 'string' ? value.split(/[,\s]+/).filter(Boolean) : []

// Every changelog entry that changed labels, oldest first, with what it added and removed.
export function labelChanges(history, clockId) {
  return (history?.entries ?? []).flatMap(entry => (entry.items ?? [])
    .filter(item => typeof item?.field === 'string' && item.field.toLowerCase() === 'labels').map(item => {
      const from = labelList(item.fromString), to = labelList(item.toString)
      return { id: entry.id == null ? null : String(entry.id), created: entry.created ?? null,
        added: to.filter(label => !from.includes(label)), removed: from.filter(label => !to.includes(label)),
        clock: clockId != null && String(entry.id) === clockId }
    }))
}

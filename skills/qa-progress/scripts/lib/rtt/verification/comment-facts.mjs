import { parseVerifyComment } from '../ai-verify.mjs'

export const providerCommentId = value => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value) ? value :
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : null

export const commentText = body => typeof body === 'string' ? body : body?.text ?? (body?.type === 'hardBreak' ? '\n' :
  (Array.isArray(body?.content) ? body.content : []).map(commentText).join(body?.type === 'paragraph' ? '' : '\n'))

export const parsedComment = comment => parseVerifyComment(commentText(comment.body))

// D5: a "Verified fixed…" comment has a text line that starts with it, optionally after a "Result:" label.
export const FIX_LINE = /^\s*(?:result:\s*)?verified\s+fixed\b/i
export const isFixComment = comment => commentText(comment.body).split('\n').some(line => FIX_LINE.test(line))

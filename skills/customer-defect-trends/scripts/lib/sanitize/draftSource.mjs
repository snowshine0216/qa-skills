import { redactCredentials } from './credentials.mjs'
import { parseAffectedCustomerNames, stripPii } from './pii.mjs'

const collapseSpace = (text) => text.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim()

const sanitizeText = (value, names) => {
  if (typeof value !== 'string') return ''
  const withoutPii = stripPii(value, names)
  return collapseSpace(redactCredentials(withoutPii).text)
}

const sanitizeComments = (comments, names) => {
  if (Array.isArray(comments)) return comments.map((item) => sanitizeText(item, names))
  if (typeof comments === 'string') return sanitizeText(comments, names)
  return []
}

export function sanitizeDraftSource({
  summary,
  description,
  comments,
  affectedCustomersPlaintext,
} = {}) {
  const names = parseAffectedCustomerNames(affectedCustomersPlaintext ?? '')
  return {
    summary: sanitizeText(summary, names),
    description: sanitizeText(description, names),
    comments: sanitizeComments(comments, names),
  }
}

// The close comment of a closed MOSS PR (SPEC-feature-delivery §4 delivery-pr closeComment, T5). Pure.
// It is the last comment whose author is not a deploy, CI or scan bot (BOT_LOGINS, or any login ending
// in "[bot]"), trimmed and whitespace-collapsed, at most 300 characters, with its author and createdAt.
// A record carries `closeComment` once its comments were read (null when none qualifies); a record
// without the property was never read (or the read failed), so it is read again next time.
export const CLOSE_COMMENT_MAX = 300
// aws-security-agent posts scan results ("No issues identified."), not a review (2026-11-24 real check).
const BOT_LOGINS = Object.freeze(['webbuilder_mstr', 'aws-security-agent'])

export const isBotLogin = (login) => BOT_LOGINS.includes(login) || String(login).endsWith('[bot]')
export const prRef = (record) => `${record.repo}#${record.number}`

const collapse = (body) => String(body).trim().replace(/\s+/g, ' ')
const loginOf = (comment) => (typeof comment?.author?.login === 'string' ? comment.author.login : 'ghost')
const usable = (comment) => typeof comment?.body === 'string' && collapse(comment.body) !== '' && !isBotLogin(loginOf(comment))

// gh `pr view --json comments` value → { author, createdAt, body } | null.
export const closeCommentOf = (value) => {
  const comments = Array.isArray(value?.comments) ? value.comments : []
  const last = comments.filter(usable).at(-1)
  if (!last) return null
  return { author: loginOf(last), createdAt: typeof last.createdAt === 'string' ? last.createdAt : null, body: collapse(last.body).slice(0, CLOSE_COMMENT_MAX) }
}

// A comment cached before its author joined BOT_LOGINS is read again.
const cachedFromBot = (record) => Boolean(record.closeComment) && isBotLogin(record.closeComment.author)

export const needsComment = (record, mossLogin) =>
  record.author === mossLogin && record.state === 'closed' && (!Object.hasOwn(record, 'closeComment') || cachedFromBot(record))

const withComment = (record, comment) => ({ ...record, closeComment: comment })
const isRead = (p) => p.state === 'closed' && Object.hasOwn(p, 'closeComment')

// found: Map key → fresh records; a closed record the cache already read keeps that comment.
export const withKnownComments = (found, cache) => new Map([...found].map(([key, prs]) => {
  const cached = Object.hasOwn(cache?.keys ?? {}, key) ? cache.keys[key].prs : []
  const known = new Map(cached.filter(isRead).map((p) => [prRef(p), p.closeComment]))
  return [key, prs.map((p) => (p.state === 'closed' && known.has(prRef(p)) ? withComment(p, known.get(prRef(p))) : p))]
}))

// read: Map repo#number → closeComment (null included) → entries with those comments set.
export const withComments = (entries, read) => entries.map((entry) => ({
  ...entry, prs: entry.prs.map((p) => (read.has(prRef(p)) ? withComment(p, read.get(prRef(p))) : p)),
}))

// I/O: the comments of the closed MOSS PRs not read yet (SPEC-feature-delivery §4, T5). One read-only
// `gh pr view <n> -R <repo> --json comments` per PR: it uses the core API, not search, so the search pacer
// does not pace it; at most 4 run at once. Never throws: a failed or malformed read leaves the PR unread
// (closeComment unset, so the next read tries again) and adds one warning with the count.
import { callJson, mapLimit } from '../github/fetch.mjs'
import { commentsArgs } from '../github/queries.mjs'
import { closeCommentOf, needsComment, prRef, withComments } from './closeComments.mjs'

export const COMMENT_CONCURRENCY = 4

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const unique = (records) => [...new Map(records.map((p) => [prRef(p), p])).values()]

const readOne = (run) => async (record) => {
  const ref = prRef(record)
  const result = await callJson(run, commentsArgs(record), `pr-comments:${ref}`)
  if (!result.ok) return { ref, error: result.issue.detail ?? result.issue.reason }
  if (!isObject(result.value) || !Array.isArray(result.value.comments)) return { ref, error: 'MALFORMED_COMMENTS' }
  return { ref, comment: closeCommentOf(result.value) }
}

const failureWarnings = (failed) => (failed.length ? [{ code: 'GITHUB_COMMENTS_FAILED', prs: failed.length, error: failed[0].error }] : [])

// entries: [{ key, prs: [record] }] → { entries (closeComment set where read), warnings, read, failed }.
export const readCloseComments = async ({ run, entries, mossLogin }) => {
  const targets = unique(entries.flatMap((e) => e.prs).filter((p) => needsComment(p, mossLogin)))
  const results = await mapLimit(targets, COMMENT_CONCURRENCY, readOne(run))
  const read = results.filter((r) => !Object.hasOwn(r, 'error'))
  const failed = results.filter((r) => Object.hasOwn(r, 'error'))
  return {
    entries: withComments(entries, new Map(read.map((r) => [r.ref, r.comment]))),
    warnings: failureWarnings(failed), read: read.length, failed: failed.length,
  }
}

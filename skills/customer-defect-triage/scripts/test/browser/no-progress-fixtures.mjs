import { eligibleNoProgressComment, sourceRow } from '../view/fixtures.mjs'
import { liveSnapshot } from './fixtures.mjs'

export const NO_PROGRESS_AS_OF = '2026-09-15T01:00:06.602Z'
export const NO_PROGRESS_EXACT_14 = '2026-09-01T01:00:06.602Z'
export const NO_PROGRESS_EXACT_14_PLUS_MS = '2026-09-01T01:00:06.603Z'
export const NO_PROGRESS_RECENT_UPDATE = '2026-09-14T18:22:00.000Z'
export const NO_PROGRESS_TODAY = '2026-09-15T00:10:00.000Z'
export const NO_PROGRESS_RECENT_COMMENT = '2026-09-14T20:00:00.000Z'
export const OLD_COMMENT_KEY = 'BCIN-9373'
export const EMPTY_OLD_KEY = 'BCDA-EMPTY14'
export const NO_PROGRESS_EXPLANATION = 'Customer issues not Done whose latest comment is at least 14 days old, or with no comments and created at least 14 days ago.'
export const EXCLUDED_NO_PROGRESS_KEYS = Object.freeze([
  'BCDA-EMPTYMS', 'BCDA-TODAY1', 'BCDA-DONE14', 'BCDA-NONCUS', 'BCDA-UNKNWN', 'BCIN-RECENT',
])

const inProgress = Object.freeze({
  name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' },
})
const dto = (overrides) => eligibleNoProgressComment({ asOf: NO_PROGRESS_AS_OF, ...overrides })
const commentRow = (issueKey, overrides = {}) => sourceRow({
  issueKey, project: { key: issueKey.slice(0, 4) }, status: inProgress,
  updatedAt: NO_PROGRESS_RECENT_UPDATE, ...overrides,
})
const emptyClock = (basisAt, extras = {}) => dto({
  lastCommentAt: null, basis: 'issue-created', basisAt, ...extras,
})
const closedClock = (reason, extras = {}) => dto({
  state: extras.state ?? 'ineligible', reason, lastCommentAt: null,
  basis: null, basisAt: null, ageDays: null, ...extras,
})

const eligibleExtras = () => [
  commentRow(OLD_COMMENT_KEY, {
    company: 'Northwind', createdAt: '2026-06-01T08:00:00.000Z',
    latestComment: {
      excerpt: 'Waiting on a customer log', authorDisplayName: 'old-commenter',
      at: NO_PROGRESS_EXACT_14,
    },
    noProgressComment: dto({
      ageDays: 14, lastCommentAt: NO_PROGRESS_EXACT_14, basisAt: NO_PROGRESS_EXACT_14,
    }),
  }),
  commentRow(EMPTY_OLD_KEY, {
    company: 'EmptyCo', createdAt: NO_PROGRESS_EXACT_14, latestComment: null,
    liveViewMember: false,
    noProgressComment: emptyClock(NO_PROGRESS_EXACT_14, { reason: 'no-comments', ageDays: 14 }),
  }),
]

const excludedExtras = () => [
  commentRow('BCDA-EMPTYMS', {
    createdAt: NO_PROGRESS_EXACT_14_PLUS_MS, latestComment: null,
    noProgressComment: emptyClock(NO_PROGRESS_EXACT_14_PLUS_MS, {
      state: 'ineligible', reason: 'recent-creation', ageDays: 13,
    }),
  }),
  commentRow('BCDA-TODAY1', {
    createdAt: NO_PROGRESS_TODAY, latestComment: null,
    noProgressComment: emptyClock(NO_PROGRESS_TODAY, {
      state: 'ineligible', reason: 'recent-creation', ageDays: 0,
    }),
  }),
  commentRow('BCDA-DONE14', {
    status: { name: 'Done', statusCategory: { key: 'done', name: 'Done' } },
    noProgressComment: closedClock('not-open'),
  }),
  commentRow('BCDA-NONCUS', { noProgressComment: closedClock('not-customer') }),
  commentRow('BCDA-UNKNWN', {
    noProgressComment: closedClock('incomplete-evidence', { state: 'unknown' }),
  }),
  commentRow('BCIN-RECENT', {
    createdAt: '2026-06-01T08:00:00.000Z',
    latestComment: {
      excerpt: 'Fresh note', authorDisplayName: 'recent-commenter', at: NO_PROGRESS_RECENT_COMMENT,
    },
    noProgressComment: dto({
      state: 'ineligible', reason: 'recent-comment',
      lastCommentAt: NO_PROGRESS_RECENT_COMMENT, basisAt: NO_PROGRESS_RECENT_COMMENT, ageDays: 0,
    }),
  }),
]

const completeEvidence = (overrides = {}) => Object.freeze({
  schemaVersion: 'no-progress-evidence/v1', status: 'complete', incompleteCount: 0,
  asOf: NO_PROGRESS_AS_OF, ...overrides,
})

const withExtras = (rows, extras = {}) => {
  const base = liveSnapshot()
  return {
    ...base, rows, health: { ...base.health, freshness: NO_PROGRESS_AS_OF },
    noProgressEvidence: completeEvidence(), ...extras,
  }
}

export const noProgressCommentsSnapshot = () => withExtras([
  ...liveSnapshot().rows, ...eligibleExtras(), ...excludedExtras(),
])

export const noProgressIncompleteSnapshot = () => withExtras(
  noProgressCommentsSnapshot().rows,
  { noProgressEvidence: completeEvidence({ status: 'incomplete', incompleteCount: 4 }) },
)

export const noProgressCommentedSnapshot = () => {
  const snapshot = noProgressCommentsSnapshot()
  return {
    ...snapshot,
    rows: snapshot.rows.map((row) => row.issueKey !== EMPTY_OLD_KEY ? row : {
      ...row,
      latestComment: {
        excerpt: 'First customer reply', authorDisplayName: 'new-commenter',
        at: NO_PROGRESS_RECENT_COMMENT,
      },
      noProgressComment: dto({
        state: 'ineligible', reason: 'recent-comment',
        lastCommentAt: NO_PROGRESS_RECENT_COMMENT, basisAt: NO_PROGRESS_RECENT_COMMENT, ageDays: 0,
      }),
    }),
  }
}

export const noProgressRefreshNeededSnapshot = () => {
  const snapshot = noProgressCommentsSnapshot()
  return Object.fromEntries(Object.entries(snapshot).filter(([key]) => key !== 'noProgressEvidence'))
}

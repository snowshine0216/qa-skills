import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { aiCloseConfirmationRecordId, candidateRecordId } from '../../../lib/rtt/ai-closes.mjs'
import { collectRequest } from '../../collection/fixtures/workspace.mjs'
import { confirmSpace } from '../../confirm/fixtures/confirm-space.mjs'

// T13-03 (spec (d), amendment R10): retained Jira search pages for the two AI-close sources. Synthetic keys only.
export const AI_SOURCES = [{ sourceId: 'ai-closes' }, { sourceId: 'ai-close-candidates' }]
const OWNER_ACCOUNT = '5c6689ca27daf22edc5dc5be'

export const aiClosesJql = resolvedFrom =>
  `labels = ai-fix-confirmation AND issuetype = Defect AND statusCategory = Done AND resolved >= "${resolvedFrom}" ORDER BY resolved ASC`
export const candidatesJql = changedAfter => `issuetype = Defect AND statusCategory = Done AND status CHANGED BY ${OWNER_ACCOUNT} ` +
  `AFTER "${changedAfter}" AND (labels IS EMPTY OR labels != ai-fix-confirmation) ORDER BY resolved DESC`
// periodStart 2026-10-01T00:00+08:00 as New York wall time.
export const FIRST_RUN_BOUND = '2026-09-30 12:00'

export function closedDefect(id, key, { resolved, resolution = 'Fixed', status = 'Done', labels = [] }) {
  return { id: String(id), key, fields: { labels, resolution: resolution === null ? null : { name: resolution },
    resolutiondate: resolved, status: { name: status, statusCategory: { key: 'done', name: 'Done' } } } }
}
export const labelled = (id, key, fields) => closedDefect(id, key, { ...fields, labels: ['ai-fix-confirmation'] })

// The 10-20 shape: four Done defects the owner's account closed that morning, none labelled, one Not Reproducible.
export const OCT20_CLOSES = [
  closedDefect(91001, 'SYN-101', { resolved: '2026-10-20T08:32:00.000+0800', resolution: 'Not Reproducible' }),
  closedDefect(91002, 'SYN-102', { resolved: '2026-10-20T08:40:00.000+0800' }),
  closedDefect(91003, 'SYN-103', { resolved: '2026-10-20T08:45:00.000+0800' }),
  closedDefect(91004, 'SYN-104', { resolved: '2026-10-20T08:50:00.000+0800' }),
]

const pagesOf = issuePages => issuePages.map((issues, index) => ({ token: index === 0 ? null : `page-${index + 1}`,
  response: { issues, ...(index < issuePages.length - 1 ? { nextPageToken: `page-${index + 2}` } : {}) } }))
const searchEntry = (jql, issuePages) => ({ jql, pages: pagesOf(issuePages) })

// One package answering both queries; `candidatesAfter` is the bound the run must ask for.
export function aiClosePackage({ labelledIssues = [], candidates = [], candidatesAfter = FIRST_RUN_BOUND,
  candidatePages = [candidates], candidateError = null } = {}) {
  const candidateEntry = candidateError
    ? { jql: candidatesJql(candidatesAfter), pages: [{ token: null, error: { status: candidateError } }] }
    : searchEntry(candidatesJql(candidatesAfter), candidatePages)
  return { schema: 'qa-progress-source-package/v1', changelog: {},
    search: [searchEntry(aiClosesJql(FIRST_RUN_BOUND), [labelledIssues]), candidateEntry] }
}

// A miss check whose last page fails after the pages given: the read is partial, not failed.
export function withFailingLastCandidatePage(sourcePackage) {
  const [labelEntry, candidateEntry] = sourcePackage.search
  const pages = candidateEntry.pages.map((page, index) => (index === candidateEntry.pages.length - 1
    ? { ...page, response: { ...page.response, nextPageToken: 'page-failing' } } : page))
  return { ...sourcePackage, search: [labelEntry, { ...candidateEntry, pages: [...pages, { token: 'page-failing', error: { status: 503 } }] }] }
}

// The stored candidate record (latest snapshot and every revision), read from the fixture store only.
export const storedCandidate = (space, issueKey) =>
  createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' }).read(candidateRecordId(issueKey))

// The stored AI-close confirmation of an issue key (latest snapshot and every revision), from the fixture store only.
export const storedConfirmation = (space, issueKey) =>
  createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' }).read(aiCloseConfirmationRecordId(issueKey))

// The T13-02 confirm space plus AI-close collection and the ai-closes view.
export function aiCloseSpace(options) {
  const space = confirmSpace(options)
  return { ...space,
    collectAiCloses: (now, sourcePackage) => space.collect(collectRequest(now, { sources: AI_SOURCES }), sourcePackage),
    aiStatus: async (asOf, views = ['ai-closes']) => space.status({ sources: AI_SOURCES, asOf, views }) }
}

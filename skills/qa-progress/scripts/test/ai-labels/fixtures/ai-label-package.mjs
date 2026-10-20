import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { aiLabelIssueRecordId } from '../../../lib/ai-labels/sources.mjs'
import { collectRequest } from '../../collection/fixtures/workspace.mjs'
import { confirmSpace } from '../../confirm/fixtures/confirm-space.mjs'

// T13-10 (addendum A1 §3): retained Jira search pages for the two AI-label sources. Synthetic keys and accounts only.
export const AI_LABEL_SOURCES = [{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }]
const OWNER_ACCOUNT = '5c6689ca27daf22edc5dc5be'
const OTHER_ACCOUNT = 'synthetic-reporter-account'
// periodStart 2026-10-01T00:00+08:00 as New York wall time (D21).
export const WINDOW_BOUND = '2026-09-30 12:00'

const AI_LABEL_LIST = 'ai-discovered, ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped'
export const aiLabelsJql = createdFrom => `labels in (${AI_LABEL_LIST}) AND created >= "${createdFrom}" ORDER BY created ASC`
export const aiLabelCandidatesJql = createdFrom =>
  `((reporter = ${OWNER_ACCOUNT} AND issuetype = Defect) OR labels = xuyin_q4_2026) AND created >= "${createdFrom}" ` +
  `AND (labels IS EMPTY OR labels not in (${AI_LABEL_LIST})) ORDER BY created ASC`

export function jiraIssue(id, key, { created, labels = [], issuetype = 'Defect', ownerReported = true }) {
  return { id: String(id), key, fields: { labels, created, issuetype: { name: issuetype }, project: { key: key.split('-')[0] },
    reporter: { accountId: ownerReported ? OWNER_ACCOUNT : OTHER_ACCOUNT } } }
}

// The 10-20 shape: nine labelled issues (discovered 5, filed 3, assisted 4; one written `AI-Discovered`) ...
export const OCT20_LABELLED = [
  jiraIssue(95001, 'SYN-401', { created: '2026-10-05T10:00:00.000+0800', labels: ['ai-discovered', 'ai-filed'] }),
  jiraIssue(95002, 'SYN-402', { created: '2026-10-06T10:00:00.000+0800', labels: ['AI-Discovered'] }),
  jiraIssue(95003, 'SYN-403', { created: '2026-10-08T10:00:00.000+0800', labels: ['ai-assisted', 'ai-discovered', 'regression'] }),
  jiraIssue(95004, 'SYN-404', { created: '2026-10-09T10:00:00.000+0800', labels: ['ai-discovered'] }),
  jiraIssue(95005, 'SYN-405', { created: '2026-10-12T10:00:00.000+0800', labels: ['ai-discovered', 'xuyin_q4_2026'] }),
  jiraIssue(95006, 'SYN-406', { created: '2026-10-14T10:00:00.000+0800', labels: ['ai-filed'] }),
  jiraIssue(95007, 'SYN-407', { created: '2026-10-15T10:00:00.000+0800', labels: ['ai-filed', 'ai-assisted'], ownerReported: false }),
  jiraIssue(95008, 'SYN-408', { created: '2026-10-16T10:00:00.000+0800', labels: ['ai-assisted'], ownerReported: false }),
  jiraIssue(95009, 'SYN-409', { created: '2026-10-19T22:30:00.000-0400', labels: ['ai-assisted'] }),
]

// ... and six unlabelled ones from the miss check: owner-reported Defects, and `xuyin_q4_2026` issues of any type,
// one of which carries only other labels.
export const OCT20_UNLABELLED = [
  jiraIssue(96001, 'SYN-501', { created: '2026-10-07T09:00:00.000+0800' }),
  jiraIssue(96002, 'SYN-502', { created: '2026-10-10T09:00:00.000+0800', labels: ['xuyin_q4_2026', 'supportsnow'], ownerReported: false }),
  jiraIssue(96003, 'SYN-503', { created: '2026-10-13T09:00:00.000+0800', labels: ['Xuyin_Q4_2026'], issuetype: 'Story', ownerReported: false }),
  jiraIssue(96004, 'SYN-504', { created: '2026-10-16T09:00:00.000+0800' }),
  jiraIssue(96005, 'SYN-505', { created: '2026-10-17T09:00:00.000+0800', labels: ['xuyin_q4_2026'] }),
  jiraIssue(96006, 'SYN-506', { created: '2026-10-17T11:00:00.000+0800' }),
]

const pagesOf = issuePages => issuePages.map((issues, index) => ({ token: index === 0 ? null : `page-${index + 1}`,
  response: { issues, ...(index < issuePages.length - 1 ? { nextPageToken: `page-${index + 2}` } : {}) } }))

// A read that fails on its first page (`failed`) or after the pages given (`partial`).
const FAILURES = {
  failed: () => [{ token: null, error: { status: 503 } }],
  partial: pages => [...pages.map((page, index) => (index === pages.length - 1
    ? { ...page, response: { ...page.response, nextPageToken: 'page-failing' } } : page)),
  { token: 'page-failing', error: { status: 503 } }],
}
const searchEntry = (jql, issuePages, failure = null) =>
  ({ jql, pages: failure ? FAILURES[failure](pagesOf(issuePages)) : pagesOf(issuePages) })

// One package answering both queries over the full window.
export function aiLabelPackage({ labelled = OCT20_LABELLED, candidates = OCT20_UNLABELLED,
  labelledPages = [labelled], candidatePages = [candidates], labelledFailure = null, candidateFailure = null } = {}) {
  return { schema: 'qa-progress-source-package/v1', changelog: {},
    search: [searchEntry(aiLabelsJql(WINDOW_BOUND), labelledPages, labelledFailure),
      searchEntry(aiLabelCandidatesJql(WINDOW_BOUND), candidatePages, candidateFailure)] }
}

// The stored ai-label-issue record of an issue key (latest snapshot and every revision), from the fixture store only.
export const storedAiLabelIssue = (space, issueKey) =>
  createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' }).read(aiLabelIssueRecordId(issueKey))

// The T13-02 confirm space plus AI-label collection, status and the ai-labels view.
export function aiLabelSpace(options) {
  const space = confirmSpace(options)
  const aiLabelStatus = async (asOf, views = []) => space.status({ sources: AI_LABEL_SOURCES, asOf, views })
  return { ...space, aiLabelStatus,
    collectAiLabels: (now, sourcePackage, sources = AI_LABEL_SOURCES) => space.collect(collectRequest(now, { sources }), sourcePackage),
    aiLabelsView: async asOf => (await aiLabelStatus(asOf, ['ai-labels']))['ai-labels'] }
}

import { describe, expect, it, vi } from 'vitest'
import liveRoster from '../../../config/live-eligible-roster.json' with { type: 'json' }
import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import { ingestJira } from '../../lib/operations/ingest.mjs'
import { loadLiveEligibleRoster } from '../../lib/owner/liveRoster.mjs'
import { applyOperationalOwnership } from '../../lib/source/operationalProjection.mjs'
import {
  buildNoProgressCandidateJql,
  fetchLiveCandidateUnion,
} from '../../lib/source/noProgressCandidates.mjs'
import { LIVE_SOURCE_PROJECTS } from '../../lib/source-scope.mjs'
import { buildSummaryViewModel } from '../../lib/view/summary.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { sourceRow } from '../view/fixtures.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { tempOutput } from '../operations/fixtures.mjs'

const AS_OF = '2026-09-15T01:00:06.602Z'
const OPEN_UPDATED = '2026-08-14T16:00:00.000Z'
const STALE_UPDATED = '2026-07-20T00:00:00.000Z'
const CANDIDATE_UPDATED = '2026-09-14T01:00:06.602Z'
const COMMENT_15D = '2026-08-31T01:00:06.602Z'
const RECENT_COMMENT = '2026-09-14T12:00:00.000Z'
const FIELDS = sourceDefaults.requiredFields
const PROJECTS = [...LIVE_SOURCE_PROJECTS]
const SOURCE_CONFIG = { ...sourceDefaults, projects: PROJECTS }

const catalog = () => [
  { id: FIELDS.affectedCustomers.fieldId, name: FIELDS.affectedCustomers.catalogName },
  { id: FIELDS.latestStatus.fieldId, name: FIELDS.latestStatus.catalogName },
  { id: FIELDS.release.fieldId, name: FIELDS.release.catalogName },
  { id: FIELDS.executiveEscalation.fieldId, name: FIELDS.executiveEscalation.catalogName },
  { id: FIELDS.caseStatusCandidate.fieldId, name: FIELDS.caseStatusCandidate.catalogName },
]

const issueFields = (overrides = {}) => ({
  summary: 'customer defect',
  description: null,
  created: '2026-07-01T00:00:00.000Z',
  updated: OPEN_UPDATED,
  resolutiondate: null,
  assignee: { accountId: 'acct-1', accountType: 'atlassian' },
  status: { id: '1', name: 'In Progress', statusCategory: { id: 4, key: 'indeterminate', name: 'In Progress' } },
  priority: { id: '2', name: 'High' },
  project: { id: '10', key: 'BCDA', name: 'BI-Dashboards CTC', projectTypeKey: 'software' },
  issuetype: { id: '20', name: 'Defect' },
  labels: [],
  [FIELDS.affectedCustomers.fieldId]: { type: 'doc', content: [] },
  [FIELDS.latestStatus.fieldId]: null,
  [FIELDS.release.fieldId]: { id: '30', name: 'Unscheduled', released: false, archived: false },
  [FIELDS.executiveEscalation.fieldId]: { value: 'No' },
  [FIELDS.caseStatusCandidate.fieldId]: null,
  ...overrides,
})

const comment = ({ id, created }) => ({
  id, created, updated: created,
  author: { accountId: 'acct-comment', accountType: 'atlassian' },
  body: { type: 'doc', content: [] },
})

const ISSUES = {
  'BCDA-1001': {
    fields: issueFields(),
    comments: [comment({ id: 'c-open', created: '2026-08-10T00:00:00.000Z' })],
  },
  'BCIN-9182': {
    fields: issueFields({
      updated: STALE_UPDATED,
      project: { id: '12', key: 'BCIN', name: 'BI-IN', projectTypeKey: 'software' },
      [FIELDS.release.fieldId]: { id: '40', name: '2026 Update 2', released: false, archived: false },
    }),
    comments: [comment({ id: 'c-stale', created: '2026-07-01T00:00:00.000Z' })],
  },
  'BCIN-9373': {
    fields: issueFields({
      updated: CANDIDATE_UPDATED,
      project: { id: '12', key: 'BCIN', name: 'BI-IN', projectTypeKey: 'software' },
      [FIELDS.release.fieldId]: { id: '41', name: '2026 Update 1', released: false, archived: false },
    }),
    comments: [comment({ id: 'c-9373', created: COMMENT_15D })],
  },
  'BCVE-9400': {
    fields: issueFields({
      updated: RECENT_COMMENT,
      project: { id: '13', key: 'BCVE', name: 'BI-VE', projectTypeKey: 'software' },
    }),
    comments: [comment({ id: 'c-9400', created: RECENT_COMMENT })],
  },
}

const PAGES = {
  open: { issues: [{ key: 'BCDA-1001' }], pageCount: 1 },
  changed: { issues: [{ key: 'BCDA-1001' }], pageCount: 1 },
  stale: { issues: [{ key: 'BCIN-9182' }], pageCount: 1 },
  candidate: {
    issues: [{ key: 'BCDA-1001' }, { key: 'BCIN-9373' }, { key: 'BCVE-9400' }],
    pageCount: 2,
  },
}

const UNIQUE_KEYS = ['BCDA-1001', 'BCIN-9182', 'BCIN-9373', 'BCVE-9400']

function scopeFromJql(jql) {
  if (/\bupdated\s*>=/.test(jql)) return 'changed'
  if (/\bupdated\s*<=/.test(jql)) return 'stale'
  if (jql.includes('= "Yes"')) return 'open'
  return 'candidate'
}

const searchByScope = () => vi.fn(async (_config, body) => PAGES[scopeFromJql(body.jql)])

const hydrateDeps = (search) => {
  const getIssue = vi.fn(async (_config, key) => ({ key, fields: ISSUES[key].fields }))
  const getAllIssueComments = vi.fn(async (_config, key) => ISSUES[key].comments)
  const getAllIssueChangelog = vi.fn(async () => [])
  return {
    getJiraFields: vi.fn(async () => catalog()),
    searchJqlPages: search,
    getIssue,
    getAllIssueComments,
    getAllIssueChangelog,
  }
}

const fetchUnion = (deps) => fetchLiveCandidateUnion({ timeZone: 'UTC' }, SOURCE_CONFIG, {
  since: OPEN_UPDATED, asOf: AS_OF,
}, deps)

const hourLike = (row) => ({
  issueKey: row.issueKey,
  summary: row.issueKey,
  eligible: row.eligible === true,
  needsAttention: row.eligible === true,
  assignmentCommand: { selectedAccountId: 'should-not-keep' },
  ranking: { status: 'seed' },
  disposition: row.decision?.disposition,
  proposedQePOC: row.decision?.proposedQePOC,
  proposalConfidence: row.decision?.proposalConfidence,
  abstentionReason: row.decision?.abstentionReason,
  escalated: row.membership?.escalated === true,
  unscheduled: row.membership?.unscheduled === true,
  processedBy: row.processedBy ?? [],
  sourceMembership: row.sourceMembership,
  operationalMember: row.operationalMember,
  liveViewMember: row.liveViewMember,
  currentAssignee: null,
  latestComment: null,
  latestStatus: null,
  noProgress14Days: row.noProgress14Days === true,
  stale14d: row.stale14d === true,
})

const operationalKeys = (rows) => rows.filter((row) => row.operationalMember === true)
  .map((row) => row.issueKey).toSorted()

const rankSpy = () => {
  const keys = []
  const rankOwnership = vi.fn((input) => {
    keys.push(input.issueKey)
    return {
      ranking: { status: 'valid', candidates: [] },
      proposedQePOC: { accountId: 'ranked', displayName: 'ranked' },
      proposalConfidence: 0.2,
      abstentionReason: 'below_threshold',
      fallbackReason: 'below_threshold',
      disposition: 'human_review_required',
      proposalWhy: null,
    }
  })
  return { keys, rankOwnership }
}

const own = (rows, rankOwnership) => applyOperationalOwnership({
  schemaVersion: 'customer-defect-triage/hour-projection/v1',
  rows: rows.map(hourLike),
}, { roster: loadLiveEligibleRoster(liveRoster), rankOwnership })

describe('no-progress candidate union', () => {
  it('includes a recently updated customer candidate outside live scope and hydrates each union key once', async () => {
    const search = searchByScope()
    const deps = hydrateDeps(search)
    const union = await fetchUnion(deps)
    const membership = union.sourceMembership['BCIN-9373']
    const candidate = union.issues.find((bundle) => bundle.issue.key === 'BCIN-9373')
    const candidateJql = buildNoProgressCandidateJql(SOURCE_CONFIG)
    const searchedJql = search.mock.calls.map((call) => call[1].jql)
    const candidateSearch = searchedJql.find((jql) => scopeFromJql(jql) === 'candidate')

    expect(candidate).toBeDefined()
    expect(candidate.issue.key).toBe('BCIN-9373')
    expect(membership).toEqual({
      legacyFetched: false, legacyStale: false, noProgressCandidate: true,
    })
    expect(union.issues.filter((bundle) => bundle.issue.key === 'BCIN-9373')).toHaveLength(1)
    expect(deps.getIssue.mock.calls.map((call) => call[1]).toSorted()).toEqual(UNIQUE_KEYS)
    expect(deps.getIssue).toHaveBeenCalledTimes(UNIQUE_KEYS.length)
    expect(deps.getAllIssueComments).toHaveBeenCalledTimes(UNIQUE_KEYS.length)
    expect(deps.getAllIssueChangelog).toHaveBeenCalledTimes(UNIQUE_KEYS.length)
    expect(union.queryEvidence).toMatchObject({
      distinctKeys: UNIQUE_KEYS.length,
      hydrateCount: UNIQUE_KEYS.length,
      hydrateCalls: UNIQUE_KEYS.length,
      asOf: AS_OF,
    })
    expect(candidateJql).toBe(candidateSearch)
    expect(candidateJql).not.toMatch(/\bupdated\s*[<>=]/)
    expect(candidateJql).not.toContain('Yes')
    expect(candidateJql).not.toContain('Unscheduled')
    expect(candidateJql).not.toContain('Urgent Research')
    expect(candidateJql).not.toContain(FIELDS.release.jqlName)
    expect(candidateJql).toContain('statusCategory != Done')
    expect(candidateJql).toContain('IS NOT EMPTY')

    const byKey = Object.fromEntries(union.issues.map((bundle) => [bundle.issue.key, bundle]))
    const outputDir = await tempOutput('candidate-union')
    const combined = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: AS_OF },
      fetchCompleteIssues: async () => union,
      sourceConfig: SOURCE_CONFIG,
      now: AS_OF,
    })
    const baselineDir = await tempOutput('candidate-baseline')
    const baseline = await ingestJira({
      state: { outputDir: baselineDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: AS_OF },
      fetchCompleteIssues: async () => ({ fieldIds: union.fieldIds, issues: [byKey['BCDA-1001']] }),
      fetchStaleIssues: async () => ({ fieldIds: union.fieldIds, issues: [byKey['BCIN-9182']] }),
      sourceConfig: SOURCE_CONFIG,
      now: AS_OF,
    })
    const candidateRow = combined.issues.find((row) => row.issueKey === 'BCIN-9373')
    const unscheduledOnly = combined.issues.find((row) => row.issueKey === 'BCVE-9400')
    const staleOnly = combined.issues.find((row) => row.issueKey === 'BCIN-9182')
    const unscheduledFingerprint = sha256(`BCVE-9400:${RECENT_COMMENT}`)

    expect(combined.issues.map((row) => row.issueKey).toSorted()).toEqual(UNIQUE_KEYS)
    expect(candidateRow).toMatchObject({
      sourceMembership: { legacyFetched: false, legacyStale: false, noProgressCandidate: true },
      operationalMember: false,
      liveViewMember: false,
    })
    expect(staleOnly).toMatchObject({
      operationalMember: true,
      stale14d: true,
      sourceMembership: { legacyFetched: false, legacyStale: true, noProgressCandidate: false },
    })
    expect(unscheduledOnly.eligible).toBe(true)
    expect(combined.sourceWrite).toEqual(baseline.sourceWrite)
    expect(combined.sourceWrite.cursor.watermark).toBe(OPEN_UPDATED)
    expect(combined.eligibleFingerprints.toSorted()).toEqual(baseline.eligibleFingerprints.toSorted())
    expect(combined.eligibleFingerprints).not.toContain(unscheduledFingerprint)
    expect(combined.decisions.map((row) => row.issueKey).toSorted())
      .toEqual(baseline.decisions.map((row) => row.issueKey).toSorted())
    expect(combined.decisions.map((row) => row.issueKey)).not.toContain('BCIN-9373')
    expect(combined.decisions.map((row) => row.issueKey)).not.toContain('BCVE-9400')
    expect(combined.summarySnapshot.cards.qeProcessing).toEqual(baseline.summarySnapshot.cards.qeProcessing)
    expect(combined.summarySnapshot.cards.humanProcessed.count)
      .toBe(baseline.summarySnapshot.cards.humanProcessed.count)
    expect(combined.summarySnapshot.cards.meaningfulProgress.count)
      .toBe(baseline.summarySnapshot.cards.meaningfulProgress.count)
    expect([...combined.summarySnapshot.cards.meaningfulProgress.issueKeys].toSorted())
      .toEqual([...baseline.summarySnapshot.cards.meaningfulProgress.issueKeys].toSorted())
    expect(combined.summarySnapshot.cards.membership).toEqual(baseline.summarySnapshot.cards.membership)
    expect(operationalKeys(combined.issues)).toEqual(operationalKeys(baseline.issues))
    expect(operationalKeys(combined.issues)).toEqual(['BCDA-1001', 'BCIN-9182'])

    const combinedRank = rankSpy()
    const baselineRank = rankSpy()
    const combinedOwned = own(combined.issues, combinedRank.rankOwnership)
    const baselineOwned = own(baseline.issues, baselineRank.rankOwnership)
    expect(combinedRank.keys.toSorted()).toEqual(baselineRank.keys.toSorted())
    expect(combinedRank.keys).not.toContain('BCIN-9373')
    expect(combinedRank.keys).not.toContain('BCVE-9400')
    const candidateOwned = combinedOwned.rows.find((row) => row.issueKey === 'BCVE-9400')
    expect(candidateOwned).toMatchObject({
      eligible: false, needsAttention: false, assignmentCommand: null,
    })
    expect(candidateOwned.ranking).toBeUndefined()
    expect(baselineOwned.rows.map((row) => row.issueKey).toSorted())
      .toEqual(operationalKeys(baseline.issues))

    const live = buildTriageViewModel({
      projection: { rows: combinedOwned.rows },
    })
    expect(live.rows.map((row) => row.issueKey)).not.toContain('BCIN-9373')
    expect(live.rows.map((row) => row.issueKey)).not.toContain('BCVE-9400')
  })

  it('builds candidate JQL without updated cutoff, release, or escalation', () => {
    const jql = buildNoProgressCandidateJql(SOURCE_CONFIG)
    expect(jql).toBe(
      'issuetype = "Defect" AND statusCategory != Done ' +
      'AND "cf[10355]" IS NOT EMPTY ' +
      'AND project IN (BCFR, BCED, BCDA, BCVE, BCIN, BCSA, QAC) ' +
      'ORDER BY updated ASC, key ASC',
    )
    expect(jql).not.toMatch(/\bupdated\s*[<>=]/)
    expect(jql).not.toContain('cf[10126]')
    expect(jql).not.toContain('cf[10422]')
    expect(jql).not.toContain('Unscheduled')
    expect(jql).not.toContain('Urgent Research')
  })

  it('fails closed when a candidate search page throws', async () => {
    const search = vi.fn(async (_config, body) => {
      if (scopeFromJql(body.jql) === 'candidate') throw new Error('candidate search failed')
      return PAGES[scopeFromJql(body.jql)]
    })
    const deps = hydrateDeps(search)
    await expect(fetchUnion(deps)).rejects.toThrow('candidate search failed')
    expect(deps.getIssue).not.toHaveBeenCalled()
  })

  it('fails closed when a comment page throws', async () => {
    const deps = hydrateDeps(searchByScope())
    deps.getAllIssueComments = vi.fn(async () => { throw new Error('comment page failed') })
    await expect(fetchUnion(deps)).rejects.toThrow('comment page failed')
  })

  it('createDefaultIngest does not call standalone stale hydration when combined fetch is used', async () => {
    const { createDefaultIngest } = await import('../../lib/operations/ingest.mjs')
    const deps = hydrateDeps(searchByScope())
    const staleFetch = vi.fn(async () => ({ issues: [] }))
    const ingest = createDefaultIngest({
      fetchCompleteIssues: (_jira, config, options) => fetchLiveCandidateUnion({ timeZone: 'UTC' }, config, options, deps),
      sourceConfig: SOURCE_CONFIG,
      jiraConfig: {},
    })
    const outputDir = await tempOutput('combined-no-stale')
    const ingested = await ingest({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: AS_OF },
    })
    expect(staleFetch).not.toHaveBeenCalled()
    expect(deps.getIssue).toHaveBeenCalledTimes(UNIQUE_KEYS.length)
    expect(ingested.issues.find((row) => row.issueKey === 'BCIN-9182').stale14d).toBe(true)
  })

  it('does not admit a broad-only row when liveViewMember is false', () => {
    const live = buildTriageViewModel({
      projection: {
        rows: [
          sourceRow({ liveViewMember: true }),
          sourceRow({
            issueKey: 'BCVE-9400',
            liveViewMember: false,
            operationalMember: false,
            unscheduled: true,
            noProgress14Days: false,
            stale14d: false,
          }),
        ],
      },
    })
    expect(live.rows.map((row) => row.issueKey)).toEqual(['BCDA-1'])
  })

  it('keeps old live-view projections that omit liveViewMember on the isStaleOnly fallback', () => {
    const scheduledStale = sourceRow({
      issueKey: 'BCIN-9182',
      unscheduled: false,
      escalated: false,
      noProgress14Days: true,
      stale14d: true,
    })
    const live = buildTriageViewModel({
      projection: { rows: [sourceRow(), scheduledStale] },
    })
    expect(live.rows.map((row) => row.issueKey)).toEqual(['BCDA-1'])
  })

  it('excludes candidate-only rows from summary and keeps legacy rows without membership', () => {
    const view = buildSummaryViewModel({
      projection: {
        rows: [
          sourceRow({ issueKey: 'BCDA-1', operationalMember: true, processedBy: [{ accountId: 'acct-1' }] }),
          sourceRow({
            issueKey: 'BCVE-9400',
            operationalMember: false,
            processedBy: [{ accountId: 'acct-2' }],
          }),
        ],
      },
      now: AS_OF,
    })
    expect(view.cards.humanProcessed.issueKeys).toEqual(['BCDA-1'])
    const legacy = buildSummaryViewModel({
      projection: { rows: [sourceRow({ issueKey: 'BCDA-1', processedBy: [{ accountId: 'acct-1' }] })] },
      now: AS_OF,
    })
    expect(legacy.cards.humanProcessed.issueKeys).toEqual(['BCDA-1'])
  })

  it('clears inTriage and assignment fields for candidate-only rows after ownership', () => {
    const { keys, rankOwnership } = rankSpy()
    const owned = applyOperationalOwnership({
      schemaVersion: 'customer-defect-triage/hour-projection/v1',
      rows: [{
        issueKey: 'BCIN-9373',
        operationalMember: false,
        inTriage: true,
        eligible: true,
        needsAttention: true,
        assignmentCommand: { selectedAccountId: 'should-not-keep' },
        ranking: { status: 'seed' },
      }],
    }, { roster: loadLiveEligibleRoster(liveRoster), rankOwnership })
    expect(keys).toEqual([])
    expect(owned.rows[0]).toMatchObject({
      issueKey: 'BCIN-9373',
      operationalMember: false,
      inTriage: false,
      eligible: false,
      needsAttention: false,
      assignmentCommand: null,
    })
    expect(owned.rows[0].ranking).toBeUndefined()
  })
})

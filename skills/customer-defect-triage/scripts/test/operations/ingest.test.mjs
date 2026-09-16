import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import liveRoster from '../../../config/live-eligible-roster.json' with { type: 'json' }
import { ingestJira } from '../../lib/operations/ingest.mjs'
import { phaseIngest } from '../../lib/operations/phases.mjs'
import { runOnce } from '../../lib/operations/run-once.mjs'
import { approveLiveEligibleRoster } from '../../lib/owner/liveRoster.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster } from '../../lib/owner/rosterPolicy.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { EXACT_SOURCE_PROJECTS, LIVE_SOURCE_PROJECTS } from '../../lib/source-scope.mjs'
import { CANDIDATE_ACCOUNT_IDS } from '../owner/fixtures.mjs'
import { validApproval } from '../owner/rosterFixtures.mjs'
import { baseInput, fakeRuntime, NOW, tempOutput } from './fixtures.mjs'

const PROJECTS = [...EXACT_SOURCE_PROJECTS]
const FIELDS = sourceDefaults.requiredFields
const SOURCE_CONFIG = { ...sourceDefaults, projects: PROJECTS }

const approvedRoster = () => approveEligibleRoster({
  policy: loadEligibleRoster(roster),
  approval: validApproval({ policy: loadEligibleRoster(roster), hashRosterPolicy }),
})

const issueFields = (overrides = {}) => ({
  summary: 'customer raw text must not persist',
  description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'bodyText leak' }] }] },
  created: '2026-08-01T00:00:00.000Z',
  updated: '2026-08-14T16:00:00.000Z',
  resolutiondate: null,
  assignee: { accountId: 'acct-1', accountType: 'atlassian', displayName: 'Must Not Persist' },
  status: { id: '1', name: 'Open', statusCategory: { id: 2, key: 'new', name: 'To Do' } },
  priority: { id: '2', name: 'High' },
  project: { id: '10', key: 'BCDA', name: 'BI-Dashboards CTC', projectTypeKey: 'software' },
  issuetype: { id: '20', name: 'Defect' },
  [FIELDS.affectedCustomers.fieldId]: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Acme' }] }] },
  [FIELDS.latestStatus.fieldId]: null,
  [FIELDS.release.fieldId]: { id: '30', name: 'Unscheduled', released: false, archived: false },
  [FIELDS.executiveEscalation.fieldId]: { value: 'No' },
  [FIELDS.caseStatusCandidate.fieldId]: null,
  ...overrides,
})

const hydrated = ({ key, fields, comments = [], changelog = [] }) => ({
  issue: { key, fields: issueFields(fields) },
  comments,
  changelog,
})

const eligibleIssue = hydrated({ key: 'BCDA-1001' })
const escalatedIssue = hydrated({
  key: 'BCFR-2002',
  fields: {
    updated: '2026-08-14T16:01:00.000Z',
    project: { id: '11', key: 'BCFR', name: 'BI-FR', projectTypeKey: 'software' },
    [FIELDS.release.fieldId]: { id: '31', name: '2026 Update 1', released: false, archived: false },
    [FIELDS.executiveEscalation.fieldId]: { value: 'Yes' },
  },
})
const processedIssue = hydrated({
  key: 'BCIN-3003',
  fields: {
    updated: '2026-08-14T16:02:00.000Z',
    project: { id: '12', key: 'BCIN', name: 'BI-IN', projectTypeKey: 'software' },
  },
  comments: [{
    id: 'c-xuyin',
    author: { accountId: CANDIDATE_ACCOUNT_IDS.xuyin, accountType: 'atlassian', displayName: 'Hidden QE' },
    created: '2026-08-05T05:10:00.000Z',
    updated: '2026-08-05T05:10:00.000Z',
    body: 'affectedCustomersText must not persist',
  }],
})
const NWANG_ACCOUNT_ID = '5c044c2fd8fae3561c1966c0'
const nwangBcsaIssue = hydrated({
  key: 'BCSA-5391',
  fields: {
    updated: '2026-08-14T16:03:00.000Z',
    project: { id: '14', key: 'BCSA', name: 'BI-SA', projectTypeKey: 'software' },
  },
  comments: [{
    id: 'c-nwang-5391',
    author: { accountId: NWANG_ACCOUNT_ID, accountType: 'atlassian', displayName: 'Hidden QE' },
    created: '2026-08-05T05:10:00.000Z',
    updated: '2026-08-05T05:10:00.000Z',
    body: 'already processed live ticket',
  }],
})
const alreadyProcessedLive = hydrated({
  key: 'BCVE-9108',
  fields: {
    updated: '2026-08-14T16:02:00.000Z',
    project: { id: '13', key: 'BCVE', name: 'BI-VE', projectTypeKey: 'software' },
    [FIELDS.release.fieldId]: { id: '30', name: 'Unscheduled', released: false, archived: false },
    [FIELDS.executiveEscalation.fieldId]: { value: 'No' },
  },
  comments: [{
    id: 'c-xuyin-9108',
    author: { accountId: CANDIDATE_ACCOUNT_IDS.xuyin, accountType: 'atlassian', displayName: 'Hidden QE' },
    created: '2026-08-05T05:10:00.000Z',
    updated: '2026-08-05T05:10:00.000Z',
    body: 'already processed live ticket',
  }],
})
const staleScheduled = hydrated({
  key: 'BCIN-9182',
  fields: {
    updated: new Date(Date.parse(NOW) - 20 * 24 * 60 * 60 * 1000).toISOString(),
    project: { id: '12', key: 'BCIN', name: 'BI-IN', projectTypeKey: 'software' },
    [FIELDS.release.fieldId]: { id: '40', name: 'Urgent Research', released: false, archived: false },
    [FIELDS.executiveEscalation.fieldId]: { value: 'No' },
  },
})

const fingerprintOf = (bundle) => sha256(`${bundle.issue.key}:${bundle.issue.fields.updated}`)

const fetchOf = (...issues) => async (_jiraConfig, sourceConfig, options) => {
  expect(sourceConfig.projects).toEqual(PROJECTS)
  expect(options.since).toBeDefined()
  return { fieldIds: {}, issues, queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: issues.length } }
}

const fetchCapturingSince = (issues, captured) => async (_jiraConfig, sourceConfig, options) => {
  expect(sourceConfig.projects).toEqual(PROJECTS)
  captured.since = options.since
  return { fieldIds: {}, issues, queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: issues.length } }
}

const fetchStaleOf = (...issues) => async (_jiraConfig, sourceConfig) => {
  expect(sourceConfig.projects).toEqual(PROJECTS)
  return { fieldIds: {}, issues, queryEvidence: { stalePages: 1, distinctKeys: issues.length } }
}

const runIngest = (outputDir, issues, overrides = {}) => ingestJira({
  state: { outputDir, sourceCursor: { watermark: null } },
  input: { projects: PROJECTS, now: NOW },
  fetchCompleteIssues: fetchOf(...issues),
  sourceConfig: SOURCE_CONFIG,
  now: NOW,
  ...overrides,
})

describe('ingestJira', () => {
  it('uses the hour clock as changed-since when the source cursor is empty', async () => {
    const outputDir = await tempOutput('since')
    const captured = {}
    await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: NOW },
      fetchCompleteIssues: fetchCapturingSince([eligibleIssue], captured),
      sourceConfig: SOURCE_CONFIG,
      now: NOW,
    })
    expect(captured.since).toBe(NOW)
    expect(captured.since).not.toBe('1970-01-01T00:00:00.000Z')
  })

  it('hydrates the exact five projects and writes body-free v2 records', async () => {
    const outputDir = await tempOutput('hydrate')
    const ingested = await runIngest(outputDir, [eligibleIssue])
    const raw = await readFile(join(outputDir, 'runtime', 'source', 'BCDA-1001.json'), 'utf8')
    const record = JSON.parse(raw)

    expect(ingested.sourceWrite).toEqual({
      durable: true, cursor: { watermark: eligibleIssue.issue.fields.updated },
    })
    expect(record).toMatchObject({
      schemaVersion: 'customer-defect-triage/source-record/v2',
      issueKey: 'BCDA-1001',
      sourceRevision: '2026-08-14T16:00:00.000Z',
    })
    expect(raw).not.toContain('displayName')
    expect(raw).not.toContain('bodyText')
    expect(raw).not.toContain('affectedCustomersText')
    expect(raw).not.toContain('Must Not Persist')
    expect(raw).not.toContain('customer raw text must not persist')
  })

  it('marks an escalated issue as a policy exception even when scheduled', async () => {
    const outputDir = await tempOutput('escalated')
    const ingested = await runIngest(outputDir, [escalatedIssue])
    const fingerprint = fingerprintOf(escalatedIssue)

    expect(ingested.eligibleFingerprints).not.toContain(fingerprint)
    expect(ingested.decisions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        issueKey: 'BCFR-2002',
        issueFingerprint: fingerprint,
        disposition: 'qe_poc_not_applicable_policy_exception',
      }),
    ]))
  })

  it('marks a roster-commented issue as already processed', async () => {
    const outputDir = await tempOutput('processed')
    const ingested = await runIngest(outputDir, [processedIssue], { rosterPolicy: approvedRoster() })
    const fingerprint = fingerprintOf(processedIssue)

    expect(ingested.eligibleFingerprints).not.toContain(fingerprint)
    expect(ingested.decisions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        issueKey: 'BCIN-3003',
        issueFingerprint: fingerprint,
        disposition: 'not_proposal_eligible',
      }),
    ]))
  })

  it('does not advance the cursor when a source write is not durable', async () => {
    const outputDir = await tempOutput('quarantine')
    const ingested = await runIngest(outputDir, [eligibleIssue], {
      writeSourceRecord: async () => ({ path: null }),
    })
    const next = await phaseIngest(
      { sourceCursor: { watermark: 'src-0' }, ledger: { reservations: [], decisions: [] }, phases: { phases: [] } },
      { projects: PROJECTS, sourceWrite: { durable: true, cursor: { watermark: 'src-1' } } },
      { ingestJira: async () => ingested },
    )

    expect(ingested.sourceWrite.durable).toBe(false)
    expect(next.sourceCursor.watermark).toBe('src-0')
  })

  it('loads the approved Stage 4 roster when createDefaultIngest is not given one', async () => {
    const { writeFile, mkdir } = await import('node:fs/promises')
    const { createDefaultIngest } = await import('../../lib/operations/ingest.mjs')
    const { rosterPolicyFrom } = await import('../../lib/stage4/roster.mjs')
    const outputDir = await tempOutput('default-roster')
    const approvalPath = join(outputDir, 'final-eligible-roster.json')
    const approval = {
      approvedBy: 'xuyin',
      approvedAt: NOW,
      rosterPolicyVersion: 'hash-1',
      eligibleAccountIds: [CANDIDATE_ACCOUNT_IDS.xuyin],
      candidates: approvedRoster().candidates,
    }
    await mkdir(outputDir, { recursive: true })
    await writeFile(approvalPath, `${JSON.stringify(approval)}\n`)
    const ingest = createDefaultIngest({
      fetchCompleteIssues: fetchOf(processedIssue),
      sourceConfig: SOURCE_CONFIG,
      jiraConfig: {},
      rosterApprovalPath: approvalPath,
    })
    const ingested = await ingest({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: NOW },
    })

    expect(rosterPolicyFrom(approval).approved).toBe(true)
    expect(ingested.decisions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        issueKey: 'BCIN-3003',
        disposition: 'not_proposal_eligible',
      }),
    ]))
  })

  it('rejects a project list that is not the exact five', async () => {
    const outputDir = await tempOutput('scope')
    await expect(ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCEN'], now: NOW },
      fetchCompleteIssues: fetchOf(),
      sourceConfig: { ...SOURCE_CONFIG, projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCEN'] },
    })).rejects.toThrow('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
    await expect(phaseIngest(
      { sourceCursor: { watermark: null }, phases: { phases: [] } },
      { projects: ['BCFR'] },
      {},
    )).rejects.toThrow('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
  })

  it('skips the stale search when fetchStaleIssues is not injected', async () => {
    const outputDir = await tempOutput('no-stale')
    const ingested = await runIngest(outputDir, [alreadyProcessedLive], { rosterPolicy: approvedRoster() })
    expect(ingested.issues.map((row) => row.issueKey)).toEqual(['BCVE-9108'])
    expect(ingested.issues[0].stale14d).toBe(false)
    expect(ingested.issues[0].noProgress14Days).toBe(false)
  })

  it('unions a scheduled Urgent Research stale ticket and tags no-progress separately from a live processed row', async () => {
    const outputDir = await tempOutput('stale-union')
    const ingested = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: NOW },
      fetchCompleteIssues: fetchOf(alreadyProcessedLive),
      fetchStaleIssues: fetchStaleOf(staleScheduled, alreadyProcessedLive),
      sourceConfig: SOURCE_CONFIG,
      now: NOW,
      rosterPolicy: approvedRoster(),
    })
    const stale = ingested.issues.find((row) => row.issueKey === 'BCIN-9182')
    const live = ingested.issues.find((row) => row.issueKey === 'BCVE-9108')

    expect(stale).toMatchObject({
      noProgress14Days: true,
      stale14d: true,
      sourceMembership: { legacyFetched: false, legacyStale: true, noProgressCandidate: false },
      operationalMember: true,
    })
    expect(live).toMatchObject({
      noProgress14Days: false,
      stale14d: true,
      sourceMembership: { legacyFetched: true, legacyStale: true, noProgressCandidate: false },
      operationalMember: true,
    })
    expect(ingested.issues).toHaveLength(2)
  })

  it('passes the same asOf to complete and stale fetches', async () => {
    const outputDir = await tempOutput('shared-as-of')
    const captured = []
    await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: NOW },
      fetchCompleteIssues: async (_jiraConfig, _sourceConfig, options) => {
        captured.push(options.asOf)
        expect(options.since).toBeDefined()
        return {
          fieldIds: {},
          issues: [alreadyProcessedLive],
          queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: 1 },
        }
      },
      fetchStaleIssues: async (_jiraConfig, _sourceConfig, options) => {
        captured.push(options.asOf)
        return {
          fieldIds: {},
          issues: [staleScheduled],
          queryEvidence: { stalePages: 1, distinctKeys: 1 },
        }
      },
      sourceConfig: SOURCE_CONFIG,
      now: NOW,
    })
    expect(captured).toEqual([NOW, NOW])
  })

  it('returns a Shanghai-day summary snapshot without rewriting a past archive date', async () => {
    const { putTodaySummary, writeTodaySummary } = await import('../../lib/view/summaryArchive.mjs')
    const outputDir = await tempOutput('summary-snap')
    const ingested = await runIngest(outputDir, [eligibleIssue])
    const prior = putTodaySummary({}, '2026-08-14', { cards: { movedOut: { count: 1 } } })
    const archived = writeTodaySummary(prior, NOW, ingested.summarySnapshot)

    expect(ingested.summarySnapshot.view).toBe('End-of-day summary')
    expect(ingested.summarySnapshot.window.date).toBe('2026-08-15')
    expect(ingested.summarySnapshot.movements).toEqual([])
    expect(prior['2026-08-14'].cards.movedOut.count).toBe(1)
    expect(archived['2026-08-14'].cards.movedOut.count).toBe(1)
    expect(archived['2026-08-15']).toBe(ingested.summarySnapshot)
  })

  it('createDefaultIngest hydrates both open and stale fetches when they are wired', async () => {
    const { createDefaultIngest } = await import('../../lib/operations/ingest.mjs')
    const outputDir = await tempOutput('default-both')
    const ingest = createDefaultIngest({
      fetchCompleteIssues: fetchOf(alreadyProcessedLive),
      fetchStaleIssues: fetchStaleOf(staleScheduled),
      sourceConfig: SOURCE_CONFIG,
      jiraConfig: {},
      rosterPolicy: approvedRoster(),
    })
    const ingested = await ingest({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: NOW },
    })
    const keys = ingested.issues.map((row) => row.issueKey).toSorted()
    expect(keys).toEqual(['BCIN-9182', 'BCVE-9108'])
    expect(ingested.issues.find((row) => row.issueKey === 'BCIN-9182')).toMatchObject({
      noProgress14Days: true, stale14d: true,
    })
    expect(ingested.issues.find((row) => row.issueKey === 'BCVE-9108')).toMatchObject({
      noProgress14Days: false, stale14d: false,
    })
    expect(ingested.summarySnapshot.window.date).toBe('2026-08-15')
  })

  it('createDefaultIngest honors live-seven input.projects on the fetch config', async () => {
    const { createDefaultIngest } = await import('../../lib/operations/ingest.mjs')
    const outputDir = await tempOutput('live-seven-default')
    const captured = {}
    const ingest = createDefaultIngest({
      fetchCompleteIssues: async (_jiraConfig, sourceConfig, options) => {
        captured.projects = sourceConfig.projects
        expect(options.since).toBeDefined()
        return { fieldIds: {}, issues: [], queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: 0 } }
      },
      jiraConfig: {},
    })
    await ingest({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: LIVE_SOURCE_PROJECTS, now: NOW },
    })
    expect(captured.projects).toEqual([...LIVE_SOURCE_PROJECTS])
  })

  it('treats a live-seven BCSA unscheduled customer defect as a customer defect', async () => {
    const outputDir = await tempOutput('live-bcsa')
    const bcsaIssue = hydrated({
      key: 'BCSA-4004',
      fields: {
        project: { id: '14', key: 'BCSA', name: 'BI-SA', projectTypeKey: 'software' },
      },
    })
    const ingested = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: [...LIVE_SOURCE_PROJECTS], now: NOW },
      fetchCompleteIssues: async (_jiraConfig, sourceConfig, options) => {
        expect(sourceConfig.projects).toEqual([...LIVE_SOURCE_PROJECTS])
        expect(options.since).toBeDefined()
        return {
          fieldIds: {},
          issues: [bcsaIssue],
          queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: 1 },
        }
      },
      sourceConfig: { ...sourceDefaults, projects: [...LIVE_SOURCE_PROJECTS] },
      now: NOW,
    })
    expect(ingested.issues).toHaveLength(1)
    expect(ingested.issues[0]).toMatchObject({
      issueKey: 'BCSA-4004',
      membership: expect.objectContaining({ customerDefect: true }),
    })
    expect(ingested.eligibleFingerprints).toContain(fingerprintOf(bcsaIssue))
  })

  it('credits an nwang comment on a live-seven BCSA issue against the approved live roster', async () => {
    const { createDefaultIngest } = await import('../../lib/operations/ingest.mjs')
    const outputDir = await tempOutput('live-bcsa-nwang')
    const ingest = createDefaultIngest({
      fetchCompleteIssues: async (_jiraConfig, sourceConfig, options) => {
        expect(sourceConfig.projects).toEqual([...LIVE_SOURCE_PROJECTS])
        expect(options.since).toBeDefined()
        return {
          fieldIds: {},
          issues: [nwangBcsaIssue],
          queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: 1 },
        }
      },
      jiraConfig: {},
      rosterPolicy: approveLiveEligibleRoster(liveRoster),
    })
    const ingested = await ingest({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: [...LIVE_SOURCE_PROJECTS], now: NOW },
    })
    const row = ingested.issues.find((item) => item.issueKey === 'BCSA-5391')

    expect(row.processedBy.map(({ accountId }) => accountId)).toContain(NWANG_ACCOUNT_ID)
    expect(row.alreadyProcessed).toBe(true)
    expect(row.decision.disposition).toBe('not_proposal_eligible')
    expect(ingested.decisions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        issueKey: 'BCSA-5391',
        disposition: 'not_proposal_eligible',
      }),
    ]))
  })

  it('does not credit an nwang BCSA comment against the sealed twelve-name roster', async () => {
    const outputDir = await tempOutput('sealed-bcsa-nwang')
    const ingested = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: [...LIVE_SOURCE_PROJECTS], now: NOW },
      fetchCompleteIssues: async (_jiraConfig, sourceConfig, options) => {
        expect(sourceConfig.projects).toEqual([...LIVE_SOURCE_PROJECTS])
        expect(options.since).toBeDefined()
        return {
          fieldIds: {},
          issues: [nwangBcsaIssue],
          queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: 1 },
        }
      },
      sourceConfig: { ...sourceDefaults, projects: [...LIVE_SOURCE_PROJECTS] },
      now: NOW,
      rosterPolicy: approvedRoster(),
    })
    const row = ingested.issues.find((item) => item.issueKey === 'BCSA-5391')

    expect(row.processedBy).toEqual([])
    expect(row.alreadyProcessed).toBe(false)
    expect(row.processedBy.some((item) => item.accountId === NWANG_ACCOUNT_ID)).toBe(false)
  })

  const liveFetchOf = (...issues) => async (_jiraConfig, sourceConfig, options) => {
    expect(sourceConfig.projects).toEqual([...LIVE_SOURCE_PROJECTS])
    expect(options.since).toBeDefined()
    return {
      fieldIds: {},
      issues,
      queryEvidence: { openPages: 1, changedPages: 1, distinctKeys: issues.length },
    }
  }

  it('treats live Urgent Research as unscheduled Attention-eligible and Q3 Unscheduled as overlay-excluded', async () => {
    const outputDir = await tempOutput('live-ur-q3')
    const urgent = hydrated({
      key: 'BCVE-9836',
      fields: {
        project: { id: '13', key: 'BCVE', name: 'BI-VE', projectTypeKey: 'software' },
        [FIELDS.release.fieldId]: { id: '41', name: 'Urgent Research', released: false, archived: false },
        labels: [],
      },
    })
    const q3 = hydrated({
      key: 'BCDA-10854',
      fields: {
        labels: ['yaoli_Q3'],
      },
    })
    const unlabeled = hydrated({
      key: 'BCDA-11000',
      fields: { labels: [] },
    })
    const ingested = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: [...LIVE_SOURCE_PROJECTS], now: NOW },
      fetchCompleteIssues: liveFetchOf(urgent, q3, unlabeled),
      sourceConfig: { ...sourceDefaults, projects: [...LIVE_SOURCE_PROJECTS] },
      now: NOW,
    })
    const urRow = ingested.issues.find((row) => row.issueKey === 'BCVE-9836')
    const q3Row = ingested.issues.find((row) => row.issueKey === 'BCDA-10854')
    const unlabeledRow = ingested.issues.find((row) => row.issueKey === 'BCDA-11000')
    expect(urRow.membership).toMatchObject({
      unscheduled: true, unscheduledOverlayExcluded: false, customerDefect: true,
    })
    expect(urRow.eligible).toBe(true)
    expect(q3Row.membership).toMatchObject({
      unscheduled: true, unscheduledOverlayExcluded: true, inTriage: false,
    })
    expect(q3Row.eligible).toBe(false)
    expect(unlabeledRow.membership).toMatchObject({
      unscheduled: true, unscheduledOverlayExcluded: false,
    })
    expect(unlabeledRow.eligible).toBe(true)
  })

  it('does not reset live noProgress14Days on cosmetic Jira updated after a 15-day-old QE comment', async () => {
    const outputDir = await tempOutput('live-progress-clock')
    const progressAt = '2026-07-30T16:00:00.000Z'
    const stale = hydrated({
      key: 'BCDA-11111',
      fields: {
        created: '2026-07-01T00:00:00.000Z',
        updated: '2026-08-13T16:00:00.000Z',
      },
      comments: [{
        id: 'c-qe-stale',
        author: { accountId: CANDIDATE_ACCOUNT_IDS.xuyin, accountType: 'atlassian', displayName: 'Hidden QE' },
        created: progressAt,
        updated: progressAt,
        body: 'progress note',
      }],
      changelog: [{ id: 'h-updated', created: '2026-08-13T16:00:00.000Z', items: [{ field: 'updated' }] }],
    })
    const ingested = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: [...LIVE_SOURCE_PROJECTS], now: NOW },
      fetchCompleteIssues: liveFetchOf(stale),
      sourceConfig: { ...sourceDefaults, projects: [...LIVE_SOURCE_PROJECTS] },
      now: NOW,
    })
    expect(ingested.issues[0].lastMeaningfulProgressAt).toBe(progressAt)
    expect(ingested.issues[0].noProgress14Days).toBe(true)
    expect(ingested.issues[0].noProgressComment).toMatchObject({
      schemaVersion: 'no-progress-comment/v1',
      state: 'eligible',
      reason: 'stale-comment',
      lastCommentAt: progressAt,
      basis: 'latest-comment',
      basisAt: progressAt,
      asOf: NOW,
    })
  })

  it('includes a live QAC unscheduled customer defect', async () => {
    const outputDir = await tempOutput('live-qac')
    const qac = hydrated({
      key: 'QAC-100',
      fields: {
        project: { id: '15', key: 'QAC', name: 'QA-Consumption', projectTypeKey: 'software' },
      },
    })
    const ingested = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: [...LIVE_SOURCE_PROJECTS], now: NOW },
      fetchCompleteIssues: liveFetchOf(qac),
      sourceConfig: { ...sourceDefaults, projects: [...LIVE_SOURCE_PROJECTS] },
      now: NOW,
    })
    expect(ingested.issues[0]).toMatchObject({
      issueKey: 'QAC-100',
      membership: expect.objectContaining({ customerDefect: true, unscheduled: true }),
    })
    expect(ingested.eligibleFingerprints).toContain(fingerprintOf(qac))
  })

  it('prunes a leftover source record whose key left the staged snapshot', async () => {
    const outputDir = await tempOutput('prune-departed')
    const sourceDir = join(outputDir, 'runtime', 'source')
    await mkdir(sourceDir, { recursive: true })
    await writeFile(join(sourceDir, 'BCDA-999.json'), '{}\n')

    const ingested = await runIngest(outputDir, [eligibleIssue])

    expect(ingested.issues.map((row) => row.issueKey)).toEqual(['BCDA-1001'])
    expect(await readFile(join(sourceDir, 'BCDA-1001.json'), 'utf8')).toContain('"issueKey": "BCDA-1001"')
    expect(await readFile(join(sourceDir, 'BCDA-999.json'), 'utf8').catch(() => null)).toBeNull()
  })

  it('does not prune nonce temp files or non-issue files', async () => {
    const outputDir = await tempOutput('prune-nonce')
    const sourceDir = join(outputDir, 'runtime', 'source')
    await mkdir(sourceDir, { recursive: true })
    const nonceName = '.BCDA-1001.aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.tmp'
    await writeFile(join(sourceDir, nonceName), 'temp\n')
    await writeFile(join(sourceDir, 'notes.txt'), 'keep\n')
    await writeFile(join(sourceDir, 'not-an-issue.json'), '{}\n')
    await writeFile(join(sourceDir, 'BCDA-999.json'), '{}\n')

    await runIngest(outputDir, [eligibleIssue])

    expect(await readFile(join(sourceDir, nonceName), 'utf8')).toBe('temp\n')
    expect(await readFile(join(sourceDir, 'notes.txt'), 'utf8')).toBe('keep\n')
    expect(await readFile(join(sourceDir, 'not-an-issue.json'), 'utf8')).toBe('{}\n')
    expect(await readFile(join(sourceDir, 'BCDA-999.json'), 'utf8').catch(() => null)).toBeNull()
  })

  it('does not prune a quarantined in-snapshot key', async () => {
    const outputDir = await tempOutput('prune-quarantine')
    const sourceDir = join(outputDir, 'runtime', 'source')
    await mkdir(sourceDir, { recursive: true })
    await writeFile(join(sourceDir, 'BCDA-1001.json'), '{"kept":true}\n')
    await writeFile(join(sourceDir, 'BCDA-999.json'), '{}\n')

    const ingested = await runIngest(outputDir, [eligibleIssue], {
      writeSourceRecord: async () => ({ path: null }),
    })

    expect(ingested.issues.map((row) => row.issueKey)).toEqual(['BCDA-1001'])
    expect(ingested.sourceWrite.durable).toBe(false)
    expect(await readFile(join(sourceDir, 'BCDA-1001.json'), 'utf8')).toBe('{"kept":true}\n')
    expect(await readFile(join(sourceDir, 'BCDA-999.json'), 'utf8').catch(() => null)).toBeNull()
  })

  it('keeps a stale-only snapshot key while pruning a departed record', async () => {
    const outputDir = await tempOutput('prune-stale-snapshot')
    const sourceDir = join(outputDir, 'runtime', 'source')
    await mkdir(sourceDir, { recursive: true })
    await writeFile(join(sourceDir, 'BCIN-9182.json'), '{}\n')
    await writeFile(join(sourceDir, 'BCDA-999.json'), '{}\n')

    const ingested = await ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: NOW },
      fetchCompleteIssues: fetchOf(eligibleIssue),
      fetchStaleIssues: fetchStaleOf(staleScheduled),
      sourceConfig: SOURCE_CONFIG,
      now: NOW,
    })

    expect(ingested.issues.map((row) => row.issueKey).toSorted()).toEqual(['BCDA-1001', 'BCIN-9182'])
    expect(await readFile(join(sourceDir, 'BCIN-9182.json'), 'utf8')).toContain('"issueKey": "BCIN-9182"')
    expect(await readFile(join(sourceDir, 'BCDA-999.json'), 'utf8').catch(() => null)).toBeNull()
  })

  it('fails closed when prune unlink throws', async () => {
    const outputDir = await tempOutput('prune-unlink')
    const sourceDir = join(outputDir, 'runtime', 'source')
    await mkdir(sourceDir, { recursive: true })
    await writeFile(join(sourceDir, 'BCDA-999.json'), '{}\n')

    await expect(runIngest(outputDir, [eligibleIssue], {
      unlink: async () => { throw new Error('unlink failed') },
    })).rejects.toThrow('unlink failed')
    expect(await readFile(join(sourceDir, 'BCDA-999.json'), 'utf8')).toBe('{}\n')
  })

  it('does not prune source records when fetch throws', async () => {
    const outputDir = await tempOutput('prune-fetch-throw')
    const sourceDir = join(outputDir, 'runtime', 'source')
    await mkdir(sourceDir, { recursive: true })
    await writeFile(join(sourceDir, 'BCDA-999.json'), '{}\n')

    await expect(ingestJira({
      state: { outputDir, sourceCursor: { watermark: null } },
      input: { projects: PROJECTS, now: NOW },
      fetchCompleteIssues: async () => { throw new Error('fetch failed') },
      sourceConfig: SOURCE_CONFIG,
      now: NOW,
    })).rejects.toThrow('fetch failed')
    expect(await readFile(join(sourceDir, 'BCDA-999.json'), 'utf8')).toBe('{}\n')
  })
})

describe('runOnce ingest eligibility', () => {
  const bindIngest = (outputDir, issues, overrides = {}) => fakeRuntime({
    ingestJira: ({ state, input }) => ingestJira({
      state, input, fetchCompleteIssues: fetchOf(...issues), sourceConfig: SOURCE_CONFIG, now: NOW,
      rosterPolicy: approvedRoster(), ...overrides,
    }),
  })

  it('completes without orchestrator stop when an eligible ticket is ingested and proposal is not needed', async () => {
    const outputDir = await tempOutput('eligible')
    const { fingerprints: _omit, ...input } = baseInput(outputDir)
    const result = await runOnce(input, bindIngest(outputDir, [eligibleIssue]))
    const state = JSON.parse(await readFile(join(outputDir, 'runs', input.runId, 'state.json'), 'utf8'))
    const fingerprint = fingerprintOf(eligibleIssue)

    expect(result.status).toBe('complete')
    expect(state.fingerprints).toEqual([fingerprint])
    expect(state.ledger.reservations.some((row) => row.issueFingerprint === fingerprint)).toBe(true)
    expect(state.status).not.toBe('awaiting_outer_orchestrator')
  })

  it('spawns only eligible fingerprints when proposal work is needed', async () => {
    const outputDir = await tempOutput('spawn')
    const { fingerprints: _omit, ...rest } = baseInput(outputDir, { proposalNeeded: true })
    const result = await runOnce(rest, bindIngest(outputDir, [eligibleIssue, escalatedIssue, processedIssue]))
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf8'))
    const state = JSON.parse(await readFile(join(outputDir, 'runs', rest.runId, 'state.json'), 'utf8'))
    const eligible = fingerprintOf(eligibleIssue)

    expect(result.status).toBe('awaiting_outer_orchestrator')
    expect(manifest.fingerprints).toEqual([eligible])
    expect(state.fingerprints).toEqual([eligible])
    expect(state.ledger.decisions.map((row) => row.disposition).toSorted()).toEqual([
      'not_proposal_eligible', 'qe_poc_not_applicable_policy_exception',
    ].toSorted())
  })
})

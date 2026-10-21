import { describe, expect, it } from 'vitest'
import { hourRow } from '../../lib/deploy/hourRow.mjs'
import { classifyNoProgressComment } from '../../lib/lifecycle/noProgressComment.mjs'
import { buildNoProgressEvidence } from '../../lib/lifecycle/noProgressEvidence.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { projection, sourceRow } from '../view/fixtures.mjs'

const AS_OF = '2026-09-15T01:00:06.602Z'
const EXACT_14 = '2026-09-01T01:00:06.602Z'
const BOUNDARY_1MS = '2026-09-01T01:00:06.603Z'
const YESTERDAY = '2026-09-14T01:00:06.602Z'
const FIELD = 'customfield_10355'
const POLICY = Object.freeze({
  issueType: 'Defect',
  projects: Object.freeze(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN']),
  affectedCustomersField: FIELD,
})
const IN_PROGRESS = Object.freeze({
  name: 'In Progress',
  statusCategory: { key: 'indeterminate', name: 'In Progress' },
})
const DONE = Object.freeze({
  name: 'Done',
  statusCategory: { key: 'done', name: 'Done' },
})
const EMPTY_ADF = Object.freeze({ type: 'doc', content: [] })

const comment = (created, overrides = {}) => ({
  id: `c-${created}`,
  created,
  updated: YESTERDAY,
  author: { accountId: 'author-1', displayName: 'Anyone' },
  body: { type: 'doc', content: [] },
  ...overrides,
})

const customerIssue = (overrides = {}) => {
  const { fields: fieldOverrides = {}, ...rest } = overrides
  return {
    key: 'BCDA-1',
    fields: {
      issuetype: { name: 'Defect' },
      project: { key: 'BCDA', name: 'BI-Dashboards CTC' },
      status: IN_PROGRESS,
      created: '2026-07-01T00:00:00.000Z',
      updated: YESTERDAY,
      [FIELD]: 'Acme',
      ...fieldOverrides,
    },
    ...rest,
  }
}

const classify = (overrides = {}) => classifyNoProgressComment({
  issue: customerIssue(),
  comments: [comment(EXACT_14)],
  asOf: AS_OF,
  policy: POLICY,
  ...overrides,
})

const noProgressView = (rows, extras = {}) => buildTriageViewModel({
  projection: projection(rows, {
    health: { status: 'ok', freshness: AS_OF, revision: 'rev-1' },
    ...extras,
  }),
  filters: { view: 'no-progress' },
})

const eligibleDto = (overrides = {}) => ({
  schemaVersion: 'no-progress-comment/v1',
  state: 'eligible',
  reason: 'stale-comment',
  lastCommentAt: EXACT_14,
  basis: 'latest-comment',
  basisAt: EXACT_14,
  ageDays: 14,
  asOf: AS_OF,
  ...overrides,
})

describe('classifyNoProgressComment', () => {
  it('includes an open customer issue at exactly fourteen days despite newer non-comment progress', () => {
    const issue = customerIssue({
      key: 'BCVE-10124',
      fields: { updated: YESTERDAY, status: IN_PROGRESS },
    })
    const dto = classify({
      issue,
      comments: [comment(EXACT_14, { updated: YESTERDAY })],
    })
    expect(dto).toMatchObject({
      schemaVersion: 'no-progress-comment/v1',
      state: 'eligible',
      reason: 'stale-comment',
      lastCommentAt: EXACT_14,
      basis: 'latest-comment',
      basisAt: EXACT_14,
      ageDays: 14,
      asOf: AS_OF,
    })
    expect(dto.noProgress14Days).toBeUndefined()
    expect(dto.stale14d).toBeUndefined()

    const emptyOld = classify({
      issue: customerIssue({ fields: { created: EXACT_14, updated: YESTERDAY } }),
      comments: [],
    })
    expect(emptyOld).toMatchObject({
      state: 'eligible',
      reason: 'no-comments',
      lastCommentAt: null,
      basis: 'issue-created',
      basisAt: EXACT_14,
      ageDays: 14,
    })

    const emptyYounger = classify({
      issue: customerIssue({ fields: { created: BOUNDARY_1MS } }),
      comments: [],
    })
    expect(emptyYounger).toMatchObject({
      state: 'ineligible',
      reason: 'recent-creation',
      lastCommentAt: null,
      basis: 'issue-created',
      basisAt: BOUNDARY_1MS,
    })
    expect(emptyYounger.ageDays).toBe(13)

    const emptyToday = classify({
      issue: customerIssue({ fields: { created: AS_OF } }),
      comments: [],
    })
    expect(emptyToday).toMatchObject({
      state: 'ineligible',
      reason: 'recent-creation',
      lastCommentAt: null,
      basis: 'issue-created',
      basisAt: AS_OF,
      ageDays: 0,
    })

    expect(classify({
      issue: customerIssue({ fields: { status: DONE } }),
      comments: [],
    })).toMatchObject({ state: 'ineligible', reason: 'not-open' })
    expect(classify({
      issue: customerIssue({ fields: { [FIELD]: '' } }),
      comments: [],
    })).toMatchObject({ state: 'ineligible', reason: 'not-customer' })
    expect(classify({
      issue: customerIssue({ fields: { [FIELD]: [] } }),
      comments: [],
    })).toMatchObject({ state: 'ineligible', reason: 'not-customer' })
    expect(classify({
      issue: customerIssue({ fields: { [FIELD]: EMPTY_ADF } }),
      comments: [],
    })).toMatchObject({ state: 'ineligible', reason: 'not-customer' })

    const missingInventory = classify({ comments: undefined })
    expect(missingInventory).toMatchObject({
      state: 'unknown',
      reason: 'incomplete-evidence',
      basis: null,
      basisAt: null,
      ageDays: null,
      lastCommentAt: null,
    })
    expect(classify({ comments: null })).toMatchObject({
      state: 'unknown',
      reason: 'incomplete-evidence',
    })
    expect(classify({ comments: { values: [] } })).toMatchObject({
      state: 'unknown',
      reason: 'incomplete-evidence',
    })

    const missingCreated = classify({
      issue: customerIssue({ fields: { created: undefined } }),
      comments: [],
    })
    const { created: _omitCreated, ...fieldsWithoutCreated } = customerIssue().fields
    expect(classify({
      issue: { key: 'BCDA-1', fields: fieldsWithoutCreated },
      comments: [],
    })).toMatchObject({
      state: 'unknown',
      reason: 'invalid-created-time',
      basis: null,
      basisAt: null,
      ageDays: null,
      lastCommentAt: null,
    })
    expect(missingCreated).toMatchObject({
      state: 'unknown',
      reason: 'invalid-created-time',
      basis: null,
      basisAt: null,
      ageDays: null,
    })
    expect(classify({
      issue: customerIssue({ fields: { created: 'not-a-date' } }),
      comments: [],
    })).toMatchObject({
      state: 'unknown',
      reason: 'invalid-created-time',
      basis: null,
      basisAt: null,
      ageDays: null,
    })
    expect(classify({
      issue: customerIssue({ fields: { created: '2026-09-15T01:00:06.603Z' } }),
      comments: [],
    })).toMatchObject({
      state: 'unknown',
      reason: 'invalid-created-time',
      basis: null,
      basisAt: null,
      ageDays: null,
    })

    expect(classify({
      issue: customerIssue({ fields: { created: EXACT_14 } }),
      comments: [comment(YESTERDAY)],
    })).toMatchObject({
      state: 'ineligible',
      reason: 'recent-comment',
      basis: 'latest-comment',
      lastCommentAt: YESTERDAY,
      basisAt: YESTERDAY,
    })

    expect(classify({
      issue: customerIssue({ fields: { created: 'not-a-date' } }),
      comments: [comment(EXACT_14)],
    })).toMatchObject({
      state: 'eligible',
      reason: 'stale-comment',
      basis: 'latest-comment',
      lastCommentAt: EXACT_14,
      basisAt: EXACT_14,
    })
    expect(classify({
      issue: { key: 'BCDA-1', fields: fieldsWithoutCreated },
      comments: [comment(EXACT_14)],
    })).toMatchObject({
      state: 'eligible',
      reason: 'stale-comment',
    })

    const recentOnOldEmpty = classify({
      issue: customerIssue({ fields: { created: EXACT_14 } }),
      comments: [comment(YESTERDAY)],
    })
    const before = noProgressView([sourceRow({
      issueKey: 'BCVE-10124',
      noProgress14Days: false,
      stale14d: false,
      noProgressComment: emptyOld,
      status: IN_PROGRESS,
      updatedAt: YESTERDAY,
    })])
    const after = noProgressView([sourceRow({
      issueKey: 'BCVE-10124',
      noProgress14Days: false,
      stale14d: false,
      noProgressComment: recentOnOldEmpty,
      status: IN_PROGRESS,
      updatedAt: YESTERDAY,
    })])
    expect(before.rows.map((row) => row.issueKey)).toEqual(['BCVE-10124'])
    expect(before.summaries['No progress ≥14 days'].count).toBe(1)
    expect(after.rows.map((row) => row.issueKey)).toEqual(['BCVE-10124'])
    expect(after.summaries['No progress ≥14 days'].count).toBe(1)
    expect(after.summaries['No progress ≥14 days'].issueKeys).toEqual(['BCVE-10124'])

    const view = noProgressView([sourceRow({
      issueKey: 'BCVE-10124',
      noProgress14Days: false,
      stale14d: false,
      noProgressComment: dto,
      status: IN_PROGRESS,
      updatedAt: YESTERDAY,
    })])
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCVE-10124'])
    expect(view.summaries['No progress ≥14 days']).toEqual({
      count: 1,
      issueKeys: ['BCVE-10124'],
    })
  })

  it('does not treat missing issue-type, project, status category, or affected-customers field as empty', () => {
    const { [FIELD]: _customers, ...noCustomers } = customerIssue().fields
    expect(classify({
      issue: { fields: { ...customerIssue().fields, issuetype: undefined } },
    })).toMatchObject({ state: 'unknown', reason: 'incomplete-evidence' })
    expect(classify({
      issue: { fields: { ...customerIssue().fields, project: {} } },
    })).toMatchObject({ state: 'unknown', reason: 'incomplete-evidence' })
    expect(classify({
      issue: { fields: { ...customerIssue().fields, status: { name: 'Open' } } },
    })).toMatchObject({ state: 'unknown', reason: 'incomplete-evidence' })
    expect(classify({
      issue: { fields: noCustomers },
    })).toMatchObject({ state: 'unknown', reason: 'incomplete-evidence' })
  })

  it('returns invalid-clock when asOf cannot be parsed after customer and inventory facts', () => {
    expect(classify({ asOf: 'not-a-clock' })).toMatchObject({
      state: 'unknown',
      reason: 'invalid-clock',
      basis: null,
      basisAt: null,
      ageDays: null,
    })
    expect(classify({
      comments: [],
      asOf: 'not-a-clock',
    })).toMatchObject({
      state: 'unknown',
      reason: 'invalid-clock',
      lastCommentAt: null,
    })
  })

  it('selects max comment.created across authors and ignores edit time', () => {
    const dto = classify({
      comments: [
        comment('2026-08-20T00:00:00.000Z', { updated: AS_OF, author: { accountId: 'bot' } }),
        comment(EXACT_14, { updated: AS_OF, author: { accountId: 'human' } }),
        comment('2026-08-01T00:00:00.000Z', { updated: AS_OF }),
      ],
    })
    expect(dto).toMatchObject({
      state: 'eligible',
      reason: 'stale-comment',
      lastCommentAt: EXACT_14,
      basisAt: EXACT_14,
    })
  })

  it('treats a selected future or unparsable comment time as unknown', () => {
    expect(classify({
      comments: [comment('2026-09-15T01:00:06.603Z')],
    })).toMatchObject({
      state: 'unknown',
      reason: 'invalid-comment-time',
      basis: null,
      basisAt: null,
      ageDays: null,
      lastCommentAt: null,
    })
    expect(classify({
      comments: [{ id: 'c-bad', created: 'nope', updated: EXACT_14 }],
    })).toMatchObject({
      state: 'unknown',
      reason: 'invalid-comment-time',
      basis: null,
      basisAt: null,
      ageDays: null,
    })
  })
})

describe('hourRow noProgressComment forwarding', () => {
  it('forwards the ingest DTO and does not classify from slimmed comments', () => {
    const dto = eligibleDto()
    const ingested = {
      issueKey: 'BCVE-10124',
      fingerprint: 'fp',
      eligible: true,
      alreadyProcessed: false,
      noProgress14Days: false,
      stale14d: false,
      noProgressComment: dto,
      membership: { escalated: false, unscheduled: true },
      processedBy: [],
    }
    const bundle = {
      issue: customerIssue({ key: 'BCVE-10124' }),
      comments: [comment(YESTERDAY)],
    }
    const row = hourRow(ingested, bundle, AS_OF)
    expect(row.noProgressComment).toEqual(dto)
    expect(row.comments).toEqual([{
      author: { accountId: 'author-1', displayName: 'Anyone', accountType: null },
      created: YESTERDAY,
    }])
  })

  it('keeps a supportsnow link-note excerpt so a later bot comment is not a look-in', () => {
    const ingested = {
      issueKey: 'BCFR-6467',
      fingerprint: 'fp',
      eligible: true,
      alreadyProcessed: false,
      noProgress14Days: false,
      stale14d: false,
      noProgressComment: eligibleDto(),
      membership: { escalated: false, unscheduled: true },
      processedBy: [],
    }
    const link = 'Linked to Strategy Service case CS10002008. Case details are on this ticket'
    const bundle = {
      issue: customerIssue({ key: 'BCFR-6467', fields: { project: { key: 'BCFR', name: 'BI-Framework CTC' } } }),
      comments: [
        comment('2026-10-16T13:04:06.432Z', {
          author: {
            accountId: '712020:c545fd1f-ab0a-436a-a3d7-166a8f45d54f',
            displayName: 'supportsnow',
            accountType: 'atlassian',
          },
          body: {
            type: 'doc', version: 1,
            content: [{ type: 'paragraph', content: [{ type: 'text', text: link }] }],
          },
        }),
        comment('2026-10-16T13:40:06.432Z', {
          author: {
            accountId: '712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c',
            displayName: 'Jira Integration',
            accountType: 'app',
          },
          body: {
            type: 'doc', version: 1,
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'synced' }] }],
          },
        }),
      ],
    }
    const row = hourRow(ingested, bundle, AS_OF)
    expect(row.comments[0].excerpt).toBe(link)
    expect(row.comments[1].excerpt).toBeUndefined()
    expect(row.needsAttention).toBe(true)
  })
})

describe('no-progress-evidence/v1', () => {
  it('marks a successful complete-empty universe complete', () => {
    expect(buildNoProgressEvidence({ rows: [], asOf: AS_OF })).toEqual({
      schemaVersion: 'no-progress-evidence/v1',
      status: 'complete',
      incompleteCount: 0,
      asOf: AS_OF,
    })
  })

  it('counts mixed DTO versions and mismatched asOf as incomplete', () => {
    const rows = [
      { issueKey: 'BCDA-1', noProgressComment: eligibleDto() },
      { issueKey: 'BCDA-2', noProgressComment: { ...eligibleDto(), schemaVersion: 'no-progress-comment/v0' } },
      { issueKey: 'BCDA-3', noProgressComment: eligibleDto({ asOf: YESTERDAY }) },
      { issueKey: 'BCDA-4', noProgressComment: { ...eligibleDto(), state: 'unknown', reason: 'incomplete-evidence' } },
    ]
    expect(buildNoProgressEvidence({ rows, asOf: AS_OF })).toEqual({
      schemaVersion: 'no-progress-evidence/v1',
      status: 'incomplete',
      incompleteCount: 3,
      asOf: AS_OF,
    })
  })
})

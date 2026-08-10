import { describe, expect, it, vi } from 'vitest'
import { runCli } from '../cli.mjs'
import {
  compareSourceSets,
  describePersistedRecord,
  describeRawSource,
  renderReconciliationMarkdown,
} from '../lib/reconcile.mjs'
import { runLiveReconciliation } from '../lib/reconcile.mjs'
import { hashSupportActorRegistry } from '../lib/source-approvals.mjs'

const descriptor = (issueKey, overrides = {}) => ({
  issueKey,
  commentCount: 2,
  changelogCount: 3,
  assigneeAccountId: 'acct-1',
  assigneeDisplayName: null,
  updated: '2026-08-03T05:00:00.000Z',
  sourceRevision: '2026-08-03T05:00:00.000Z',
  ...overrides,
})

describe('source descriptors', () => {
  it('extracts only reconcilable metadata from raw and persisted sources', () => {
    const raw = describeRawSource({
      issue: {
        key: 'BCDA-1',
        fields: {
          updated: '2026-08-03T05:00:00.000Z',
          assignee: { accountId: 'acct-1', displayName: 'Owner One' },
          description: 'must not escape',
        },
      },
      comments: [{ id: '1', body: 'secret' }, { id: '2' }],
      changelog: [{ id: 'h1' }, { id: 'h2' }, { id: 'h3' }],
    })
    const persisted = describePersistedRecord({
      issueKey: 'BCDA-1',
      sourceRevision: '2026-08-03T05:00:00.000Z',
      fields: {
        updated: '2026-08-03T05:00:00.000Z',
        assignee: { accountId: 'acct-1', displayName: 'Owner One' },
        descriptionText: 'redacted body',
      },
      comments: [{}, {}],
      changelog: [{}, {}, {}],
    })

    expect(raw).toEqual(descriptor('BCDA-1'))
    expect(persisted).toEqual(descriptor('BCDA-1'))
    expect(JSON.stringify({ raw, persisted })).not.toContain('must not escape')
    expect(JSON.stringify({ raw, persisted })).not.toContain('redacted body')
  })
})

describe('compareSourceSets', () => {
  it('reports missing, extra, and every supported per-issue mismatch', () => {
    const expected = [
      descriptor('BCDA-1'),
      descriptor('BCDA-2', { assigneeAccountId: 'expected-owner' }),
      descriptor('BCDA-3'),
    ]
    const actual = [
      descriptor('BCDA-2', {
        commentCount: 5,
        changelogCount: 7,
        assigneeAccountId: 'actual-owner',
        updated: '2026-08-04T00:00:00.000Z',
        sourceRevision: '2026-08-04T00:00:00.000Z',
      }),
      descriptor('BCDA-3'),
      descriptor('BCDA-4'),
    ]

    const report = compareSourceSets(expected, actual)

    expect(report.missingKeys).toEqual(['BCDA-1'])
    expect(report.extraKeys).toEqual(['BCDA-4'])
    expect(report.mismatches).toEqual([
      { issueKey: 'BCDA-2', field: 'commentCount', expected: 2, actual: 5 },
      { issueKey: 'BCDA-2', field: 'changelogCount', expected: 3, actual: 7 },
      { issueKey: 'BCDA-2', field: 'assigneeAccountId', expected: 'expected-owner', actual: 'actual-owner' },
      { issueKey: 'BCDA-2', field: 'updated', expected: '2026-08-03T05:00:00.000Z', actual: '2026-08-04T00:00:00.000Z' },
      { issueKey: 'BCDA-2', field: 'sourceRevision', expected: '2026-08-03T05:00:00.000Z', actual: '2026-08-04T00:00:00.000Z' },
    ])
    expect(report.mismatchCount).toBe(7)
  })

  it('renders a body-free human review artifact', () => {
    const report = {
      generatedAt: '2026-08-03T08:00:00.000Z',
      issueCount: 1,
      mismatchCount: 0,
      missingKeys: [],
      extraKeys: [],
      mismatches: [],
      records: [descriptor('BCDA-1')],
    }

    const markdown = renderReconciliationMarkdown(report)

    expect(markdown).toContain('Stage 1 Jira Reconciliation')
    expect(markdown).toContain('| BCDA-1 | 2 | 3 | 2026-08-03T05:00:00.000Z |')
    expect(markdown).not.toContain('acct-1')
    expect(markdown).not.toContain('description')
    expect(markdown).not.toContain('comment body')
  })

  it('renders E1 Markdown with the exact JSON payload hashes', () => {
    const markdown = renderReconciliationMarkdown({
      commit: '0123456789abcdef0123456789abcdef01234567', generatedAt: '2026-08-03T08:00:00.000Z', issueCount: 0,
      mismatchCount: 0, missingKeys: [], extraKeys: [], mismatches: [], records: [], excludedProjectCount: 0,
      candidateJsonSha256: 'a'.repeat(64), reconciliationJsonSha256: 'b'.repeat(64),
    })
    expect(markdown).toContain(`candidateJsonSha256: ${'a'.repeat(64)}`)
    expect(markdown).toContain(`reconciliationJsonSha256: ${'b'.repeat(64)}`)
  })
})

describe('reconcile CLI', () => {
  it('accepts only the exact five-project live reconciliation scope', async () => {
    const reconcile = vi.fn(async () => ({ mismatchCount: 0, reportPath: '/tmp/reconciliation.md' }))

    const result = await runCli([
      'reconcile', '--live', '--projects', 'BCFR,BCED,BCDA,BCVE,BCIN', '--output-dir', '/safe/output',
    ], { reconcile })

    expect(reconcile).toHaveBeenCalledWith({
      live: true,
      projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
      outputDir: '/safe/output',
    })
    expect(result.exitCode).toBe(0)
  })

  it('fails closed for an excluded project or a non-live reconciliation request', async () => {
    const excluded = await runCli([
      'reconcile', '--live', '--projects', 'BCFR,BCED,BCDA,BCVE,BCEN', '--output-dir', '/safe/output',
    ], { reconcile: vi.fn() })
    const missingLive = await runCli([
      'reconcile', '--projects', 'BCFR,BCED,BCDA,BCVE,BCIN', '--output-dir', '/safe/output',
    ], { reconcile: vi.fn() })

    expect(excluded.exitCode).toBe(1)
    expect(excluded.stderr).toContain('exactly BCFR,BCED,BCDA,BCVE,BCIN')
    expect(missingLive.exitCode).toBe(1)
    expect(missingLive.stderr).toContain('reconcile requires --live')
  })

  it('parses the approved key sample and reports a green comparison', async () => {
    const reconcile = vi.fn(async () => ({ mismatchCount: 0, reportPath: '/tmp/reconciliation.md' }))

    const result = await runCli([
      'reconcile', '--keys', 'BCDA-1,BCFR-2', '--output-dir', '/safe/output',
    ], { reconcile })

    expect(reconcile).toHaveBeenCalledWith({
      keys: ['BCDA-1', 'BCFR-2'],
      outputDir: '/safe/output',
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('mismatchCount: 0')
  })

  it('fails as a usage error when the key sample or output directory is absent', async () => {
    const result = await runCli(['reconcile', '--keys', '../BCDA-1'], {
      reconcile: vi.fn(),
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('reconcile requires --keys')
  })
})

describe('live reconciliation v2 boundary', () => {
  it('refuses to publish E1 generated before the candidate commit', async () => {
    const commit = '0123456789abcdef0123456789abcdef01234567'
    const registry = { supportActorAccountIds: ['support-1'] }
    const sourceConfig = {
      issueType: 'Defect', projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
      requiredFields: {
        affectedCustomers: { catalogName: 'Affected Customers', fieldId: 'customers', jqlName: 'customers' },
        executiveEscalation: { catalogName: 'Executive Escalation', fieldId: 'escalation', jqlName: 'escalation' },
        latestStatus: { catalogName: 'Latest Status', fieldId: 'latest', jqlName: 'latest' },
        release: { catalogName: 'Release', fieldId: 'release', jqlName: 'release' },
        caseStatusCandidate: { catalogName: 'Case Status', fieldId: 'case' },
      }, unscheduledRelease: 'Unscheduled',
    }
    const issue = { key: 'BCDA-1', fields: {
      updated: '2026-08-09T01:00:00.000Z', issuetype: { name: 'Defect' }, status: { statusCategory: { key: 'new' } }, project: { key: 'BCDA' },
      customers: { type: 'doc' }, escalation: { value: 'No' }, latest: null, release: null, case: null,
    } }
    const readJson = async (path) => path === 'registry' ? registry : {
      decision: 'approved', approvedBy: 'xuyin', registryHash: hashSupportActorRegistry(registry), activeAccountIds: ['support-1'],
      candidateCommit: commit, approvedAt: '2026-08-09T00:00:00.000Z',
    }

    await expect(runLiveReconciliation({ live: true, projects: sourceConfig.projects, outputDir: '/safe/output' }, {
      getJiraConfig: () => ({}), sourceConfig: async () => sourceConfig, readJson,
      supportRegistryPath: 'registry', supportApprovalPath: 'approval', currentCommit: () => commit,
      candidateCommitAuthoredAt: async () => '2026-08-09T00:00:00.000Z',
      getJiraFields: async () => Object.values(sourceConfig.requiredFields).map(({ catalogName, fieldId }) => ({ id: fieldId, name: catalogName })),
      searchJqlPages: async () => ({ issues: [{ key: 'BCDA-1' }] }), getIssue: async () => issue,
      getAllIssueComments: async () => [{ author: { accountId: 'support-1' } }], getAllIssueChangelog: async () => [],
      writeSourceRecord: async () => ({ path: '/safe/record.json' }), readFile: async () => JSON.stringify({
        issueKey: 'BCDA-1', comments: [], changelog: [], fields: { updated: issue.fields.updated }, sourceRevision: issue.fields.updated,
      }),
      mkdir: async () => {}, writeFile: async () => {}, rename: async () => {}, nonce: () => 'fixed', now: () => '2026-08-08T23:59:59.000Z',
    })).rejects.toThrow('Live reconciliation E1 must be generated at or after the candidate commit')
  })

  it('loads the committed registry and exact approval once for a real untouched support-only issue', async () => {
    const commit = '0123456789abcdef0123456789abcdef01234567'
    const registry = { supportActorAccountIds: ['support-1'] }
    const sourceConfig = {
      issueType: 'Defect', projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
      requiredFields: {
        affectedCustomers: { catalogName: 'Affected Customers', fieldId: 'customers', jqlName: 'customers' },
        executiveEscalation: { catalogName: 'Executive Escalation', fieldId: 'escalation', jqlName: 'escalation' },
        latestStatus: { catalogName: 'Latest Status', fieldId: 'latest', jqlName: 'latest' },
        release: { catalogName: 'Release', fieldId: 'release', jqlName: 'release' },
        caseStatusCandidate: { catalogName: 'Case Status', fieldId: 'case' },
      }, unscheduledRelease: 'Unscheduled',
    }
    const issue = { key: 'BCDA-1', fields: {
      updated: '2026-08-09T01:00:00.000Z', issuetype: { name: 'Defect' }, status: { statusCategory: { key: 'new' } }, project: { key: 'BCDA' },
      customers: { type: 'doc' }, escalation: null, latest: null, release: null, case: null,
    } }
    const written = []
    const readJson = vi.fn(async (path) => path === 'registry' ? registry : {
      decision: 'approved', approvedBy: 'xuyin', registryHash: hashSupportActorRegistry(registry), activeAccountIds: ['support-1'],
      candidateCommit: commit, approvedAt: '2026-08-09T00:00:00.000Z',
    })
    const result = await runLiveReconciliation({ live: true, projects: sourceConfig.projects, outputDir: '/safe/output' }, {
      getJiraConfig: () => ({}), sourceConfig: async () => sourceConfig, readJson,
      supportRegistryPath: 'registry', supportApprovalPath: 'approval', currentCommit: () => commit,
      candidateCommitAuthoredAt: async () => '2026-08-09T00:00:00.000Z',
      getJiraFields: async () => Object.values(sourceConfig.requiredFields).map(({ catalogName, fieldId }) => ({ id: fieldId, name: catalogName })),
      searchJqlPages: async () => ({ issues: [{ key: 'BCDA-1' }] }), getIssue: async () => issue,
      getAllIssueComments: async () => [{ author: { accountId: 'support-1' } }], getAllIssueChangelog: async () => [],
      writeSourceRecord: async (_dir, record) => { written.push(record); return { path: '/safe/record.json' } },
      readFile: async () => JSON.stringify(written[0]), mkdir: async () => {}, writeFile: async () => {}, rename: async () => {}, nonce: () => 'fixed', now: () => '2026-08-09T02:00:00.000Z',
    })
    expect(readJson).toHaveBeenCalledTimes(2)
    expect(result.candidates).toMatchObject([{
      escalated: false, unscheduled: true,
      supportOnly: true, inTriage: true, membershipReason: 'untouched_unscheduled',
    }])
  })

  it('fails closed for live reconciliation when the default approval is absent', async () => {
    await expect(runLiveReconciliation({ live: true, projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'], outputDir: '/safe/output' }, {
      getJiraConfig: () => ({}), sourceConfig: async () => ({ projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'] }), readJson: async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }) },
    })).rejects.toThrow('Live reconciliation requires a valid support actor approval')
  })

  it('hydrates complete source evidence and persists only a v2 record', async () => {
    const sourceConfig = {
      sourcePolicyVersion: 'customer-defect-source-v2', redactionProfileVersion: 'customer-defect-redaction-v2',
      projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
      requiredFields: {
        affectedCustomers: { catalogName: 'Affected Customers', fieldId: 'customers' },
        latestStatus: { catalogName: 'Latest Status', fieldId: 'latest' },
        release: { catalogName: 'Release', fieldId: 'release' },
        executiveEscalation: { catalogName: 'Executive Escalation', fieldId: 'escalation' },
        caseStatusCandidate: { catalogName: 'Case Status', fieldId: 'case' },
      },
    }
    const issue = { key: 'BCDA-1', fields: {
      updated: '2026-08-03T05:00:00.000Z', summary: 'customer raw text',
      project: { id: '1', key: 'BCDA', name: 'Dashboards' }, issuetype: { id: '1', name: 'Defect' }, status: { id: '1', name: 'Open', statusCategory: { key: 'new' } },
      customers: { type: 'doc', content: [] }, latest: { type: 'doc', content: [] },
      release: { id: 'r', name: 'Unscheduled' }, escalation: { value: 'No' }, case: { id: 'c', value: 'Investigating' },
    } }
    const written = []
    const recordPath = '/safe/output/source-records/BCDA-1.json'
    const result = await runLiveReconciliation({ keys: ['BCDA-1'], outputDir: '/safe/output' }, {
      getJiraConfig: () => ({}), sourceConfig: async () => sourceConfig,
      getJiraFields: async () => Object.values(sourceConfig.requiredFields).map(({ catalogName, fieldId }) => ({ id: fieldId, name: catalogName })),
      getIssue: async () => issue,
      getAllIssueComments: async () => [{ id: 'c1', author: { accountId: 'human', accountType: 'atlassian' }, body: 'raw body' }],
      getAllIssueChangelog: async () => [{ id: 'h1', items: [{ field: 'status', fieldId: 'status', toString: 'raw status' }] }],
      writeSourceRecord: async (_dir, record) => { written.push(record); return { path: recordPath, quarantine: { required: false } } },
      readFile: async () => JSON.stringify(written[0]), mkdir: async () => {}, writeFile: async () => {}, rename: async () => {},
      nonce: () => 'fixed', now: () => '2026-08-03T06:00:00.000Z',
    })

    expect(written).toHaveLength(1)
    expect(written[0]).toMatchObject({ schemaVersion: 'customer-defect-triage/source-record/v2', sourcePolicyVersion: 'customer-defect-source-v2' })
    expect(written[0].checksum).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(written[0])).not.toContain('customer raw text')
    expect(JSON.stringify(written[0])).not.toContain('raw body')
    expect(result.mismatchCount).toBe(0)
  })
})

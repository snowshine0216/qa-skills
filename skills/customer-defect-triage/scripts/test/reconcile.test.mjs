import { describe, expect, it, vi } from 'vitest'
import { runCli } from '../cli.mjs'
import {
  compareSourceSets,
  describePersistedRecord,
  describeRawSource,
  renderReconciliationMarkdown,
} from '../lib/reconcile.mjs'

const descriptor = (issueKey, overrides = {}) => ({
  issueKey,
  commentCount: 2,
  changelogCount: 3,
  assigneeAccountId: 'acct-1',
  assigneeDisplayName: 'Owner One',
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
    expect(markdown).toContain('| BCDA-1 | Owner One | acct-1 | 2 | 3 |')
    expect(markdown).not.toContain('description')
    expect(markdown).not.toContain('comment body')
  })
})

describe('reconcile CLI', () => {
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

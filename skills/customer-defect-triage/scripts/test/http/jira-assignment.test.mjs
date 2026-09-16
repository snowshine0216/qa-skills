import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import liveRosterDoc from '../../../config/live-eligible-roster.json' with { type: 'json' }
import { loadAssignmentJournal } from '../../lib/http/assignment-journal.mjs'
import {
  createJiraAssignmentAdapter, createT15JiraServeOptions,
} from '../../lib/http/jira-assignment.mjs'
import { loadLiveEligibleRoster, NWANG_ACCOUNT_ID } from '../../lib/owner/liveRoster.mjs'
import {
  REV, SERVICE_ACCOUNT, XUYIN, YAOLLI, approvalFor, directoryBytes, loadedDirectory,
} from '../assignment/fixtures.mjs'

const LIZHU = '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b'
const ISSUE_KEY = 'BCFR-5960'

const snapshotOf = (overrides = {}) => ({
  rows: [{
    issueKey: ISSUE_KEY,
    sourceRevision: REV,
    disposition: 'human_review_required',
    proposedQePOC: { accountId: LIZHU, displayName: 'lizhu' },
    currentAssignee: { accountId: 'jira-xiaoning', displayName: 'Xiaoning Cui' },
    assignmentCommand: null,
    ...overrides.row,
  }],
  roster: [
    { accountId: YAOLLI, displayName: 'yaolli' },
    { accountId: XUYIN, displayName: 'xuyin' },
  ],
  operators: {
    version: loadedDirectory().version,
    operators: [{ accountId: XUYIN, displayName: 'xuyin', enabled: true, roles: ['triage_lead'] }],
  },
  ...overrides,
})

const validBody = (overrides = {}) => ({
  selectedAccountId: YAOLLI,
  recordedOperatorAccountId: XUYIN,
  operatorDirectoryVersion: loadedDirectory().version,
  assignmentReason: 'capacity',
  assignmentNote: 'stage-2 live wire',
  commandId: 'cmd-live-1',
  actionKind: 'assign',
  expectedSourceRevision: REV,
  overrideReason: null,
  ...overrides,
})

const mentionIds = (node) => {
  if (!node) return []
  if (node.type === 'mention') return [node.attrs?.id]
  return (node.content ?? []).flatMap(mentionIds)
}

const fakeJira = (options = {}) => {
  const calls = { setAssignee: [], addComment: [] }
  let assignee = { accountId: 'jira-xiaoning' }
  let updated = options.updated ?? REV
  const comments = []
  const bump = () => {
    if (options.afterWriteUpdated) updated = options.afterWriteUpdated
  }
  return {
    calls,
    jiraConfig: { baseUrl: 'https://example.test', email: 'bot@test', token: 'x' },
    setAssignee: async (_config, issueKey, accountId) => {
      calls.setAssignee.push({ issueKey, accountId })
      assignee = { accountId }
      bump()
      return null
    },
    addComment: async (_config, issueKey, body) => {
      calls.addComment.push({ issueKey, body })
      bump()
      const created = {
        id: `c-${calls.addComment.length}`,
        author: { accountId: SERVICE_ACCOUNT },
        body,
      }
      comments.push(created)
      return created
    },
    getIssue: async () => ({
      key: ISSUE_KEY,
      fields: { assignee, updated },
    }),
    getAllIssueComments: async () => comments,
  }
}

const memoryAdapter = async (initial, extras = {}) => {
  let snapshot = initial
  const outputDir = extras.outputDir ?? await mkdtemp(join(tmpdir(), 'jira-assign-'))
  const jira = extras.jira ?? fakeJira()
  const bytes = directoryBytes()
  const adapter = createJiraAssignmentAdapter({
    getSnapshot: async () => snapshot,
    setSnapshot: (next) => { snapshot = next },
    directory: loadedDirectory(),
    approval: approvalFor(),
    directoryBytes: bytes,
    rosterPolicy: loadLiveEligibleRoster(liveRosterDoc),
    serviceAccountId: SERVICE_ACCOUNT,
    store: extras.store,
    outputDir,
    now: () => '2026-08-16T12:00:00.000Z',
    pid: 11,
    ownerId: 'jira-assign-test',
    isProcessAlive: (pid) => pid === 11,
    jira,
    jiraConfig: jira.jiraConfig,
    ...extras.deps,
  })
  return { adapter, getSnapshot: () => snapshot, jira, outputDir }
}

const t15OptionsOf = ({ projectionPath, outputDir, jira = fakeJira() }) => ({
  options: createT15JiraServeOptions({
    readFile,
    projectionPath,
    jira,
    jiraConfig: jira.jiraConfig,
    directory: loadedDirectory(),
    approval: approvalFor(),
    directoryBytes: directoryBytes(),
    liveRoster: liveRosterDoc,
    serviceAccountId: SERVICE_ACCOUNT,
    outputDir,
    now: () => '2026-08-16T12:00:00.000Z',
    pid: 11,
    ownerId: 'jira-assign-test',
    isProcessAlive: (pid) => pid === 11,
  }),
  jira,
})

describe('jira assignment adapter', () => {
  it('rejects missing selected account, operator, reason, or a blank note', async () => {
    const { adapter, jira } = await memoryAdapter(snapshotOf())
    const missing = [
      validBody({ selectedAccountId: '' }),
      validBody({ recordedOperatorAccountId: '' }),
      validBody({ assignmentReason: '' }),
      validBody({ assignmentNote: '' }),
      validBody({ assignmentNote: '   ' }),
      {},
    ]
    for (const body of missing) {
      expect(await adapter.assign({ issueKey: ISSUE_KEY, body })).toEqual({
        status: 400, body: { error: 'invalid' },
      })
    }
    expect(jira.calls.setAssignee).toEqual([])
    expect(jira.calls.addComment).toEqual([])
  })

  it('returns not_found for an unknown issue', async () => {
    const { adapter, jira } = await memoryAdapter(snapshotOf())
    expect(await adapter.assign({ issueKey: 'BCDA-404', body: validBody() })).toEqual({
      status: 404, body: { error: 'not_found' },
    })
    expect(jira.calls.setAssignee).toEqual([])
  })

  it('returns not_found for a candidate-only row that is present in the snapshot', async () => {
    const { adapter, getSnapshot, jira } = await memoryAdapter(snapshotOf({
      row: { issueKey: 'BCIN-9373', operationalMember: false },
    }))
    const before = getSnapshot()
    expect(await adapter.assign({ issueKey: 'BCIN-9373', body: validBody() })).toEqual({
      status: 404, body: { error: 'not_found' },
    })
    expect(jira.calls.setAssignee).toEqual([])
    expect(jira.calls.addComment).toEqual([])
    expect(getSnapshot()).toBe(before)
    expect(getSnapshot().rows).toEqual(before.rows)
  })

  it('sets the assignee once then posts one mention comment', async () => {
    const { adapter, getSnapshot, jira } = await memoryAdapter(snapshotOf())
    const result = await adapter.assign({ issueKey: ISSUE_KEY, body: validBody() })
    expect(result).toEqual({
      status: 200,
      body: { issueKey: ISSUE_KEY, state: 'completed', selectedAccountId: YAOLLI },
    })
    expect(jira.calls.setAssignee).toEqual([{ issueKey: ISSUE_KEY, accountId: YAOLLI }])
    expect(jira.calls.addComment).toHaveLength(1)
    expect(mentionIds(jira.calls.addComment[0].body)).toEqual([YAOLLI, XUYIN])
    expect(getSnapshot().rows[0].currentAssignee).toEqual({
      accountId: YAOLLI, displayName: 'yaolli',
    })
    expect(getSnapshot().rows[0].assignmentCommand).toMatchObject({
      commandId: 'cmd-live-1',
      selectedAccountId: YAOLLI,
      state: 'completed',
      assignmentReason: 'capacity',
      assignmentNote: 'stage-2 live wire',
      recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
    })
  })

  it('drops overrideReason when the row is below-gate and not accepted', async () => {
    const { adapter, jira } = await memoryAdapter(snapshotOf())
    const result = await adapter.assign({
      issueKey: ISSUE_KEY,
      body: validBody({ overrideReason: 'capacity' }),
    })
    expect(result.status).toBe(200)
    expect(jira.calls.setAssignee).toHaveLength(1)
    expect(jira.calls.addComment).toHaveLength(1)
  })

  it('uses the live Jira revision instead of a stale snapshot revision', async () => {
    const { adapter, getSnapshot, jira } = await memoryAdapter(
      snapshotOf({ row: { sourceRevision: 'old-rev' } }),
      { jira: fakeJira({ updated: 'live-rev', afterWriteUpdated: 'after-rev' }) },
    )
    const result = await adapter.assign({
      issueKey: ISSUE_KEY,
      body: validBody({ expectedSourceRevision: 'old-rev' }),
    })
    expect(result.status).toBe(200)
    expect(jira.calls.setAssignee).toEqual([{ issueKey: ISSUE_KEY, accountId: YAOLLI }])
    expect(getSnapshot().rows[0].sourceRevision).toBe('after-rev')
  })

  it('appends an assignment journal event for the recorded operator', async () => {
    const { adapter, getSnapshot } = await memoryAdapter(snapshotOf())
    const result = await adapter.assign({ issueKey: ISSUE_KEY, body: validBody() })
    expect(result.status).toBe(200)
    expect(getSnapshot().journal).toEqual([expect.objectContaining({
      issueKey: ISSUE_KEY,
      eventType: 'assignment',
      recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
      assignmentReason: 'capacity',
      assignmentNote: 'stage-2 live wire',
      commandId: 'cmd-live-1',
    })])
  })

  it('assigns lizhu on a BCSA key against the live roster', async () => {
    const { adapter, jira } = await memoryAdapter(snapshotOf({
      row: { issueKey: 'BCSA-4944' },
    }))
    const result = await adapter.assign({
      issueKey: 'BCSA-4944',
      body: validBody({ selectedAccountId: LIZHU }),
    })
    expect(result).toEqual({
      status: 200,
      body: { issueKey: 'BCSA-4944', state: 'completed', selectedAccountId: LIZHU },
    })
    expect(jira.calls.setAssignee).toEqual([{ issueKey: 'BCSA-4944', accountId: LIZHU }])
  })

  it('still assigns nwang on a BCSA key against the live roster', async () => {
    const { adapter, jira } = await memoryAdapter(snapshotOf({
      row: { issueKey: 'BCSA-4944' },
    }))
    const result = await adapter.assign({
      issueKey: 'BCSA-4944',
      body: validBody({ selectedAccountId: NWANG_ACCOUNT_ID, commandId: 'cmd-live-nwang-bcsa' }),
    })
    expect(result.status).toBe(200)
    expect(jira.calls.setAssignee).toEqual([{ issueKey: 'BCSA-4944', accountId: NWANG_ACCOUNT_ID }])
  })

  it('persists the assignment journal under outputDir', async () => {
    const { adapter, outputDir } = await memoryAdapter(snapshotOf())
    const result = await adapter.assign({ issueKey: ISSUE_KEY, body: validBody() })
    expect(result.status).toBe(200)
    const path = join(outputDir, 'runtime', 'journal', 'assignment.jsonl')
    expect(await readFile(path, 'utf8')).toContain('cmd-live-1')
    expect(await loadAssignmentJournal(outputDir)).toEqual([expect.objectContaining({
      issueKey: ISSUE_KEY,
      eventType: 'assignment',
      recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
      assignmentReason: 'capacity',
      assignmentNote: 'stage-2 live wire',
      commandId: 'cmd-live-1',
    })])
  })
})

describe('T15 jira serve options', () => {
  it('assigns through Jira and leaves the projection file unchanged', async () => {
    const dir = await mkdtemp(join(tmpdir(), 't15-jira-serve-'))
    const projectionPath = join(dir, 'projection.json')
    const disk = snapshotOf()
    const original = `${JSON.stringify(disk)}\n`
    await writeFile(projectionPath, original)
    const outputDir = await mkdtemp(join(dir, 'out-'))
    const { options, jira } = t15OptionsOf({ projectionPath, outputDir })
    const assigned = await options.assignmentAdapter.assign({
      issueKey: ISSUE_KEY,
      body: validBody(),
    })
    expect(assigned.status).toBe(200)
    expect(jira.calls.setAssignee).toHaveLength(1)
    expect(jira.calls.addComment).toHaveLength(1)
    const reread = await options.readProjection()
    expect(reread.rows[0].currentAssignee).toEqual({ accountId: YAOLLI, displayName: 'yaolli' })
    expect(reread.journal).toEqual([expect.objectContaining({
      issueKey: ISSUE_KEY,
      eventType: 'assignment',
      recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
      assignmentReason: 'capacity',
      assignmentNote: 'stage-2 live wire',
      commandId: 'cmd-live-1',
    })])
    const diskBytes = await readFile(projectionPath, 'utf8')
    expect(diskBytes).toBe(original)
    expect(diskBytes).not.toContain('"journal"')
  })

  it('reloads persisted journal from a new serve options object', async () => {
    const dir = await mkdtemp(join(tmpdir(), 't15-jira-restart-'))
    const projectionPath = join(dir, 'projection.json')
    const original = `${JSON.stringify(snapshotOf())}\n`
    await writeFile(projectionPath, original)
    const outputDir = await mkdtemp(join(dir, 'out-'))
    const { options } = t15OptionsOf({ projectionPath, outputDir })
    expect((await options.assignmentAdapter.assign({
      issueKey: ISSUE_KEY,
      body: validBody(),
    })).status).toBe(200)
    const { options: restarted } = t15OptionsOf({ projectionPath, outputDir })
    const reread = await restarted.readProjection()
    expect(reread.journal).toEqual([expect.objectContaining({
      issueKey: ISSUE_KEY,
      eventType: 'assignment',
      recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
      assignmentReason: 'capacity',
      assignmentNote: 'stage-2 live wire',
      commandId: 'cmd-live-1',
    })])
    expect(await readFile(projectionPath, 'utf8')).toBe(original)
    expect(original).not.toContain('"journal"')
  })

  it('reads a journal-free projection when outputDir is omitted', async () => {
    const dir = await mkdtemp(join(tmpdir(), 't15-jira-no-out-'))
    const projectionPath = join(dir, 'projection.json')
    await writeFile(projectionPath, `${JSON.stringify(snapshotOf())}\n`)
    const { options } = t15OptionsOf({ projectionPath, outputDir: undefined })
    const loaded = await options.readProjection()
    expect(loaded.rows[0].issueKey).toBe(ISSUE_KEY)
    expect(loaded.journal ?? []).toEqual([])
  })
})

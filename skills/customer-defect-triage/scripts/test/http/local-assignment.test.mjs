import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createLocalAssignmentAdapter, createT15ServeOptions,
} from '../../lib/http/local-assignment.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'

const roster = [{ accountId: 'qe-a', displayName: 'Ada' }]
const operators = { version: 'dir-1', operators: [{ accountId: 'op-1', displayName: 'Pat' }] }

const issueRow = (overrides = {}) => ({
  issueKey: 'BCDA-1',
  sourceRevision: 'rev-1',
  currentAssignee: null,
  assignmentCommand: null,
  originProposalDecisionRef: 'prop-1',
  ...overrides,
})

const snapshotOf = (overrides = {}) => ({
  rows: [issueRow()],
  roster,
  operators,
  ...overrides,
})

const validBody = (overrides = {}) => ({
  selectedAccountId: 'qe-a',
  recordedOperatorAccountId: 'op-1',
  assignmentReason: 'capacity',
  assignmentNote: 'handoff',
  commandId: 'cmd-1',
  actionKind: 'assign',
  ...overrides,
})

const memoryAdapter = (initial) => {
  let snapshot = initial
  return {
    adapter: createLocalAssignmentAdapter({
      getSnapshot: async () => snapshot,
      setSnapshot: (next) => { snapshot = next },
    }),
    getSnapshot: () => snapshot,
  }
}

const opened = []
const listen = async (options) => {
  const server = createTriageServer(options)
  opened.push(server)
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
})

describe('local assignment adapter', () => {
  it('rejects missing selected account, operator, reason, or a blank note', async () => {
    const { adapter } = memoryAdapter(snapshotOf())
    const missing = [
      validBody({ selectedAccountId: '' }),
      validBody({ recordedOperatorAccountId: '' }),
      validBody({ assignmentReason: '' }),
      validBody({ assignmentNote: '' }),
      validBody({ assignmentNote: '   ' }),
      {},
    ]
    for (const body of missing) {
      expect(await adapter.assign({ issueKey: 'BCDA-1', body })).toEqual({
        status: 400, body: { error: 'invalid' },
      })
    }
  })

  it('returns not_found for an unknown issue', async () => {
    const { adapter } = memoryAdapter(snapshotOf())
    expect(await adapter.assign({ issueKey: 'BCDA-404', body: validBody() })).toEqual({
      status: 404, body: { error: 'not_found' },
    })
  })

  it('returns not_found for a candidate-only row that is present in the snapshot', async () => {
    const initial = snapshotOf({
      rows: [issueRow({ issueKey: 'BCIN-9373', operationalMember: false })],
    })
    const frozenRows = initial.rows
    const { adapter, getSnapshot } = memoryAdapter(initial)
    expect(await adapter.assign({ issueKey: 'BCIN-9373', body: validBody() })).toEqual({
      status: 404, body: { error: 'not_found' },
    })
    expect(getSnapshot()).toBe(initial)
    expect(getSnapshot().rows).toBe(frozenRows)
    expect(getSnapshot().rows).toEqual([
      issueRow({ issueKey: 'BCIN-9373', operationalMember: false }),
    ])
  })

  it('updates the assignee immutably and records the completed command', async () => {
    const initial = snapshotOf()
    const frozenRows = initial.rows
    const { adapter, getSnapshot } = memoryAdapter(initial)
    const result = await adapter.assign({
      issueKey: 'BCDA-1',
      body: validBody({ originProposalDecisionRef: 'prop-1' }),
    })
    expect(result).toEqual({
      status: 200,
      body: { issueKey: 'BCDA-1', state: 'completed', selectedAccountId: 'qe-a' },
    })
    expect(initial.rows).toBe(frozenRows)
    expect(initial.rows[0].currentAssignee).toBeNull()
    expect(initial.rows[0].assignmentCommand).toBeNull()
    expect(initial.rows[0].sourceRevision).toBe('rev-1')
    const next = getSnapshot()
    expect(next).not.toBe(initial)
    expect(next.rows[0].currentAssignee).toEqual({ accountId: 'qe-a', displayName: 'Ada' })
    expect(next.rows[0].assignmentCommand).toMatchObject({
      commandId: 'cmd-1',
      selectedAccountId: 'qe-a',
      state: 'completed',
      actionKind: 'assign',
      recordedOperator: { accountId: 'op-1', displayName: 'Pat' },
      assignmentReason: 'capacity',
      assignmentNote: 'handoff',
      originProposalDecisionRef: 'prop-1',
    })
    expect(next.rows[0].sourceRevision).not.toBe('rev-1')
    expect(typeof next.rows[0].sourceRevision).toBe('string')
    expect(next.rows[0].sourceRevision.length).toBeGreaterThan(0)
  })

  it('reads operators from a nested directory document', async () => {
    const { adapter, getSnapshot } = memoryAdapter(snapshotOf({
      operators: { operators: { operators: [{ accountId: 'op-1', displayName: 'Nested Pat' }] } },
    }))
    await adapter.assign({ issueKey: 'BCDA-1', body: validBody() })
    expect(getSnapshot().rows[0].assignmentCommand.recordedOperator).toEqual({
      accountId: 'op-1', displayName: 'Nested Pat',
    })
  })

  it('repairs without writing Jira or mutating the snapshot', async () => {
    const { adapter, getSnapshot } = memoryAdapter(snapshotOf())
    const before = getSnapshot()
    expect(await adapter.repairAssignmentComment({
      issueKey: 'BCDA-1', body: { commandId: 'cmd-repair' },
    })).toEqual({
      status: 200,
      body: { issueKey: 'BCDA-1', state: 'completed', commandId: 'cmd-repair' },
    })
    expect(await adapter.repairAssignmentComment({ issueKey: 'BCDA-1', body: {} })).toEqual({
      status: 200,
      body: { issueKey: 'BCDA-1', state: 'completed', commandId: null },
    })
    expect(getSnapshot()).toBe(before)
  })

  it('posts assign through the triage server and keeps GET assign as 404', async () => {
    const { adapter, getSnapshot } = memoryAdapter(snapshotOf())
    const { base, server } = await listen({
      readProjection: async () => getSnapshot(),
      assignmentAdapter: adapter,
    })
    const host = `127.0.0.1:${server.address().port}`
    const posted = await fetch(`${base}/api/issues/BCDA-1/assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://${host}` },
      body: JSON.stringify(validBody()),
    })
    const missingGet = await fetch(`${base}/api/issues/BCDA-1/assign`)
    expect(posted.status).toBe(200)
    expect(await posted.json()).toEqual({
      issueKey: 'BCDA-1', state: 'completed', selectedAccountId: 'qe-a',
    })
    expect(missingGet.status).toBe(404)
    expect(await missingGet.json()).toEqual({ error: 'not_found' })
  })
})

describe('T15 serve options', () => {
  it('assigns in memory and leaves the projection file unchanged', async () => {
    const dir = await mkdtemp(join(tmpdir(), 't15-serve-'))
    const projectionPath = join(dir, 'projection.json')
    const disk = snapshotOf()
    const original = `${JSON.stringify(disk)}\n`
    await writeFile(projectionPath, original)
    let reads = 0
    const options = createT15ServeOptions({
      readFile: async (...args) => {
        reads += 1
        return readFile(...args)
      },
      projectionPath,
    })
    const loaded = await options.readProjection()
    expect(loaded.rows[0].currentAssignee).toBeNull()
    expect(reads).toBe(1)
    const assigned = await options.assignmentAdapter.assign({
      issueKey: 'BCDA-1',
      body: validBody(),
    })
    expect(assigned.status).toBe(200)
    const reread = await options.readProjection()
    expect(reread.rows[0].currentAssignee).toEqual({ accountId: 'qe-a', displayName: 'Ada' })
    expect(reads).toBe(1)
    expect(await readFile(projectionPath, 'utf8')).toBe(original)
  })
})

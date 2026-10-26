import { afterEach, expect, it } from 'vitest'
import { createTriageServer } from '../../lib/http/server.mjs'
import { NOW, OLD, OWNER, OTHER, projection, row } from '../snapshot/fixtures.mjs'
const servers = []
const start = async (options) => {
  const server = createTriageServer(options)
  servers.push(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}`
}
afterEach(async () => Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r)))))

it('uses meaningful lifecycle progress at exactly fourteen days, with confirmed QE ownership', async () => {
  const rows = [
    row('BCVE-1', { latestComment: { at: NOW, excerpt: 'cosmetic update' },
      proposedQePOC: { accountId: OTHER }, processedBy: [{ accountId: OTHER }],
      assignmentCommand: { state: 'requested', selectedAccountId: OTHER } }),
    row('BCVE-2', { lastMeaningfulProgressAt: '2026-10-07T01:00:00.001Z',
      noProgressComment: { schemaVersion: 'no-progress-comment/v1', state: 'eligible' } }),
    row('BCVE-3', { sourceHistory: [{ issueKey: 'BCVE-3', inTriage: true,
      enteredAt: '2026-10-20T00:00:00.000Z' }], lastMeaningfulProgressAt: OLD }),
    row('BCVE-4', { inTriage: false }),
    row('BCVE-5', { status: { statusCategory: { key: 'done' } } }),
    row('BI-6', { scopeAssessment: { verdict: 'out-of-scope' }, affectedCustomers: 'Fixture' }),
    row('BI-1', { currentAssignee: { accountId: 'support', displayName: 'Support' } }),
  ]
  const base = await start({ readProjection: async () => projection(rows) })
  const read = async (query) => (await fetch(`${base}/api/triage?${query}`)).json()
  const body = await read('view=no-progress')
  expect(body.totalCount).toBe(2)
  expect(body.snapshot.asOf).toBe(NOW)
  expect(body.qeSections.map(({ groupId, count }) => [groupId, count])).toEqual([['unlabelled', 2]])
  const owner = await read(`view=no-progress&responsibleQe=${encodeURIComponent(OWNER)}&snapshot=${body.snapshot.id}`)
  expect(owner.rows.map((r) => r.issueKey)).toEqual(['BCVE-1', 'BI-1'])
  expect(owner.rows[0]).toMatchObject({ inactivityDays: 14, lastMeaningfulProgressAt: OLD,
    responsibleQe: { accountId: OWNER, displayName: 'yaoli' } })
  expect(owner.rows[0]).not.toHaveProperty('latestComment')
  expect(owner.rows[0]).not.toHaveProperty('proposal')
  expect(owner.rows[0]).not.toHaveProperty('affectedCustomers')
  expect(Object.keys(owner.rows[0]).toSorted()).toEqual([
    'currentAssignee', 'inactivityDays', 'issueKey', 'jiraUrl', 'labelProcessors',
    'lastMeaningfulProgressAt', 'responsibleQe', 'summary',
  ])
  const live = await read('')
  expect(live.summaries['No progress ≥14 days'].count).toBe(2)
})

it('retains all 78 snapshot rows and owners across live changes, search and pages', async () => {
  const { largeProjection } = await import('../snapshot/fixtures.mjs')
  let live = { ...largeProjection(), rows: largeProjection().rows.map((item) => ({ ...item, labels: item.currentAssignee?.accountId === OWNER ? ['yatong_Q3'] : [] })) }
  const base = await start({ readProjection: async () => live })
  const first = await (await fetch(`${base}/api/triage?view=no-progress`)).json()
  expect(first.totalCount).toBe(78)
  expect(first.allMatchingRows).toHaveLength(78)
  expect(first.allMatchingRows.find((item) => item.issueKey === 'BCVE-001')).toMatchObject({ issueKey: 'BCVE-001',
    responsibleQe: { accountId: OWNER, displayName: 'yaoli' } })
  const id = first.snapshot.id
  live = projection([])
  const visits = []
  for (const page of [1, 2, 3, 4]) {
    const body = await (await fetch(`${base}/api/triage?view=no-progress&snapshot=${id}&responsibleQe=${encodeURIComponent(OWNER)}&page=${page}`)).json()
    expect(body.totalCount).toBe(78)
    const group = body.qeSections.find((g) => g.displayName === 'yatong')
    expect(group).toMatchObject({ count: 76, matchingCount: 76, pageSize: 76, pages: 1, page: 1 })
    expect(body.rows).toHaveLength(78)
    visits.push(group.rows.map((r) => r.issueKey))
  }
  for (const keys of visits) expect(keys).toEqual(Array.from({ length: 76 }, (_, n) => `BCVE-${String(n + 1).padStart(3, '0')}`))
  const match = await (await fetch(`${base}/api/triage?view=no-progress&snapshot=${id}&responsibleQe=${encodeURIComponent(OWNER)}&q=fixture%20bcve-076`)).json()
  expect(match.rows.map((r) => r.issueKey)).toEqual(['BCVE-076'])
  expect(match.rows[0].jiraUrl).toBe('https://jira.example.test/browse/BCVE-076')
  expect(match.qeSections.find((g) => g.displayName === 'yatong').href).toContain('processorQe=')
  for (const token of ['missing', '../projection', 'a'.repeat(64)]) {
    const response = await fetch(`${base}/api/triage?view=no-progress&snapshot=${encodeURIComponent(token)}`)
    expect(response.status).toBe(404)
    expect((await response.json()).error).toBe('snapshot_unavailable')
  }
})

it('reads a persisted reminder snapshot after restart without using the live reader', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const { createSnapshotStore } = await import('../../lib/snapshot/store.mjs')
  const { createNoProgressSnapshot } = await import('../../lib/snapshot/schema.mjs')
  const root = await mkdtemp(join(tmpdir(), 'cdt-snapshot-'))
  try {
    const saved = createNoProgressSnapshot({ projection: projection(), kind: 'reminder' })
    await createSnapshotStore({ outputDir: root }).write(saved)
    const base = await start({ outputDir: root,
      readProjection: async () => { throw new Error('must not read live for a pinned snapshot') } })
    const response = await fetch(`${base}/api/triage?view=no-progress&snapshot=${saved.id}&responsibleQe=${encodeURIComponent(OWNER)}`)
    expect(response.status).toBe(200)
    expect((await response.json()).rows.map((r) => r.issueKey)).toEqual(['BCVE-1'])
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('uses lifecycle generations and progress events, never cosmetic activity or ownership suggestions', async () => {
  const entry = (issueKey) => ({ issueKey, enteredAt: OLD, at: OLD, inTriage: true })
  const historyRow = (key, fields) => row(key, { sourceHistory: [entry(key)], ...fields })
  const rows = [
    historyRow('BCVE-11', { observations: [
      { at: NOW, kind: 'cosmetic', authorKind: 'human' },
      { at: NOW, kind: 'scheduler_fetch' }, { at: NOW, kind: 'teams_delivery' },
      { at: NOW, kind: 'warning_acknowledgement' }, { at: NOW, kind: 'unchanged_model_rerun' },
    ] }),
    historyRow('BCVE-12', { observations: [{ at: NOW, kind: 'qe_progress_comment', authorKind: 'qe' }] }),
    historyRow('BCVE-13', { sourceHistory: [entry('BCVE-13'), { at: NOW, inTriage: false }] }),
    historyRow('BCVE-14', { sourceHistory: [entry('BCVE-14'),
      { at: '2026-10-08T00:00:00Z', inTriage: false },
      { at: '2026-10-20T00:00:00Z', inTriage: true }] }),
    row('BCVE-15', { currentAssignee: null, proposedQePOC: { accountId: OWNER }, processedBy: [{ accountId: OWNER }] }),
    row('BCVE-16', { currentAssignee: { accountId: 'unknown', displayName: 'Unknown' },
      assignmentCommand: { state: 'requested', selectedAccountId: OWNER } }),
    row('BCVE-17', { currentAssignee: { accountId: 'support', displayName: 'Support' } }),
  ]
  const base = await start({ readProjection: async () => projection(rows) })
  const body = await (await fetch(`${base}/api/triage?view=no-progress`)).json()
  expect(body.qeSections.map((g) => [g.groupId, g.count])).toEqual([['unlabelled', 4]])
  const selected = await (await fetch(`${base}/api/triage?view=no-progress&snapshot=${body.snapshot.id}&responsibleQe=unassigned`)).json()
  expect(selected.rows.map((r) => r.issueKey)).toEqual(['BCVE-11', 'BCVE-15', 'BCVE-16', 'BCVE-17'])
  expect(selected.rows[3].currentAssignee.displayName).toBe('Support')
})

it('refuses incomplete publications rather than minting a misleading complete snapshot', async () => {
  const partial = { ...projection(), completeness: { status: 'incomplete', candidatePublishable: false } }
  const base = await start({ readProjection: async () => partial })
  const response = await fetch(`${base}/api/triage?view=no-progress`)
  expect(response.status).toBe(404)
  expect((await response.json()).error).toBe('snapshot_unavailable')
})


it('rejects missing lifecycle evidence and duplicate keys at the public snapshot read', async () => {
  for (const rows of [[row('BCVE-1', { lastMeaningfulProgressAt: null, enteredAt: null })],
    [row('BCVE-1', { inTriage: undefined })], [row(), row()]]) {
    const base = await start({ readProjection: async () => projection(rows) })
    const response = await fetch(`${base}/api/triage?view=no-progress`)
    expect(response.status).toBe(404)
    expect((await response.json()).error).toBe('snapshot_unavailable')
  }
})

it('sorts by elapsed time across timezone offsets, then issue key, and retains the original assignee', async () => {
  let live = projection([
    row('BCVE-22', { sourceHistory: [{ issueKey: 'BCVE-22', inTriage: true, enteredAt: '2026-10-06T19:00:00-05:00' }] }),
    row('BCVE-21', { sourceHistory: [{ issueKey: 'BCVE-21', inTriage: true, enteredAt: '2026-10-07T02:00:00+08:00' }] }),
    row('BCVE-20', { sourceHistory: [{ issueKey: 'BCVE-20', inTriage: true, enteredAt: '2026-10-06T18:00:00Z' }] }),
  ])
  const base = await start({ readProjection: async () => live })
  const body = await (await fetch(`${base}/api/triage?view=no-progress`)).json()
  live = projection([row('BCVE-20', { currentAssignee: { accountId: OTHER, displayName: 'xuyin' } })])
  const pinned = await (await fetch(`${base}/api/triage?view=no-progress&snapshot=${body.snapshot.id}&responsibleQe=${encodeURIComponent(OWNER)}`)).json()
  expect(pinned.rows.map((r) => r.issueKey)).toEqual(['BCVE-20', 'BCVE-21', 'BCVE-22'])
  expect(pinned.rows.every((r) => r.responsibleQe.accountId === OWNER)).toBe(true)
})

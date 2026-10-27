import { mkdtempSync, realpathSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { acquireCandidates } from '../../lib/rca-candidates/acquire.mjs'
const issue = (id, key = `SYN-${id}`) => ({ id, key, fields: { summary: 'Synthetic candidate', status: { name: 'Done' }, resolution: { name: 'Fixed' } } })
const clock = () => '2026-10-26T04:00:00.000Z'
const indexed = async () => ({ status: 'indexed', rejected: [] })
const open = () => mkdtempSync(join(realpathSync(tmpdir()), 'rca-source-'))
const treeBytes = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? treeBytes(join(dir, entry.name)) : [[join(dir, entry.name), readFileSync(join(dir, entry.name), 'utf8')]])
test('multipage acquisition publishes sanitized immutable snapshot then verified replay does not refetch', async () => {
  const root = open(), calls = []
  try {
    const request = async (_config, method, path, body) => {
      calls.push({ method, path, body })
      return body.nextPageToken ? { issues: [issue('2')] } : { issues: [issue('1')], nextPageToken: 'opaque' }
    }
    const input = { captureId: 'first' }
    const result = await acquireCandidates(input, { fixtureRoot: root }, { request, clock, intake: indexed })
    expect(result).toMatchObject({ exitCode: 0, captureStatus: 'complete', intakeStatus: 'indexed', replay: false })
    const snapshot = JSON.parse(readFileSync(join(root, result.snapshot.path)))
    expect(snapshot.items).toHaveLength(2)
    expect(snapshot.coverage.pages.map(page => [page.issueCount, page.terminal])).toEqual([[1, false], [1, true]])
    expect(calls[0].body.fields).not.toContain('customfield_10355')
    const before = treeBytes(join(root, result.capturePath)).filter(([path]) => !path.includes('/intake/'))
    const replay = await acquireCandidates(input, { fixtureRoot: root }, { request: () => { throw new Error('must not refetch') }, clock, intake: indexed })
    expect(replay).toMatchObject({ replay: true, snapshot: result.snapshot })
    expect(treeBytes(join(root, result.capturePath)).filter(([path]) => !path.includes('/intake/'))).toEqual(before)
    await expect(acquireCandidates({ captureId: 'first', from: '2026-10-07', until: '2026-10-25' }, { fixtureRoot: root }, { request, clock, intake: indexed })).rejects.toThrow('CAPTURE_REQUEST_CONFLICT')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
test('index publication failure is visible and replay retries intake without another acquisition', async () => {
  const root = open()
  try {
    const first = await acquireCandidates({ captureId: 'pending' }, { fixtureRoot: root }, {
      request: async () => ({ issues: [issue('1')] }), clock, intake: async () => { throw new Error('private provider detail') } })
    expect(first).toMatchObject({ exitCode: 3, intakeStatus: 'pending', captureStatus: 'complete' })
    expect(JSON.stringify(first)).not.toContain('private provider')
    const replay = await acquireCandidates({ captureId: 'pending' }, { fixtureRoot: root }, { request: () => { throw new Error('refetch') }, clock, intake: indexed })
    expect(replay).toMatchObject({ exitCode: 0, replay: true, intakeStatus: 'indexed', snapshot: first.snapshot })
  } finally { rmSync(root, { recursive: true, force: true }) }
})

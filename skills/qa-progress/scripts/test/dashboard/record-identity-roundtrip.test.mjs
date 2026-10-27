import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { admitApplicationRecords, correctRetainedRecord, listRetainedRecords,
  readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { recordHttpResponse } from '../../lib/dashboard/record-http.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const nul = String.fromCharCode(0)
const high = String.fromCharCode(0xd800)
const low = String.fromCharCode(0xdc00)
const replacement = String.fromCodePoint(0xfffd)
const pairedEmoji = String.fromCodePoint(0x1f642)
const malformedText = [
  ['NUL in middle', `a${nul}b`], ['NUL at end', `a${nul}`],
  ['high surrogate in middle', `a${high}b`], ['high surrogate at end', `a${high}`],
  ['low surrogate in middle', `a${low}b`], ['low surrogate at end', `a${low}`],
  ['repeated high surrogates', `a${high}${high}`],
]
const roots = []
const servers = []

afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise(resolve => server.close(resolve))
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function item(id, key, issueId = key) {
  return { id, key, stream: 'rtt', kind: 'verification', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T04:00:00Z', eventTime: '2026-10-27T01:00:00Z',
    sourceRef: `evidence/${key}.json`, metadata: { issueId } }
}

function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-identity-roundtrip-')))
  roots.push(root)
  return { root, dbPath: join(root, 'metrics.sqlite') }
}

function source(fixture, name, items, id = name) {
  const path = `${name}.json`
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
    observedAt: '2026-10-27T04:00:00Z', items })
  writeFileSync(join(fixture.root, path), bytes)
  return { id, type: 'item-snapshot', path, sha256: sha256(bytes) }
}

function reopenedIds(dbPath) {
  const moduleUrl = new URL('../../lib/dashboard/record-store.mjs', import.meta.url).href
  const script = `import { listRetainedRecords } from ${JSON.stringify(moduleUrl)};` +
    'process.stdout.write(JSON.stringify(listRetainedRecords({dbPath:process.argv[1]}).map(row=>row?.id)))'
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, dbPath], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
  expect(child).toMatchObject({ status: 0, stderr: '' })
  return JSON.parse(child.stdout)
}

async function launch(fixture) {
  const running = await startServer({ root: fixture.root, appDbPath: fixture.dbPath, port: 0 })
  servers.push(running.server)
  return running
}

function post(running, recordId, body) {
  return fetch(`${running.url}/api/records/${encodeURIComponent(recordId)}/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify(body),
  })
}

it('rejects non-round-trippable record and source identities while valid peers reopen exactly', async () => {
  const f = fixture()
  const validIds = [' jira:space ', `jira:${replacement}`, `jira:${pairedEmoji}`]
  const validSourceId = ` source:${replacement}${pairedEmoji} `
  const validSource = source(f, 'valid', validIds.map((id, index) => item(id, `VALID-${index}`)), validSourceId)
  expect(await admitApplicationRecords({ ...f, sources: [validSource] })).toEqual({ accepted: 1, rejected: [] })
  correctRetainedRecord({ ...f, recordId: validIds[0], expectedRevision: 1,
    mutationId: ' exact mutation ', value: 'ai-verify-pass', reason: 'Preserve acknowledged state.' })
  const before = JSON.stringify(listRetainedRecords(f))
  const sources = []
  malformedText.forEach(([, value], index) => {
    sources.push(source(f, `bad-record-${index}`, [item(`jira:${value}`, `BAD-RECORD-${index}`)]))
    sources.push(source(f, `bad-source-${index}`, [item(`jira:safe-${index}`, `BAD-SOURCE-${index}`)],
      `source:${value}`))
  })

  const result = await admitApplicationRecords({ ...f, sources })
  expect(result).toMatchObject({ accepted: 0 })
  expect(result.rejected).toHaveLength(malformedText.length * 2)
  expect(result.rejected.filter(entry => entry.code === 'INVALID_ITEM_ID')).toHaveLength(malformedText.length)
  expect(result.rejected.filter(entry => entry.code === 'INVALID_SOURCE_ID')).toHaveLength(malformedText.length)
  expect(listRetainedRecords(f).map(record => record?.id)).toEqual(expect.arrayContaining(validIds))
  expect(listRetainedRecords(f)).not.toContain(null)
  expect(listRetainedRecords(f).map(record => record.evidence.sourceId)).toEqual([
    validSourceId, validSourceId, validSourceId,
  ])
  expect(JSON.stringify(listRetainedRecords(f))).toBe(before)
  expect(reopenedIds(f.dbPath)).toEqual(expect.arrayContaining(validIds))
})

it('qualifies malformed provider identities without rejecting valid records or changing valid text', async () => {
  const f = fixture()
  const malformed = malformedText.map(([, value], index) =>
    item(`jira:malformed-${index}`, `MALFORMED-${index}`, `provider:${value}`))
  const valid = [replacement, pairedEmoji, ' opaque provider '].map((value, index) =>
    item(`jira:valid-${index}`, `VALID-${index}`, value))
  expect(await admitApplicationRecords({ ...f, sources: [source(f, 'providers', [...malformed, ...valid])] }))
    .toEqual({ accepted: 1, rejected: [] })
  malformed.forEach(row => expect(readRetainedRecord({ ...f, recordId: row.id })).toMatchObject({
    identity: { state: 'qualified', providerId: null }, summary: { excluded: 1 },
  }))
  valid.forEach(row => expect(readRetainedRecord({ ...f, recordId: row.id })).toMatchObject({
    identity: { state: 'resolved', providerId: row.metadata.issueId },
  }))
})

it.each(malformedText)('rejects correction and clear mutation identity with %s', async (_name, bad) => {
  const f = fixture()
  await admitApplicationRecords({ ...f, sources: [source(f, 'mutations', [
    item('jira:correct', 'CORRECT'), item('jira:clear', 'CLEAR'), item(' jira:neighbor ', 'NEIGHBOR'),
  ])] })
  correctRetainedRecord({ ...f, recordId: 'jira:clear', expectedRevision: 1,
    mutationId: 'valid correction', value: 'ai-verify-pass', reason: 'Prepare clear control.' })
  const running = await launch(f)
  const correction = await post(running, 'jira:correct', { action: 'correct', expectedRevision: 1,
    mutationId: `operation:${bad}`, value: 'ai-verify-pass', reason: 'Must not commit.' })
  const clear = await post(running, 'jira:clear', { action: 'clear', expectedRevision: 2,
    mutationId: `clear:${bad}`, reason: 'Must not clear.' })
  expect({ status: correction.status, body: await correction.json() })
    .toEqual({ status: 400, body: { error: 'INVALID_MUTATION_ID' } })
  expect({ status: clear.status, body: await clear.json() })
    .toEqual({ status: 400, body: { error: 'INVALID_MUTATION_ID' } })
  expect(readRetainedRecord({ ...f, recordId: 'jira:correct' })).toMatchObject({ revision: 1, history: [] })
  expect(readRetainedRecord({ ...f, recordId: 'jira:clear' })).toMatchObject({
    revision: 2, effectiveValue: 'ai-verify-pass', history: [{ mutationId: 'valid correction' }],
  })
  expect(readRetainedRecord({ ...f, recordId: ' jira:neighbor ' })).toMatchObject({ revision: 1, history: [] })
})

it.each([['middle', `a${nul}b`], ['terminal', `a${nul}`]])(
  'rejects an encoded %s NUL record route and keeps list and reopen available', async (_name, suffix) => {
  const f = fixture()
  await admitApplicationRecords({ ...f, sources: [source(f, 'route', [item('jira:normal', 'NORMAL')])] })
  const running = await launch(f)
  const badId = `jira:${suffix}`
  const read = await fetch(`${running.url}/api/records/${encodeURIComponent(badId)}`)
  const write = await post(running, badId, { action: 'correct', expectedRevision: 1,
    mutationId: 'valid route mutation', value: 'ai-verify-pass', reason: 'Must not commit.' })
  expect({ status: read.status, body: await read.json() })
    .toEqual({ status: 400, body: { error: 'INVALID_RECORD_ID' } })
  expect({ status: write.status, body: await write.json() })
    .toEqual({ status: 400, body: { error: 'INVALID_RECORD_ID' } })
  expect((await (await fetch(`${running.url}/api/records`)).json()).records).toMatchObject([
    { id: 'jira:normal', revision: 1, history: [] },
  ])
  expect(reopenedIds(f.dbPath)).toEqual(['jira:normal'])
})

it.each([['terminal high', high], ['terminal low', low], ['middle high', `${high}x`],
  ['middle low', `${low}x`]])('direct read rejects %s without aliasing the valid U+FFFD peer',
  async (_name, invalid) => {
    const f = fixture()
    const peerId = `jira:${replacement}`
    await admitApplicationRecords({ ...f, sources: [source(f, 'read-target', [item(peerId, 'PEER')])] })
    const before = JSON.stringify(readRetainedRecord({ ...f, recordId: peerId }))
    expect(await recordHttpResponse({ method: 'GET', headers: {} },
      { pathname: `/api/records/jira:${invalid}` }, { appDbPath: f.dbPath, authority: '127.0.0.1:1' }))
      .toEqual({ status: 400, body: { error: 'INVALID_RECORD_ID' } })
    expect(() => readRetainedRecord({ ...f, recordId: `jira:${invalid}` })).toThrowError(
      expect.objectContaining({ code: 'INVALID_RECORD_ID' }))
    expect(() => correctRetainedRecord({ ...f, recordId: `jira:${invalid}`, expectedRevision: 1,
      mutationId: 'valid target mutation', value: 'ai-verify-pass', reason: 'Must not alias peer.' })).toThrowError(
      expect.objectContaining({ code: 'INVALID_RECORD_ID' }))
    expect(JSON.stringify(readRetainedRecord({ ...f, recordId: peerId }))).toBe(before)
    expect(reopenedIds(f.dbPath)).toEqual([peerId])
  })

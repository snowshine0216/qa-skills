import { mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { candidateRequest } from '../../lib/rca-candidates/request.mjs'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const entry = resolve(import.meta.dirname, '../../rca-candidates.mjs')
function json(root, path, value) {
  const bytes = JSON.stringify(value)
  writeFileSync(join(root, path), bytes)
  return { path, sha256: hash(bytes) }
}
function capture(root, captureId, id, previous, seed) {
  const input = { captureId, ...(previous ? { priorSnapshot: previous } : {}), ...(seed ? { intakeManifest: seed } : {}) }
  const request = json(root, `${captureId}-request.json`, input)
  const source = json(root, `${captureId}-package.json`, { schema: 'qa-progress-source-package/v1', search: [{
    jql: candidateRequest(input).definition.query, pages: [{ token: null, response: { issues: [{ id,
      key: captureId === 'a-returned' ? 'MOVED-3' : `SYN-${id}`, fields: { summary: 'Synthetic index candidate' } }] } }] }] })
  const run = spawnSync(process.execPath, [entry, '--input', join(root, request.path), '--fixture-root', root,
    '--source-package', join(root, source.path)], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(run.stderr).not.toContain('Error:')
  expect(run.status).toBe(0)
  return JSON.parse(run.stdout)
}
// Three captures + replay, with the spawn-budget gate's 5s setup headroom.
test('external acquisition A→B→A and replay update stable shared index, retain registered sources and source hashes', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'rca-index-'))
  try {
    const { queryIndex } = await import('../../lib/dashboard/query.mjs')
    const seedSnapshot = json(root, 'seed.json', { schema: 'qa-progress-review-items/v1', observedAt: '2026-10-01T00:00:00Z', sourceRef: 'seed.json', items: [] })
    const seed = json(root, 'seed-manifest.json', { schema: 'qa-progress-dashboard-intake/v1', sources: [{ id: 'existing-source', type: 'item-snapshot', ...seedSnapshot }] })
    const a = capture(root, 'a-first', '1', null, seed)
    const b = capture(root, 'b-second', '2', a.snapshot)
    const returned = capture(root, 'a-returned', '1', b.snapshot)
    const query = queryIndex({ dbPath: returned.dbPath, stream: 'rca' })
    expect(query.sources).toHaveLength(4)
    expect(query.sources.some(source => source.id === 'existing-source')).toBe(true)
    expect(query.items.find(item => item.metadata.issueId === '1')).toMatchObject({ key: 'MOVED-3',
      eventTime: null, outcome: null, metadata: { currentMembership: true, stage: 'unrecorded', aliases: ['MOVED-3', 'SYN-1'] } })
    expect(query.items.find(item => item.metadata.issueId === '2').metadata.currentMembership).toBe(false)
    expect(query.items.find(item => item.metadata.issueId === '1').revisions).toHaveLength(3)
    const replay = spawnSync(process.execPath, [entry, '--input', join(root, 'a-returned-request.json'), '--fixture-root', root], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(replay.status).toBe(0)
    expect(JSON.parse(replay.stdout)).toMatchObject({ replay: true, snapshot: returned.snapshot, dbPath: returned.dbPath })
    expect(queryIndex({ dbPath: returned.dbPath }).sources).toHaveLength(4)
    for (const result of [a, b, returned]) expect(hash(readFileSync(join(root, result.snapshot.path)))).toBe(result.snapshot.sha256)
    const snapshot = JSON.parse(readFileSync(join(root, returned.snapshot.path)))
    expect(snapshot.stageTotals.posted).toBeNull()
    expect(query.items.every(item => item.metadata.stage === 'unrecorded')).toBe(true)
  } finally { rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS * 4 + 5000)
test('shared registry survives a real index publication failure and capture replay recovers without acquisition', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'rca-recovery-'))
  try {
    const { acquireCandidates } = await import('../../lib/rca-candidates/acquire.mjs')
    const { appendIntake, reviewPaths } = await import('../../lib/dashboard/registry.mjs')
    const { queryIndex } = await import('../../lib/dashboard/query.mjs')
    const request = id => async () => ({ issues: [{ id, key: `SYN-${id}`, fields: { summary: 'Synthetic candidate' } }] })
    const first = await acquireCandidates({ captureId: 'first' }, { fixtureRoot: root }, {
      request: request('1'), clock: () => '2026-10-26T01:00:00Z' })
    const pending = await acquireCandidates({ captureId: 'next', priorSnapshot: first.snapshot }, { fixtureRoot: root }, {
      request: request('2'), clock: () => '2026-10-26T02:00:00Z',
      intake: args => appendIntake({ ...args, fault: () => { throw new Error('injected publication failure') } }) })
    expect(pending).toMatchObject({ captureStatus: 'complete', intakeStatus: 'pending', exitCode: 3 })
    const paths = reviewPaths(root)
    expect(JSON.parse(readFileSync(paths.registryPath)).sources).toHaveLength(2)
    expect(queryIndex({ dbPath: paths.dbPath }).sources).toHaveLength(1)
    const recovered = await acquireCandidates({ captureId: 'next', priorSnapshot: first.snapshot }, { fixtureRoot: root }, {
      request: () => { throw new Error('must not refetch') } })
    expect(recovered).toMatchObject({ replay: true, intakeStatus: 'indexed', snapshot: pending.snapshot })
    expect(queryIndex({ dbPath: paths.dbPath }).sources).toHaveLength(2)
    expect(hash(readFileSync(join(root, pending.snapshot.path)))).toBe(pending.snapshot.sha256)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

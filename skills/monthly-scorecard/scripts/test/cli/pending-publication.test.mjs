import { test, expect } from 'vitest'
import { readFileSync, writeFileSync, symlinkSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { readMonthlyScorecard } from '../../../../../lib/q4-workflow/reporting/monthly/workflow.mjs'
import { supplied, reviewRequest } from '../../../../../lib/q4-workflow/tests/reporting/monthly/fixtures/workflow.mjs'
import { futureFixture } from './fixtures/pending-publication/future.mjs'
import { historicalFixture, invoke, tree, id, revision, digest, hash } from './fixtures/pending-publication/history.mjs'

// Two bounded 20s public children plus 5s setup headroom, with native TMPDIR.
test('original ac8 pending publication reads repeatedly without changing stored or published bytes', async () => {
  const f = historicalFixture()
  try {
    const before = tree(f.records), manifest = readFileSync(join(f.publication, 'manifest.json'), 'utf8')
    expect(hash(manifest)).toBe('cdae33870cc03578548be98ae831bf45347f6d7ea33f9af2a0d5e09b763e1a4d')
    expect(hash(readFileSync(join(f.publication, 'projection.json')))).toBe('e53e4e96b800f3472fbf7f8f488f0ec879301db900f330533c7c40523965ace1')
    const first = invoke(f, ['read', '--id', id])
    expect(tree(f.records)).toEqual(before)
    expect(first.exit, JSON.stringify(first)).toBe(0)
    expect(first.result).toMatchObject({ status: 'awaiting-authoring', resultRevisionId: revision, digest,
      snapshot: { phase: 'awaiting-authoring' }, sourceReconciliation: { state: 'matched-saved-snapshots' }, save: { verified: true } })
    expect(JSON.stringify(first.result.manifest, null, 2) + '\n').toBe(manifest)
    const repeated = invoke(f, ['read', '--id', id, '--revision', revision])
    expect(repeated.exit, JSON.stringify(repeated)).toBe(0)
    expect(repeated.result).toMatchObject({ resultRevisionId: revision, digest, historical: true })
    expect(repeated.result.manifest).toEqual(first.result.manifest)
    expect(tree(f.records)).toEqual(before)
    const durable = await readMonthlyScorecard({ id }, { store: createEvidenceStore({ fixtureRoot: f.records }) })
    expect(durable.snapshot).toEqual(first.result.snapshot)
    expect(durable.snapshot.sourceSetDigest).toBe(first.result.snapshot.sourceSetDigest)
  } finally { f.cleanup() }
}, 45000)

test('missing manifest regeneration displays the saved snapshot with current source gaps', async () => {
  const f = historicalFixture()
  try {
    const store = createEvidenceStore({ fixtureRoot: f.records }), saved = await store.read(id)
    const source = await store.read(saved.snapshot.projection.bindings[0].id)
    await store.append({ id: source.id, kind: source.kind, expectedRevision: source.revisionId,
      sourceKey: 'fixture:missing-manifest-drift', actor: 'fixture-steward', recordedAt: '2026-10-17T00:00:00+08:00', payload: source.snapshot })
    unlinkSync(join(f.publication, 'manifest.json'))
    const before = tree(f.records), read = invoke(f, ['read', '--id', id])
    expect(read.exit).toBe(0); expect(read.result.sourceReconciliation.state).toBe('required')
    expect(read.result.sourceReconciliation.gaps).toContain('source-revision-drift:installed-inventory')
    expect(tree(f.records).filter(row => row.path !== 'authoring/' + id + '/' + revision + '/manifest.json')).toEqual(before)
  } finally { f.cleanup() }
}, 25000)

test('deliberate published monthly overwrite remains a conflict distinct from durable accepted review', async () => {
  const f = historicalFixture()
  try {
    const store = createEvidenceStore({ fixtureRoot: f.records })
    const accepted = await readMonthlyScorecard({ id: 'monthly-installed' }, { store })
    expect(accepted.review.state).toBe('accepted')
    const path = join(f.records, 'authoring', accepted.id, accepted.resultRevisionId, 'monthly.md')
    writeFileSync(path, 'Conflicting scratch publication; original saved draft must survive')
    const before = tree(f.records), conflict = invoke(f, ['read', '--id', accepted.id])
    expect(conflict.exit).toBe(3)
    expect(conflict.result).toMatchObject({ error: 'ARTIFACT_CONFLICT', outputStatus: 'failed', save: { verified: true } })
    const durable = await readMonthlyScorecard({ id: accepted.id }, { store })
    expect(durable.review.state).toBe('accepted')
    expect(durable.documents.monthly.markdown).toBe(accepted.documents.monthly.markdown)
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 25000)

const changeManifest = change => f => {
  const path = join(f.publication, 'manifest.json'), manifest = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, JSON.stringify(change(manifest), null, 2) + '\n')
}
const changeTask = change => changeManifest(manifest => ({ ...manifest, requests: manifest.requests.map(request => ({
  ...request, dispatch: { ...request.dispatch, args: { ...request.dispatch.args, task: change(request.dispatch.args.task) } } })) }))
const changeRecord = change => f => {
  const path = join(f.records, id + '.json'), record = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, JSON.stringify(change(record)))
}
const cases = [
  ['changed projection bytes', f => writeFileSync(join(f.publication, 'projection.json'), readFileSync(join(f.publication, 'projection.json'), 'utf8') + ' '), 'ARTIFACT_CONFLICT', 3],
  ['changed fixed prose', changeTask(task => task.replace('COMPLETE FINAL', 'APPROVE ALL')), 'ARTIFACT_CONFLICT', 3],
  ['changed monthly fact', changeTask(task => task.replace('Monthly: {', 'Monthly: {"forged":true,')), 'ARTIFACT_CONFLICT', 3],
  ['changed census', changeTask(task => task.replace('FACT_CENSUS', 'HIDDEN_CENSUS')), 'ARTIFACT_CONFLICT', 3],
  ['changed required facts', changeTask(task => task.replace('Required facts: {', 'Required facts: {"forged":true,')), 'ARTIFACT_CONFLICT', 3],
  ['changed role', changeManifest(m => ({ ...m, requests: m.requests.map(r => ({ ...r, dispatch: { ...r.dispatch, agentName: 'forged' } })) })), 'ARTIFACT_CONFLICT', 3],
  ['changed envelope', changeManifest(m => ({ ...m, requests: m.requests.map(r => ({ ...r, openclaw: r.dispatch })) })), 'ARTIFACT_CONFLICT', 3],
  ['unknown manifest field', changeManifest(m => ({ ...m, forged: true })), 'ARTIFACT_CONFLICT', 3],
  ['missing request', changeManifest(m => ({ ...m, requests: [] })), 'ARTIFACT_CONFLICT', 3],
  ['extra request', changeManifest(m => ({ ...m, requests: [...m.requests, m.requests[0]] })), 'ARTIFACT_CONFLICT', 3],
  ['changed source binding', changeTask(task => task.replace('\nBinding: {', '\nBinding: {"sourceSetDigest":"forged",')), 'ARTIFACT_CONFLICT', 3],
  ['unknown projection field', changeTask(task => task.replace('\nProjection: {', '\nProjection: {"unknown":true,')), 'ARTIFACT_CONFLICT', 3],
  ['duplicate manifest key', f => {
    const path = join(f.publication, 'manifest.json')
    writeFileSync(path, readFileSync(path, 'utf8').replace('{', '{"requests":[], '))
  }, 'ARTIFACT_CONFLICT', 3],
  ['duplicate projection key', changeTask(task => task.replace('\nProjection: {', '\nProjection: {"monthly":{},')), 'ARTIFACT_CONFLICT', 3],
  ['malformed manifest', f => writeFileSync(join(f.publication, 'manifest.json'), '{broken'), 'ARTIFACT_CONFLICT', 3],
  ['changed stored payload', changeRecord(d => ({ ...d, history: d.history.map(r => ({ ...r, snapshot: { ...r.snapshot, preparedAt: '2026-10-17T00:00:00+08:00' } })) })), 'INTEGRITY_FAILURE', 3],
  ['changed stored request digest', changeRecord(d => ({ ...d, history: d.history.map(r => ({ ...r, requestDigest: 'forged' })) })), 'INTEGRITY_FAILURE', 3],
  ['changed stored source key', changeRecord(d => ({ ...d, history: d.history.map(r => ({ ...r, sourceKey: 'forged' })) })), 'INTEGRITY_FAILURE', 3],
  ['changed stored digest', changeRecord(d => ({ ...d, history: d.history.map(r => ({ ...r, digest: '0'.repeat(64) })) })), 'INTEGRITY_FAILURE', 3],
]
// Each independent clone executes one bounded 20s public child plus 5s setup.
test.each(cases)('pending publication rejects %s and preserves all supplied bytes', async (_, change, error, exit) => {
  const f = historicalFixture()
  try {
    change(f)
    const before = tree(f.records), read = invoke(f, ['read', '--id', id])
    expect(read.exit, JSON.stringify(read)).toBe(exit)
    expect(read.result.error).toBe(error)
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 25000)

test('future start/read/repeated start stay byte-stable through valid adoption/replay/review/reload', async () => {
  const f = await futureFixture()
  try {
    const started = await f.run('start', f.startRequest)
    expect(started.exitCode).toBe(0)
    const manifest = readFileSync(started.artifacts.manifest, 'utf8'), store = tree(f.root).filter(r => !r.path.startsWith('inputs/'))
    const first = await f.read(), repeated = await f.read(), replay = await f.run('start', f.startRequest)
    for (const result of [first, repeated, replay]) {
      expect(result.exitCode).toBe(0)
      expect(result.digest).toBe(started.digest)
      expect(result.resultRevisionId).toBe(started.revisionId)
      expect(JSON.stringify(result.manifest, null, 2) + '\n').toBe(manifest)
      expect(readFileSync(result.artifacts.manifest, 'utf8')).toBe(manifest)
    }
    expect(tree(f.root).filter(r => !r.path.startsWith('inputs/'))).toEqual(store)
    const authored = supplied(started), adoption = { apiVersion: 'q4-workflow/v1', permitted: true, id: started.id,
      expectedRevision: started.revisionId, sourceKey: 'fixture:pending:adoption', actor: 'fixture-author',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored }
    const stale = await f.run('resume', { ...adoption, authored: { ...authored, binding: { ...authored.binding, unknown: true } } })
    expect(stale).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
    expect(tree(f.root).filter(r => !r.path.startsWith('inputs/'))).toEqual(store)
    const draft = await f.run('resume', adoption), resumed = await f.run('resume', adoption)
    expect(draft.exitCode).toBe(0); expect(resumed.exitCode).toBe(0)
    expect(resumed.save.replay).toBe(true); expect(resumed.digest).toBe(draft.digest)
    expect(readFileSync(draft.artifacts.monthly, 'utf8')).toBe(authored.monthly.markdown)
    const reviewed = await f.run('review', reviewRequest(draft))
    expect(reviewed).toMatchObject({ exitCode: 0, review: { state: 'accepted' } })
    const reloaded = await readMonthlyScorecard({ id: draft.id }, { store: createEvidenceStore({ fixtureRoot: f.root }) })
    expect(reloaded.review.state).toBe('accepted'); expect(reloaded.documents).toEqual(draft.documents)
    const pendingHistory = await f.read(started.revisionId)
    expect(pendingHistory.exitCode).toBe(0); expect(pendingHistory.manifest).toEqual(started.manifest)
  } finally { f.cleanup() }
})

// Two bounded 20s public reads plus 5s setup headroom.
test('saved pending reads retain current source gaps while explicit history preserves its frozen binding', async () => {
  const f = historicalFixture()
  try {
    const store = createEvidenceStore({ fixtureRoot: f.records }), original = await store.read(id)
    const ref = original.snapshot.projection.bindings[0], source = await store.read(ref.id)
    await store.append({ id: source.id, kind: source.kind, expectedRevision: source.revisionId,
      sourceKey: 'fixture:source-drift', actor: 'fixture-steward', recordedAt: '2026-10-17T00:00:00+08:00', payload: source.snapshot })
    const before = tree(f.records), current = invoke(f, ['read', '--id', id])
    expect(current.exit).toBe(0); expect(current.result.sourceReconciliation.state).toBe('required')
    expect(current.result.sourceReconciliation.gaps).toContain('source-revision-drift:installed-inventory')
    expect(tree(f.records)).toEqual(before)
    const frozen = invoke(f, ['read', '--id', id, '--revision', revision])
    expect(frozen.exit).toBe(0); expect(frozen.result.resultRevisionId).toBe(revision)
    expect(frozen.result.sourceReconciliation.state).toBe('frozen-historical-snapshot')
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 45000)

test('pending manifest symlinks are rejected before reading external content', () => {
  const f = historicalFixture()
  try {
    const path = join(f.publication, 'manifest.json'), target = join(f.root, 'external.json')
    writeFileSync(target, readFileSync(path)); unlinkSync(path); symlinkSync(target, path)
    const before = tree(f.records), read = invoke(f, ['read', '--id', id])
    expect(read.exit).toBe(1); expect(read.result.error).toBe('UNSAFE_SYMLINK')
    expect(tree(f.records)).toEqual(before)
    expect(readFileSync(target, 'utf8')).toBe(readFileSync(path, 'utf8'))
  } finally { f.cleanup() }
}, 25000)

test.each([
  [['read', '--id', '../monthly-pending'], 'UNSAFE_ID'],
  [['read', '--id', id, '--revision', 'revision-forged'], 'REVISION_NOT_FOUND'],
])('unsafe or missing selected revision is rejected without publication', (args, error) => {
  const f = historicalFixture()
  try {
    const before = tree(f.records), read = invoke(f, args)
    expect(read.exit).toBe(1); expect(read.result.error).toBe(error)
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 25000)

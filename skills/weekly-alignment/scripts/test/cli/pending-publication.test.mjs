import { test, expect } from 'vitest'
import { readFileSync, writeFileSync, symlinkSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { historicalFixture, futureFixture, invoke, tree, id, revision, digest } from './fixtures/pending-publication/workflow.mjs'
import { ac8Root, currentContract, expectPendingPublication } from './fixtures/pending-publication/current-contract.mjs'
import { authored } from '../../../../../lib/q4-workflow/tests/reporting/shared/fixtures/source-bundle.mjs'
import { reviewRequest } from '../../../../../lib/q4-workflow/tests/reporting/shared/fixtures/draft.mjs'
import { readWeeklyAlignment } from '../../../../../lib/q4-workflow/reporting/weekly/workflow.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { authoringManifest } from '../../../../../lib/q4-workflow/reporting/shared/authoring.mjs'

// Four bounded 20s public children plus 5s setup headroom.
test('unchanged ac8 weekly pending publication supports repeat read, selected revision and start replay byte-exact', () => {
  const f = historicalFixture()
  try {
    const before = tree(f.records), bytes = readFileSync(join(f.publication, 'manifest.json'), 'utf8')
    expect(digestBytes(bytes)).toBe('fd912e644fff429c938d8398910d166f287c8325236ddc56cc75a9525a42a77b')
    const first = invoke(f, ['read', '--id', id])
    expect(tree(f.records)).toEqual(before)
    expect(first.exit, JSON.stringify(first)).toBe(0)
    expect(first.result).toMatchObject({ resultRevisionId: revision, digest, snapshot: { phase: 'awaiting-authoring',
      materialChanges: { reviewTargetMinutes: 10 } }, save: { verified: true } })
    expect(digestBytes(readFileSync(first.result.artifacts.context))).toBe('cd127d676c7ee650ccf142e5308558970108a262d50836e1c1df8e6d62634534')
    for (const args of [['read', '--id', id], ['read', '--id', id, '--revision', revision], ['start', '--input', f.input]]) {
      const result = invoke(f, args)
      expect(result.exit, JSON.stringify(result)).toBe(0)
      expect(result.result.resultRevisionId).toBe(revision)
      expect(result.result.digest).toBe(digest)
      expect(JSON.stringify(result.result.manifest, null, 2) + '\n').toBe(bytes)
    }
    expect(JSON.stringify(first.result.manifest, null, 2) + '\n').toBe(bytes)
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 85000)

test('current weekly START retains retirement metadata and its own bytes through read/replay/adopt/review/history', async () => {
  const immutable = tree(ac8Root), contract = currentContract(), f = await futureFixture()
  try {
    const started = await f.run('start', f.startRequest)
    expect(started).toMatchObject({ exitCode: 0,
      snapshot: { materialChanges: { reviewTargetMinutes: 10, proofWaiver: false } } })
    expect(started.snapshot.projection).toEqual(contract.projection)
    expect(started.snapshot.materialChanges).toEqual(contract.historical.materialChanges)
    expect(contract.historical.projection.protocolCoverage.prevention).toEqual({ state: 'owning-contract-required',
      authority: 'Customer Defect Trends',
      limitation: 'Sole approver, one active trial, verification/adoption/exposure/recurrence/maturity remain owning obligations' })
    const identity = { revisionId: started.revisionId, digest: started.digest }
    expect(identity.revisionId).toMatch(/^revision-[a-f0-9]{64}$/); expect(identity.revisionId).not.toBe(revision)
    expect(identity.digest).toMatch(/^[a-f0-9]{64}$/); expect(identity.digest).not.toBe(digest)
    const pending = await f.store.read(id)
    expect(pending).toMatchObject({ ...identity, snapshot: started.snapshot })
    const bytes = readFileSync(started.artifacts.manifest, 'utf8'), before = tree(f.root).filter(r => !r.path.startsWith('inputs/'))
    const context = readFileSync(started.artifacts.context, 'utf8')
    expectPendingPublication(started, identity, bytes, context)
    for (const read of [await f.read(), await f.read(identity.revisionId), await f.run('start', f.startRequest)]) {
      expectPendingPublication(read, identity, bytes, context)
    }
    expect(tree(f.root).filter(r => !r.path.startsWith('inputs/'))).toEqual(before)
    const supplied = authored(started), adoption = { apiVersion: 'q4-workflow/v1', permitted: true, id,
      expectedRevision: identity.revisionId, sourceKey: 'fixture:weekly:pending-adopt', actor: 'fixture-steward',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: supplied }
    const draft = await f.run('resume', adoption), replay = await f.run('resume', adoption)
    expect(draft.exitCode).toBe(0); expect(replay).toMatchObject({ exitCode: 0, digest: draft.digest, save: { replay: true } })
    expect(readFileSync(draft.artifacts.weekly, 'utf8')).toBe(supplied.weekly.markdown)
    const review = await f.run('review', reviewRequest(draft)), reload = await f.read()
    expect(review.review.state).toBe('accepted'); expect(reload.review.state).toBe('accepted')
    const history = await f.read(identity.revisionId)
    expect(history).toMatchObject({ exitCode: 0, historical: true, resultRevisionId: identity.revisionId, digest: identity.digest })
    expectPendingPublication(history, identity, bytes, context)
    expect((await f.store.read(id)).history[0]).toEqual(pending.history[0])
  } finally { f.cleanup(); expect(tree(ac8Root)).toEqual(immutable) }
})

// One bounded 20s public child plus 5s setup headroom.
test('literal old valid weekly pending snapshot can resume into a new draft without rewriting its publication', async () => {
  const f = historicalFixture()
  try {
    const store = createEvidenceStore({ fixtureRoot: f.records }), old = await readWeeklyAlignment({ id }, { store })
    const manifest = readFileSync(join(f.publication, 'manifest.json'), 'utf8')
    const retained = (await store.read(id)).history[0], publication = tree(f.publication)
    const supplied = authored({ ...old, manifest: authoringManifest(old.snapshot) })
    const resumed = invoke(f, ['resume'], { apiVersion: 'q4-workflow/v1', permitted: true, id, expectedRevision: revision,
      sourceKey: 'fixture:old-weekly:adopt', actor: 'fixture-steward', adoptedAt: '2026-10-16T16:07:00+08:00', authored: supplied })
    expect(resumed.exit, JSON.stringify(resumed)).toBe(0)
    expect(resumed.result.snapshot.phase).toBe('draft')
    expect(resumed.result.documents.weekly.markdown).toBe(supplied.weekly.markdown)
    expect(readFileSync(join(f.publication, 'manifest.json'), 'utf8')).toBe(manifest)
    expect((await store.read(id)).history[0].revisionId).toBe(revision)
    expect((await store.read(id)).history[0]).toEqual(retained)
    expect(tree(f.publication)).toEqual(publication)
  } finally { f.cleanup() }
}, 25000)

const changeManifest = change => f => {
  const path = join(f.publication, 'manifest.json'), value = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, JSON.stringify(change(value), null, 2) + '\n')
}
const changeTask = change => changeManifest(m => ({ ...m, requests: m.requests.map(r => ({ ...r,
  dispatch: { ...r.dispatch, args: { ...r.dispatch.args, task: change(r.dispatch.args.task) } } })) }))
const changeRecord = change => f => {
  const path = join(f.records, id + '.json'), value = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, JSON.stringify(change(value)))
}
const reorderProjection = task => {
  const separator = '\nProjection: ', offset = task.lastIndexOf(separator)
  const projection = JSON.parse(task.slice(offset + separator.length))
  return task.slice(0, offset) + separator + JSON.stringify({ ...projection, goals: projection.goals.toReversed() })
}
const cases = [
  ['projection bytes', f => writeFileSync(join(f.publication, 'projection.json'), readFileSync(join(f.publication, 'projection.json'), 'utf8') + ' '), 'ARTIFACT_CONFLICT', 3],
  ['fixed task prose', changeTask(t => t.replace('paired FINAL', 'forged FINAL')), 'ARTIFACT_CONFLICT', 3],
  ['census', changeTask(t => t.replace('"censusRows"', '"hiddenRows"')), 'ARTIFACT_CONFLICT', 3],
  ['required facts', changeTask(t => t.replace('Required visible fact rows and links: {', 'Required visible fact rows and links: {"forged":true,')), 'ARTIFACT_CONFLICT', 3],
  ['role', changeManifest(m => ({ ...m, requests: m.requests.map(r => ({ ...r, dispatch: { ...r.dispatch, agentName: 'forged' } })) })), 'ARTIFACT_CONFLICT', 3],
  ['envelope', changeManifest(m => ({ ...m, requests: m.requests.map(r => ({ ...r, openclaw: r.dispatch })) })), 'ARTIFACT_CONFLICT', 3],
  ['unknown schema', changeManifest(m => ({ ...m, schema: 'forged/v1' })), 'ARTIFACT_CONFLICT', 3],
  ['unknown field', changeManifest(m => ({ ...m, unknown: true })), 'ARTIFACT_CONFLICT', 3],
  ['missing request', changeManifest(m => ({ ...m, requests: [] })), 'ARTIFACT_CONFLICT', 3],
  ['source binding', changeTask(t => t.replace('\nBinding: {', '\nBinding: {"sourceSetDigest":"forged",')), 'ARTIFACT_CONFLICT', 3],
  ['unknown projection field', changeTask(t => t.replace('\nProjection: {', '\nProjection: {"unknown":true,')), 'ARTIFACT_CONFLICT', 3],
  ['projection array order', changeTask(reorderProjection), 'ARTIFACT_CONFLICT', 3],
  ['duplicate manifest key', f => { const p = join(f.publication, 'manifest.json'); writeFileSync(p, readFileSync(p, 'utf8').replace('{', '{"requests":[], ')) }, 'ARTIFACT_CONFLICT', 3],
  ['duplicate binding key', changeTask(t => t.replace('\nBinding: {', '\nBinding: {"sourceSetDigest":"forged",')), 'ARTIFACT_CONFLICT', 3],
  ['malformed JSON', f => writeFileSync(join(f.publication, 'manifest.json'), '{bad'), 'ARTIFACT_CONFLICT', 3],
  ['stored payload', changeRecord(d => ({ ...d, history: d.history.map(r => ({ ...r, snapshot: { ...r.snapshot, asOf: '2026-10-17T00:00:00+08:00' } })) })), 'INTEGRITY_FAILURE', 3],
  ['stored source key', changeRecord(d => ({ ...d, history: d.history.map(r => ({ ...r, sourceKey: 'forged' })) })), 'INTEGRITY_FAILURE', 3],
  ['stored digest', changeRecord(d => ({ ...d, history: d.history.map(r => ({ ...r, digest: '0'.repeat(64) })) })), 'INTEGRITY_FAILURE', 3],
]
test.each(cases)('weekly pending tampered %s is rejected without modifying any supplied byte', (_, change, error, exit) => {
  const f = historicalFixture()
  try {
    change(f)
    const before = tree(f.records), read = invoke(f, ['read', '--id', id])
    expect(read.exit, JSON.stringify(read)).toBe(exit); expect(read.result.error).toBe(error)
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 25000)

test('weekly pending artifact links remain rejected before external bytes can be used', () => {
  const f = historicalFixture()
  try {
    const path = join(f.publication, 'manifest.json'), outside = join(f.root, 'external.json')
    writeFileSync(outside, readFileSync(path)); unlinkSync(path); symlinkSync(outside, path)
    const before = tree(f.records), read = invoke(f, ['read', '--id', id])
    expect(read.exit).toBe(1); expect(read.result.error).toBe('UNSAFE_SYMLINK')
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 25000)
test('weekly unsafe id cannot publish outside its selected record path', () => {
  const f = historicalFixture()
  try {
    const before = tree(f.records), read = invoke(f, ['read', '--id', '../weekly-fixture'])
    expect(read.exit).toBe(1); expect(read.result.error).toBe('UNSAFE_ID')
    expect(tree(f.records)).toEqual(before)
  } finally { f.cleanup() }
}, 25000)

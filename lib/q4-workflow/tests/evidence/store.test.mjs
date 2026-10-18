import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, mkdirSync, symlinkSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../evidence/store.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const root = () => { const path = mkdtempSync(join(realpathSync(tmpdir()), 'q4-store-')); roots.push(path); return path }
const request = () => ({ id: 'work-case', kind: 'fc-work', expectedRevision: null, sourceKey: 'supplied:1',
  payload: { state: 'unknown', reason: 'Not measured' }, actor: 'operator', recordedAt: '2026-10-12T10:00:00+08:00' })

test('source replay returns exact persisted revision without appending and changed payload conflicts', async () => {
  const store = createEvidenceStore({ fixtureRoot: root() })
  const saved = await store.append(request())
  const replay = await store.append(request())
  expect(replay.receipt).toMatchObject({ replay: true, revisionId: saved.revisionId, digest: saved.digest })
  expect((await store.read('work-case')).history).toHaveLength(1)
  await expect(store.append({ ...request(), payload: { state: 'known', value: 0 } })).rejects.toThrow('SOURCE_CONFLICT')
})

test('stale append cannot replace prior history', async () => {
  const store = createEvidenceStore({ fixtureRoot: root() })
  const saved = await store.append(request())
  await expect(store.append({ ...request(), sourceKey: 'other', payload: { state: 'known', value: 1 } })).rejects.toThrow('STALE_REVISION')
  expect((await store.read('work-case')).digest).toBe(saved.digest)
})

test.each(['beforeCommit', 'readback'])('fault at %s preserves last readable revision', async faultPoint => {
  const path = root()
  const store = createEvidenceStore({ fixtureRoot: path })
  const saved = await store.append(request())
  const failing = createEvidenceStore({ fixtureRoot: path, fault: stage => {
    if (stage === faultPoint) throw new Error('Injected write failure')
  } })
  await expect(failing.append({ ...request(), sourceKey: 'second', expectedRevision: saved.revisionId,
    payload: { state: 'known', value: 0 } })).rejects.toThrow('Injected write failure')
  expect((await store.read('work-case')).revisionId).toBe(saved.revisionId)
})

test('unsafe IDs, escaping symlinks, managed roots and unsupported schemas are rejected', async () => {
  const path = root(), outside = root()
  const store = createEvidenceStore({ fixtureRoot: path })
  await expect(store.append({ ...request(), id: '../escape' })).rejects.toThrow('UNSAFE')
  await expect(store.append({ ...request(), schema: 'q4-workflow-evidence/v2' })).rejects.toThrow('SCHEMA')
  symlinkSync(outside, join(path, 'linked'))
  expect(() => createEvidenceStore({ fixtureRoot: join(path, 'linked', 'records') })).toThrow('SYMLINK')
  expect(() => createEvidenceStore({ mainRoot: '/Users/xuyin/.codex/worktrees/test/qa-skills' })).toThrow('MANAGED')
})

test('credential/restricted input is never retained and modified snapshot bytes fail integrity', async () => {
  const path = root(), store = createEvidenceStore({ fixtureRoot: path })
  await expect(store.append({ ...request(), payload: { token: 'synthetic-secret' } })).rejects.toThrow('UNSAFE_CONTENT')
  await expect(store.append({ ...request(), payload: { restricted: true, content: 'raw data' } })).rejects.toThrow('UNSAFE_CONTENT')
  await store.append(request())
  const file = join(path, 'work-case.json'), document = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...document, history: document.history.map(item => ({ ...item, snapshot: { altered: true } })) }))
  await expect(store.read('work-case')).rejects.toThrow('INTEGRITY')
})

test('source identity cannot be reused to inflate another aggregate and unsafe envelopes are refused', async () => {
  const store = createEvidenceStore({ fixtureRoot: root() })
  await store.append(request())
  await expect(store.append({ ...request(), id: 'work-duplicate' })).rejects.toThrow('IDENTITY_CONFLICT')
  await expect(store.append({ ...request(), id: 'work-other', sourceKey: 'password=synthetic-secret' })).rejects.toThrow('UNSAFE_CONTENT')
})

test('read verifies envelope and hash acknowledgements bind exact persisted bytes', async () => {
  const path = root(), store = createEvidenceStore({ fixtureRoot: path })
  const saved = await store.append(request())
  const file = join(path, 'work-case.json')
  const { createHash } = await import('node:crypto')
  expect(saved.receipt.bytesDigest).toBe(createHash('sha256').update(readFileSync(file)).digest('hex'))
  const document = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...document, history: document.history.map(item => ({ ...item, actor: 'altered' })) }))
  await expect(store.read('work-case')).rejects.toThrow('INTEGRITY')
})

test('credential variants and dangling symlink destinations are rejected before retained writes', async () => {
  const path = root(), store = createEvidenceStore({ fixtureRoot: path })
  for (const payload of [{ JIRA_API_TOKEN: 'synthetic-secret' }, { content: '{"token":"synthetic-secret"}' }]) {
    await expect(store.append({ ...request(), payload })).rejects.toThrow('UNSAFE_CONTENT')
  }
  symlinkSync(join(path, 'absent'), join(path, 'dangling'))
  expect(() => createEvidenceStore({ fixtureRoot: join(path, 'dangling', 'records') })).toThrow('SYMLINK')
})

test('primary-root override cannot erase managed/traversal spelling through canonicalization', () => {
  const path = root(), primary = root()
  mkdirSync(join(primary, '.git'))
  mkdirSync(join(path, '.codex', 'worktrees'), { recursive: true })
  const managedAlias = join(path, '.codex', 'worktrees', 'alias')
  symlinkSync(primary, managedAlias)
  expect(() => createEvidenceStore({ env: { QA_SKILLS_MAIN_ROOT: managedAlias } })).toThrow('MANAGED')
  expect(() => createEvidenceStore({ env: { QA_SKILLS_MAIN_ROOT: primary + '/../escape' } })).toThrow('UNSAFE')
})

test('a named record collection resolves beside fc in the primary root and unknown collections are refused', async () => {
  const primary = root()
  mkdirSync(join(primary, '.git'))
  const progress = createEvidenceStore({ mainRoot: primary, collection: 'progress' })
  const saved = await progress.append(request())
  const recordsRoot = join(primary, 'output', 'q4-workflow-evidence', '2026-q4', 'records')
  expect(saved.receipt.verified).toBe(true)
  expect(JSON.parse(readFileSync(join(recordsRoot, 'progress', 'work-case.json'), 'utf8')).id).toBe('work-case')
  expect(await createEvidenceStore({ mainRoot: primary }).read('work-case')).toBeNull()
  expect(() => createEvidenceStore({ mainRoot: primary, collection: '../fc' })).toThrow('UNSAFE_ROOT')
})

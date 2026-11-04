import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listPrConfirmations, savePrConfirmation } from '../../../lib/dashboard/confirmations/store.mjs'

// M4: the dashboard's own durable, idempotent owner answer for one merged PR, in metrics.sqlite only.
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
function dbPath() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-prconf-'))); roots.push(root)
  return join(root, 'metrics.sqlite')
}
const DIGEST = 'a'.repeat(64)
const value = { kind: 'ai-fix', humanAssisted: false, tcsFixedCount: 2, tcsNotFixedCount: 1 }
const answer = (extra = {}) => ({ repository: 'mstr-kiai/web-dossier', number: 25151, factsDigest: DIGEST, value,
  expectedRevision: 0, mutationId: 'm-1', ...extra })

it('saves revision 1 bound to the facts digest and lists it with its history', () => {
  const path = dbPath()
  const saved = savePrConfirmation({ dbPath: path, ...answer() })
  expect(saved).toMatchObject({ repository: 'mstr-kiai/web-dossier', number: 25151, revision: 1, factsDigest: DIGEST, value, mutationId: 'm-1' })
  expect(Date.parse(saved.committedAt)).not.toBeNaN()
  expect(listPrConfirmations({ dbPath: path })).toEqual([saved])
  expect(saved.history).toEqual([expect.objectContaining({ revision: 1, mutationId: 'm-1', value, factsDigest: DIGEST })])
})

it('replays the same mutation with the original result and no new revision', () => {
  const path = dbPath()
  const first = savePrConfirmation({ dbPath: path, ...answer() })
  expect(savePrConfirmation({ dbPath: path, ...answer() })).toEqual(first)
  expect(listPrConfirmations({ dbPath: path })[0].history).toHaveLength(1)
})

it('refuses a reused mutation ID with a different request and a stale expected revision', () => {
  const path = dbPath()
  savePrConfirmation({ dbPath: path, ...answer() })
  expect(() => savePrConfirmation({ dbPath: path, ...answer({ value: { ...value, kind: 'other' } }) })).toThrow('MUTATION_ID_CONFLICT')
  expect(() => savePrConfirmation({ dbPath: path, ...answer({ mutationId: 'm-2' }) })).toThrow('STALE_REVISION')
  const second = savePrConfirmation({ dbPath: path, ...answer({ mutationId: 'm-2', expectedRevision: 1, value: { ...value, kind: 'other' } }) })
  expect(second).toMatchObject({ revision: 2, value: { kind: 'other' } })
  expect(second.history.map(event => event.revision)).toEqual([1, 2])
})

it.each([
  [{ value: { ...value, kind: 'unknown' } }, 'INVALID_PR_ANSWER'],
  [{ value: { ...value, humanAssisted: 'no' } }, 'INVALID_PR_ANSWER'],
  [{ value: { ...value, tcsFixedCount: -1 } }, 'INVALID_PR_ANSWER'],
  [{ value: { ...value, extra: 1 } }, 'INVALID_PR_ANSWER'],
  [{ factsDigest: 'short' }, 'INVALID_FACTS_DIGEST'],
  [{ number: 0 }, 'INVALID_PR_NUMBER'],
  [{ repository: '' }, 'REPOSITORY_REQUIRED'],
  [{ mutationId: '' }, 'MUTATION_ID_REQUIRED'],
  [{ expectedRevision: -1 }, 'INVALID_EXPECTED_REVISION'],
])('refuses %j with %s and writes nothing', (extra, code) => {
  const path = dbPath()
  expect(() => savePrConfirmation({ dbPath: path, ...answer(extra) })).toThrow(code)
  expect(listPrConfirmations({ dbPath: path })).toEqual([])
})

it('rolls back on a fault before commit', () => {
  const path = dbPath()
  expect(() => savePrConfirmation({ dbPath: path, ...answer(), fault: point => { if (point === 'before-commit') throw new Error('INJECTED') } })).toThrow('INJECTED')
  expect(listPrConfirmations({ dbPath: path })).toEqual([])
})

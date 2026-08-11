import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createRelayClaimStore } from '../../lib/campaign/relayClaim.mjs'

const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }

describe('durable child relay claims', () => {
  it('uses synced mutable state and index replacement while recovering an initial claim before index publication', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'relay-claim-state-')); const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex')
    let failFirstIndex = true; let failRetryIndex = false; let clock = '2026-08-09T00:00:00.000Z'; const syncs = []
    const syncFile = async path => { const handle = await fs.open(path, 'r'); try { await handle.sync(); syncs.push(['file', path]) } finally { await handle.close() } }
    const syncDirectory = async path => { const handle = await fs.open(path, 'r'); try { await handle.sync(); syncs.push(['directory', path]) } finally { await handle.close() } }
    const atomicCreate = async (path, bytes) => {
      await fs.mkdir(dirname(path), { recursive: true }); const temporary = `${path}.create.tmp`
      await fs.writeFile(temporary, bytes, { flag: 'wx' }); await syncFile(temporary)
      try { await fs.link(temporary, path); await syncFile(path); await syncDirectory(dirname(path)); return { created: true } }
      catch (error) { if (error?.code === 'EEXIST') return { created: false }; throw error }
      finally { await fs.unlink(temporary).catch(() => {}) }
    }
    const atomicReplace = async (path, bytes) => {
      if (path.endsWith('.index.json') && failFirstIndex) { failFirstIndex = false; throw new Error('crash after initial claim') }
      if (path.endsWith('.index.json') && failRetryIndex) { failRetryIndex = false; throw new Error('crash after retry claim') }
      await fs.mkdir(dirname(path), { recursive: true }); const temporary = `${path}.replace.tmp`
      await fs.writeFile(temporary, bytes, { flag: 'wx' }); await syncFile(temporary); await fs.rename(temporary, path); await syncDirectory(dirname(path))
    }
    const store = createRelayClaimStore({ fs, root, publisher: { publish: async () => { throw new Error('immutable publisher reached mutable relay state') } }, hashBytes, now: () => clock, withClaimLock: async (_key, operation) => operation(), atomicCreate, atomicReplace })
    const request = { path: '/trial/qpo/spawn.json', manifest_digest: 'a'.repeat(64), identity, status: 'pending' }
    try {
      await expect(store.claim(request)).rejects.toThrow('crash after initial claim')
      const first = await store.claim(request)
      expect(first).toMatchObject({ ordinal: 1, state: 'claimed' })
      const dispatching = await store.markDispatching(first.claimId, 'parent-complete')
      const completed = await store.complete(first.claimId, { schema_version: 1, issuer: 'plan-quality-parent-operator-boundary', status: 'completed', no_replace: true, identity, claim_id: first.claimId, manifest_path: request.path, manifest_digest: request.manifest_digest, dispatch_identity: dispatching.dispatch_identity })
      expect(completed.state).toBe('completed')
      const failedRequest = { ...request, path: '/trial/qpo/failure.json', manifest_digest: 'b'.repeat(64) }
      const failed = await store.claim(failedRequest); const failedDispatch = await store.markDispatching(failed.claimId, 'parent-fail')
      await store.adjudicateFailure(failed.claimId, { schema_version: 1, issuer: 'plan-quality-parent-operator-boundary', status: 'confirmed_not_dispatched', no_replace: true, operator_id: 'operator', decided_at: '2026-08-09T00:00:00.000Z', no_child_receipt_proof: true, identity, claim_id: failed.claimId, manifest_path: failedRequest.path, manifest_digest: failedRequest.manifest_digest, dispatch_identity: failedDispatch.dispatch_identity })
      failRetryIndex = true
      await expect(store.claim({ ...failedRequest, authorized_retry: true })).rejects.toThrow('crash after retry claim')
      const retryId = `${failed.claimId.slice(0, -1)}2`; const retryPath = join(root, `${retryId}.json`); const retryBytes = await fs.readFile(retryPath)
      clock = '2026-08-09T00:01:00.000Z'
      const retry = await store.claim({ ...failedRequest, authorized_retry: true })
      expect(retry).toMatchObject({ ordinal: 2, state: 'claimed' })
      expect(await fs.readFile(retryPath)).toEqual(retryBytes)
      expect(syncs.some(([kind]) => kind === 'file')).toBe(true)
      expect(syncs.some(([kind]) => kind === 'directory')).toBe(true)
      await expect(fs.readFile(`${first.claim_path}.receipt.json`)).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await fs.rm(root, { recursive: true, force: true }) }
  })

  it('catches the production break where a crash after the claim but before its index loses the durable relay claim', async () => {
    const rows = new Map(); let failIndex = true
    const fs = { mkdir: async () => {}, readFile: async path => { if (!rows.has(path)) { const error = new Error('missing'); error.code = 'ENOENT'; throw error }; return rows.get(path) }, writeFile: async (path, bytes, options = {}) => { if (options.flag === 'wx' && rows.has(path)) { const error = new Error('exists'); error.code = 'EEXIST'; throw error }; if (path.endsWith('.index.json') && failIndex) { failIndex = false; throw new Error('crash after claim') }; rows.set(path, bytes) } }
    const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex')
    const store = createRelayClaimStore({ fs, root: '/claims', publisher: { publish: async ({ destination, expectedBytes }) => { await fs.writeFile(destination, expectedBytes, { flag: 'wx' }); return { digest: hashBytes(expectedBytes) } } }, hashBytes, now: () => '2026-08-09T00:00:00.000Z', withClaimLock: async (_key, operation) => operation(), atomicReplace: async (path, bytes) => fs.writeFile(path, bytes) })
    const request = { path: '/trial/qpo/spawn.json', manifest_digest: 'e'.repeat(64), identity, status: 'pending' }
    await expect(store.claim(request)).rejects.toThrow('crash after claim')
    await expect(store.claim(request)).resolves.toMatchObject({ ordinal: 1 })
  })

  it('keeps a same-attempt pending manifest claimed without a second dispatch', async () => {
    const rows = new Map()
    const fs = { mkdir: async () => {}, readFile: async path => { if (!rows.has(path)) { const error = new Error('missing'); error.code = 'ENOENT'; throw error }; return rows.get(path) }, writeFile: async (path, bytes, options = {}) => { if (options.flag === 'wx' && rows.has(path)) { const error = new Error('exists'); error.code = 'EEXIST'; throw error }; rows.set(path, bytes) } }
    const store = createRelayClaimStore({ fs, root: '/claims', publisher: {}, hashBytes: bytes => createHash('sha256').update(bytes).digest('hex'), now: () => '2026-08-09T00:00:00.000Z', withClaimLock: async (_key, operation) => operation(), atomicReplace: async (path, bytes) => fs.writeFile(path, bytes) })
    const request = { path: '/trial/qpo/spawn.json', manifest_digest: 'b'.repeat(64), identity, status: 'pending' }
    const first = await store.claim(request)
    expect((await store.claim(request)).claimId).toBe(first.claimId)
    await store.markDispatching(first.claimId, 'parent-1')
    expect((await store.markDispatching(first.claimId, 'parent-1')).code).toBe('DISPATCH_UNCERTAIN')
  })

  it('serializes concurrent same-key claims and dispatch transitions', async () => {
    const rows = new Map(); const queues = new Map()
    const fs = { mkdir: async () => {}, readFile: async path => { if (!rows.has(path)) { const error = new Error('missing'); error.code = 'ENOENT'; throw error }; return rows.get(path) }, writeFile: async (path, bytes, options = {}) => { if (options.flag === 'wx' && rows.has(path)) { const error = new Error('exists'); error.code = 'EEXIST'; throw error }; rows.set(path, bytes) } }
    const lock = (key, operation) => {
      const prior = queues.get(key) ?? Promise.resolve(); const next = prior.then(operation, operation); queues.set(key, next.catch(() => {})); return next
    }
    const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex')
    const store = createRelayClaimStore({ fs, root: '/claims', publisher: {}, hashBytes, now: () => '2026-08-09T00:00:00.000Z', withClaimLock: lock, atomicReplace: async (path, bytes) => fs.writeFile(path, bytes) })
    const request = { path: '/trial/qpo/spawn.json', manifest_digest: 'c'.repeat(64), identity, status: 'pending' }
    const [left, right] = await Promise.all([store.claim(request), store.claim(request)])
    expect(left.claimId).toBe(right.claimId)
    const started = await Promise.all([store.markDispatching(left.claimId, 'parent'), store.markDispatching(left.claimId, 'parent')])
    expect(started.filter(value => value.state === 'dispatching' && !value.code)).toHaveLength(1)
    expect(started.filter(value => value.code === 'DISPATCH_UNCERTAIN')).toHaveLength(1)
  })

  it('does not reuse a failed claim until an authorized retry advances its ordinal', async () => {
    const rows = new Map(); const fs = { mkdir: async () => {}, readFile: async path => { if (!rows.has(path)) { const error = new Error('missing'); error.code = 'ENOENT'; throw error }; return rows.get(path) }, writeFile: async (path, bytes, options = {}) => { if (options.flag === 'wx' && rows.has(path)) { const error = new Error('exists'); error.code = 'EEXIST'; throw error }; rows.set(path, bytes) } }
    const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex'); const store = createRelayClaimStore({ fs, root: '/claims', publisher: {}, hashBytes, now: () => '2026-08-09T00:00:00.000Z', withClaimLock: async (_key, operation) => operation(), atomicReplace: async (path, bytes) => fs.writeFile(path, bytes) })
    const request = { path: '/trial/qpo/spawn.json', manifest_digest: 'd'.repeat(64), identity, status: 'pending' }; const first = await store.claim(request)
    await store.markDispatching(first.claimId, 'parent')
    await store.adjudicateFailure(first.claimId, { schema_version: 1, issuer: 'plan-quality-parent-operator-boundary', status: 'confirmed_not_dispatched', no_replace: true, operator_id: 'operator', decided_at: '2026-08-09T00:00:00.000Z', no_child_receipt_proof: true, identity, claim_id: first.claimId, manifest_path: request.path, manifest_digest: request.manifest_digest })
    expect((await store.claim(request)).claimId).toBe(first.claimId)
    const retry = await store.claim({ ...request, authorized_retry: true })
    expect(retry.ordinal).toBe(2); expect(retry.claimId).not.toBe(first.claimId)
  })
})

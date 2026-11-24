// POST /api/delivery/releases add race (S3): two adds of the same release while the Jira feature check is
// still running. Real temp data root, ephemeral loopback port; the check is a slow in-process fake and the
// sync an injected stub, so nothing reaches Jira or GitHub.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const WRITE = { 'x-scorecard': '1', 'content-type': 'application/json' }
const linesOf = (paths) => {
  const file = join(paths.dir, 'delivery-releases.jsonl')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
}

describe('two concurrent adds of one release (S3)', () => {
  let root, paths, server, open, syncs
  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'fd-releases-race-'))
    paths = dataPaths(root)
    syncs = []
    const gate = new Promise((done) => { open = done })
    const releaseCheck = async () => { await gate; return { ok: true, found: true } }
    const deliverySync = async (release) => { syncs.push(release); return { exitCode: 0 } }
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-24', releaseCheck, deliverySync })
  })
  afterEach(async () => { open(); await server.close(); rmSync(root, { recursive: true, force: true }) })

  it('stores one line and syncs once; the second add is 409 ALREADY_TRACKED', async () => {
    const add = () => fetch(`http://127.0.0.1:${server.port}/api/delivery/releases`, { method: 'POST', headers: WRITE, body: JSON.stringify({ action: 'add', release: '27.1' }) })
    const both = [add(), add()]
    await new Promise((done) => setTimeout(done, 100))
    open()
    const statuses = (await Promise.all(both)).map((r) => r.status).sort()
    expect(statuses).toEqual([200, 409])
    expect(linesOf(paths)).toEqual([{ at: expect.any(String), action: 'add', release: '27.1' }])
    expect(syncs).toEqual(['27.1'])
  })
})

// `serve [--port N] [--root <qa-runs>] [--public]` (owner 2026-11-18: LAN read-only). Pure parts,
// plus a subprocess smoke test that the public server reads over the LAN and refuses writes.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { deliverySyncArgs, serveOptions, serveOutput } from '../../lib/cli/serveCommand.mjs'

const SKILL_ROOT = fileURLToPath(new URL('../../..', import.meta.url))

describe('serveOptions', () => {
  it('defaults to loopback on 8126', () => {
    expect(serveOptions([])).toEqual({ ok: true, port: 8126, root: null, public: false, verbose: false })
  })
  it('reads --port, --root and --public', () => {
    expect(serveOptions(['--port', '8195', '--root', '/x', '--public', '--verbose'])).toEqual({ ok: true, port: 8195, root: '/x', public: true, verbose: true })
  })
  it('a bad port is a usage error that names --public', () => {
    expect(serveOptions(['--port', 'abc'])).toMatchObject({ ok: false, message: 'serve [--port 0-65535] [--root <qa-runs>] [--public] [--verbose]' })
  })
})

describe('deliverySyncArgs', () => {
  it('Sync now collects the delivery source for that one release, frozen or not', () => {
    expect(deliverySyncArgs('27.1')).toEqual(['--sources', 'delivery', '--release', '27.1', '--refresh'])
  })
})

describe('serveOutput', () => {
  const interfaces = { en0: [{ family: 'IPv4', address: '10.197.105.22', internal: false }] }
  it('loopback: one URL, no LAN URLs', () => {
    expect(serveOutput({ port: 8126, isPublic: false, interfaces, store: 's' })).toEqual({ exitCode: 0, url: 'http://127.0.0.1:8126/', store: 's' })
  })
  it('public: the LAN URLs and a read-only note', () => {
    expect(serveOutput({ port: 8126, isPublic: true, interfaces, store: 's' })).toEqual({
      exitCode: 0, url: 'http://127.0.0.1:8126/', store: 's', public: true, lanUrls: ['http://10.197.105.22:8126/'],
      note: 'Everyone on the network can read these URLs. Refresh and answers work only at http://127.0.0.1:8126/ on this machine.',
    })
  })
})

const lanIp = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address

describe('serve --public (subprocess)', () => {
  it.skipIf(!lanIp)('prints the LAN URL, serves the page there and refuses a refresh there', async () => {
    const main = mkdtempSync(join(tmpdir(), 'hs-serve-public-'))
    const child = spawn(process.execPath, ['scripts/run.mjs', 'serve', '--port', '0', '--public'], { cwd: SKILL_ROOT, env: { ...process.env, QA_SKILLS_MAIN_ROOT: main }, timeout: NODE_TIMEOUT_MS })
    try {
      const line = await new Promise((resolve, reject) => {
        child.stdout.on('data', (d) => resolve(String(d)))
        child.on('error', reject)
        child.on('exit', (code) => reject(new Error(`exited ${code}`)))
      })
      const out = JSON.parse(line)
      const lanUrl = out.lanUrls.find((u) => u.includes(lanIp))
      expect(out.public).toBe(true)
      expect((await fetch(lanUrl)).status).toBe(200)
      expect((await fetch(`${lanUrl}api/refresh`, { method: 'POST', headers: { 'x-scorecard': '1' } })).status).toBe(403)
    } finally {
      child.kill()
      rmSync(main, { recursive: true, force: true })
    }
  }, NODE_TIMEOUT_MS + 5000)
})

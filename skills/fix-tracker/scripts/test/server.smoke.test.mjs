// skills/fix-tracker/scripts/test/server.smoke.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../server.mjs'
import { addEntry } from '../lib/registry.mjs'

let ROOT, server, base
beforeEach(async () => {
  ROOT = mkdtempSync(join(tmpdir(), 'fix-tracker-srv-'))
  server = startServer({ repoRoot: ROOT, port: 0, refreshSeconds: 30, topology: {}, deps: {} })
  await new Promise((r) => server.on('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterEach(() => new Promise((r) => server.close(r)))

describe('server routes', () => {
  it('GET / returns 200 text/html with the injected refresh interval', async () => {
    const res = await fetch(`${base}/`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('app.js')
  })
  it('injects a non-default refresh interval for the browser client', async () => {
    server.close()
    server = startServer({ repoRoot: ROOT, port: 0, refreshSeconds: 47, topology: {}, deps: {} })
    await new Promise((r) => server.on('listening', r))
    base = `http://127.0.0.1:${server.address().port}`
    expect(await (await fetch(`${base}/`)).text()).toContain('data-refresh-seconds="47"')
  })
  it('serves split static assets with content types', async () => {
    const css = await fetch(`${base}/styles.css`)
    const js = await fetch(`${base}/app.js`)
    expect(css.headers.get('content-type')).toContain('text/css')
    expect(await css.text()).toContain('--')
    expect(js.headers.get('content-type')).toContain('javascript')
    expect(await js.text()).toContain('renderCard')
  })
  it('GET /api/snapshot pre-sweep returns initializing:true', async () => {
    const res = await fetch(`${base}/api/snapshot`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ generated_at: null, fixes: [], initializing: true })
  })

  // B8 regression: fixByKey does readFileSync(registryPath(repoRoot)), which throws
  // ENOENT when registry.json doesn't exist yet (pre-first-sweep). The route's
  // try/catch mapped that to a 500, unlike /api/snapshot's graceful `initializing`
  // state. Pre-first-sweep must be a graceful 404 (or an initializing marker), not
  // a 500 — there is no registry to have "not found" a key in yet.
  it('GET /api/fix/:key pre-first-sweep (no registry.json yet) returns 404, not 500', async () => {
    const res = await fetch(`${base}/api/fix/mstr-modules__react-object-browser__457`)
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error).toBeTruthy()
  })

  // F4 regression: the route regex matched the rest of req.url verbatim, so a
  // query string (e.g. a cache-busting `?t=...` a client might append) got
  // folded into the key and never matched any registry entry — a 404 even for
  // a key that DOES exist in the registry. Strip the query string before
  // matching. Use a real registry entry so the two requests would actually
  // differ (both 404 pre-sweep would pass vacuously either way).
  it('GET /api/fix/:key?query=string strips the query string before matching', async () => {
    const PR = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    // The entry is found either way; what F4 tests is that the *matched entry*
    // (and thus what gets passed into resolveFix) is identical whether or not a
    // query string is present. Force resolveFix to fail identifiably via a
    // deps.github stub that throws, so both requests reach the same 500 with the
    // same message — proving the found registry entry (hence the matched key)
    // was the same in both cases, not query-string-polluted into a miss.
    const deps = { github: { prView: () => { throw new Error('resolve reached with the matched entry') } }, jenkins: {} }
    server.close()
    server = startServer({ repoRoot: ROOT, port: 0, refreshSeconds: 30, topology: {}, deps })
    await new Promise((r) => server.on('listening', r))
    base = `http://127.0.0.1:${server.address().port}`

    const resNoQuery = await fetch(`${base}/api/fix/mstr-modules__react-object-browser__457`)
    const resWithQuery = await fetch(`${base}/api/fix/mstr-modules__react-object-browser__457?t=123`)
    expect(resNoQuery.status).toBe(500)
    expect(resWithQuery.status).toBe(500)
    expect(await resWithQuery.json()).toEqual(await resNoQuery.json())
  })
})

// Item 5.6 (plan 2026-07-16-parity-capability-gaps-remediation.md; ADR 0025
// §4). Fully offline: `execFile`/`fetchImpl`/`lookup` are always injected
// fakes (never node:child_process's real spawnSync or the real global
// `fetch`), so this suite never touches a live process or the network.
//
// `runCapabilityFetch` (capabilityFetchRunner.mjs) is wrapped in a `vi.fn`
// around its ACTUAL implementation, never reimplemented — most scenarios let
// it run for real, driven end to end by the fakes above, so the assertions
// below prove the canary calls the exported production entry point rather
// than a parallel, Tavily-only rewrite of the fetch lane.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

vi.mock('../../lib/capability/capabilityFetchRunner.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, runCapabilityFetch: vi.fn(actual.runCapabilityFetch) }
})

import { runCapabilityFetch } from '../../lib/capability/capabilityFetchRunner.mjs'
import { runCanaryCapabilityFetch, verifyManifestArtifactHashes, loadCanaryEnv, CANARY_REFERENCE } from '../../canary-capability-fetch.mjs'

let logSpy
let errorSpy

beforeEach(() => {
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(runCapabilityFetch).mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

const neverFetch = async () => { throw new Error('fetchImpl must not be called in this scenario') }
const publicLookup = async () => [{ address: '203.0.113.10', family: 4 }]

// Always injected, never resolved from the developer's real
// ~/.confluence-cli/config.json — otherwise these outcomes would depend on
// whether the machine running the suite happens to have Confluence
// credentials configured.
const TEST_CONFLUENCE_CONFIG = {
  origin: 'env',
  baseUrl: 'https://example.atlassian.net',
  apiPath: '/wiki/rest/api',
  authType: 'basic',
  email: 'qa@example.com',
  token: 'test-token',
}

// Confluence discovery is a REST call through the sanctioned read client, so
// it is seamed on fetchImpl (not execFile). `rest` handles any non-search URL
// (the HTTP hydration leg).
function confluenceSearchFetch(results, rest) {
  return async (url, options) => {
    if (String(url).includes('/content/search')) {
      return {
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ results, _links: {} }),
      }
    }
    if (rest) return rest(url, options)
    throw new Error(`unexpected fetch: ${url}`)
  }
}

// Issue #366: before the fix the canary read process.env directly, so in a
// linked worktree where the gitignored .env is absent from the shell it
// spurious-printed CANARY_SKIPPED. The main guard now layers loadDotenv() (which
// resolves the MAIN-worktree .env) under process.env; loadCanaryEnv is that
// merge, exported + injectable so it is proven offline here rather than only in
// a live run.
describe('loadCanaryEnv — .env is layered under process.env (#366)', () => {
  it('finds TAVILY_API_KEY from the loaded .env when the shell env lacks it', () => {
    const merged = loadCanaryEnv({ processEnv: {}, load: () => ({ TAVILY_API_KEY: 'from-dotenv' }) })
    expect(merged.TAVILY_API_KEY).toBe('from-dotenv')
  })

  it('shell env wins over .env (env-vars-win merge)', () => {
    const merged = loadCanaryEnv({
      processEnv: { TAVILY_API_KEY: 'from-shell' },
      load: () => ({ TAVILY_API_KEY: 'from-dotenv' }),
    })
    expect(merged.TAVILY_API_KEY).toBe('from-shell')
  })

  it('absent from BOTH → still absent, so the genuine exit-2 skip is preserved', () => {
    const merged = loadCanaryEnv({ processEnv: {}, load: () => ({}) })
    expect(merged.TAVILY_API_KEY).toBeUndefined()
  })
})

describe('runCanaryCapabilityFetch — (a) missing TAVILY_API_KEY', () => {
  it('exits 2 with CANARY_SKIPPED before runCapabilityFetch (or any fake) is ever invoked', async () => {
    const execFile = () => { throw new Error('execFile must not be called when the key is missing') }
    const code = await runCanaryCapabilityFetch({ env: {}, execFile, fetchImpl: neverFetch, lookup: publicLookup })
    expect(code).toBe(2)
    expect(logSpy).toHaveBeenCalledWith('CANARY_SKIPPED: TAVILY_API_KEY not set')
    expect(runCapabilityFetch).not.toHaveBeenCalled()
  })
})

describe('runCanaryCapabilityFetch — (b) full success including a Confluence attempt', () => {
  it('prints CANARY_FULL and exits 0, having called the real runCapabilityFetch with the fixed reference', async () => {
    const execFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'export') {
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        mkdirSync(destDir, { recursive: true })
        writeFileSync(join(destDir, filename), '# Sorting\n\nExported body.\n')
        return { status: 0, stdout: '', stderr: '' }
      }
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' } // no URLs -> HTTP leg never fires
      throw new Error(`unexpected command: ${command} ${args.join(' ')}`)
    }
    // One unique hit, whose excerpt carries a build number — the review
    // Finding 1 repro, pinned here too so the canary itself would catch a
    // regression back to regex-over-prose id parsing.
    const fetchImpl = confluenceSearchFetch([
      { content: { id: '424242', title: 'Sorting' }, excerpt: 'Supported since build 11060700.' },
    ])

    const code = await runCanaryCapabilityFetch({
      env: { TAVILY_API_KEY: 'x' }, execFile, fetchImpl, lookup: publicLookup,
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
    })

    expect(code).toBe(0)
    expect(logSpy).toHaveBeenCalledWith('CANARY_FULL')
    expect(runCapabilityFetch).toHaveBeenCalledTimes(1)
    expect(runCapabilityFetch).toHaveBeenCalledWith(expect.objectContaining({
      reference: CANARY_REFERENCE,
      featureId: 'CANARY',
      execFile,
    }))
  })
})

describe('runCanaryCapabilityFetch — (c) Tavily+HTTP succeeds, Confluence unavailable', () => {
  it('prints CANARY_PARTIAL: confluence unavailable and exits 0 only after the grounded HTTP leg hash-verifies', async () => {
    const md = ['## Sources', '', '- **KB**', '  https://community.strategy.com/x', ''].join('\n')
    const execFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error(`unexpected command: ${command} ${args.join(' ')}`)
    }
    // Confluence finds nothing (zero rows); the HTTP hydration leg still
    // succeeds, so this is the "confluence unavailable" partial.
    const fetchImpl = confluenceSearchFetch([], async () => ({
      status: 200,
      headers: new Headers({ 'content-type': 'text/html' }),
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('<html>hydrated body</html>'))
          controller.close()
        },
      }),
    }))

    const code = await runCanaryCapabilityFetch({
      env: { TAVILY_API_KEY: 'x' }, execFile, fetchImpl, lookup: publicLookup,
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
    })

    expect(code).toBe(0)
    expect(logSpy).toHaveBeenCalledWith('CANARY_PARTIAL: confluence unavailable')
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('never prints CANARY_PARTIAL when the HTTP leg also fails to produce a grounded artifact', async () => {
    const execFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' } // zero URLs discovered
      throw new Error(`unexpected command: ${command} ${args.join(' ')}`)
    }
    const code = await runCanaryCapabilityFetch({
      env: { TAVILY_API_KEY: 'x' }, execFile, fetchImpl: confluenceSearchFetch([]), lookup: publicLookup,
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
    })
    expect(code).toBe(1)
    expect(logSpy).not.toHaveBeenCalledWith('CANARY_PARTIAL: confluence unavailable')
    expect(logSpy).not.toHaveBeenCalledWith('CANARY_FULL')
    expect(errorSpy).toHaveBeenCalledWith('CANARY_NO_GROUNDED_ARTIFACT: no hash-verified confluence-export or http-fetch attempt succeeded')
  })
})

describe('runCanaryCapabilityFetch — (d) failure paths exit nonzero, never 0', () => {
  it('all attempts failing (confluence error, tavily error, no HTTP) exits 1 with a diagnostic', async () => {
    const execFile = (command) => {
      if (command === 'node') return { status: 1, stdout: '', stderr: 'Missing TAVILY_API_KEY environment variable' }
      throw new Error(`unexpected command: ${command}`)
    }
    // confluenceConfig: null => no credentials => the Confluence leg errors
    // without ever issuing a request (neverFetch is therefore never reached).
    const code = await runCanaryCapabilityFetch({
      env: { TAVILY_API_KEY: 'x' }, execFile, fetchImpl: neverFetch, lookup: publicLookup,
      confluenceConfig: null,
    })
    expect(code).toBe(1)
    expect(code).not.toBe(0)
    expect(errorSpy).toHaveBeenCalledWith('CANARY_NO_GROUNDED_ARTIFACT: no hash-verified confluence-export or http-fetch attempt succeeded')
  })

  it('a hash mismatch between the manifest and the real on-disk bytes exits 1, never 0', async () => {
    vi.mocked(runCapabilityFetch).mockImplementationOnce(async ({ runDir, featureId }) => {
      const fetchRoot = join(runDir, 'context', `capability_fetch_${featureId}`)
      mkdirSync(fetchRoot, { recursive: true })
      writeFileSync(join(fetchRoot, 'att-1-http.artifact'), 'actual bytes written to disk')
      const manifest = {
        schema_version: 1,
        owner: 'orchestrator',
        reference: CANARY_REFERENCE,
        attempts: [{
          attempt_id: 'att-1',
          tool: 'http-fetch',
          argv: ['native-fetch'],
          started_at: '2026-07-16T00:00:00.000Z',
          finished_at: '2026-07-16T00:00:01.000Z',
          exit_code: 0,
          status: 'ok',
          query_or_url: 'https://community.strategy.com/x',
          result_urls: [],
          effective_url: 'https://community.strategy.com/x',
          artifact_id: 'att-1',
          artifact: 'att-1-http.artifact',
          artifact_sha256: '0'.repeat(64), // deliberately does not match the bytes above
        }],
      }
      return { manifestPath: join(runDir, 'context', `capability_fetch_manifest_${featureId}.json`), fetchRoot, manifest }
    })

    const code = await runCanaryCapabilityFetch({ env: { TAVILY_API_KEY: 'x' } })

    expect(code).toBe(1)
    expect(code).not.toBe(0)
    expect(errorSpy.mock.calls.some(([msg]) => String(msg).includes('CANARY_HASH_VERIFICATION_FAILED') && String(msg).includes('CANARY_ARTIFACT_HASH_MISMATCH'))).toBe(true)
    expect(logSpy).not.toHaveBeenCalledWith('CANARY_FULL')
    expect(logSpy).not.toHaveBeenCalledWith('CANARY_PARTIAL: confluence unavailable')
  })

  it('a thrown fetch-runner error is caught and exits 1 with a diagnostic, never propagates uncaught', async () => {
    vi.mocked(runCapabilityFetch).mockImplementationOnce(async () => { throw new Error('boom') })
    const code = await runCanaryCapabilityFetch({ env: { TAVILY_API_KEY: 'x' } })
    expect(code).toBe(1)
    expect(errorSpy).toHaveBeenCalledWith('CANARY_FETCH_FAILED: boom')
  })
})

describe('verifyManifestArtifactHashes — the inlined production-receipt-validator hash check', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'canary-hash-verify-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('passes an attempt whose on-disk bytes match the recorded sha256', async () => {
    const bytes = 'grounded artifact bytes'
    writeFileSync(join(dir, 'att-1-http.artifact'), bytes)
    const sha256 = createHash('sha256').update(bytes, 'utf8').digest('hex')
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: 'att-1-http.artifact', artifact_sha256: sha256 }] }
    const results = await verifyManifestArtifactHashes(manifest, dir)
    expect(results).toEqual([{ attemptId: 'att-1', tool: 'http-fetch', ok: true }])
  })

  it('flags a hash mismatch by attempt id, without throwing', async () => {
    writeFileSync(join(dir, 'att-1-http.artifact'), 'real bytes')
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: 'att-1-http.artifact', artifact_sha256: 'f'.repeat(64) }] }
    const results = await verifyManifestArtifactHashes(manifest, dir)
    expect(results).toEqual([{ attemptId: 'att-1', tool: 'http-fetch', ok: false, code: 'CANARY_ARTIFACT_HASH_MISMATCH' }])
  })

  it('flags a missing artifact file rather than throwing', async () => {
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'confluence-export', status: 'ok', artifact: 'does-not-exist.md', artifact_sha256: 'a'.repeat(64) }] }
    const results = await verifyManifestArtifactHashes(manifest, dir)
    expect(results).toEqual([{ attemptId: 'att-1', tool: 'confluence-export', ok: false, code: 'CANARY_ARTIFACT_MISSING', message: expect.any(String) }])
  })

  it('refuses an artifact path that escapes fetchRoot', async () => {
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: '../../etc/passwd', artifact_sha256: 'a'.repeat(64) }] }
    const results = await verifyManifestArtifactHashes(manifest, dir)
    expect(results).toEqual([{ attemptId: 'att-1', tool: 'http-fetch', ok: false, code: 'CANARY_ARTIFACT_ESCAPES_FETCH_ROOT' }])
  })

  it('skips non-ok and artifact-less attempts (nothing to hash-verify)', async () => {
    const manifest = {
      attempts: [
        { attempt_id: 'att-1', tool: 'confluence-find', status: 'ok', artifact: null, artifact_sha256: null },
        { attempt_id: 'att-2', tool: 'tavily', status: 'empty', artifact: null, artifact_sha256: null },
        { attempt_id: 'att-3', tool: 'http-fetch', status: 'error', artifact: null, artifact_sha256: null },
      ],
    }
    const results = await verifyManifestArtifactHashes(manifest, dir)
    expect(results).toEqual([])
  })
})

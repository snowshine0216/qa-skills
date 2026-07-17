// Item 5.1 (plan 2026-07-16-parity-capability-gaps-remediation.md; ADR 0025 §4).
// Trust here rests on the draft-authoring agent being tool-less, NOT on a
// signature — so this file's job is to prove the ORCHESTRATOR (not the agent)
// owns every fetch: argv is always an array (never a shell string), every
// outcome (ok/empty/error) is recorded, artifacts are regular files hashed
// exactly as written, and the manifest write is atomic with owner:"orchestrator".
//
// No live network or subprocess: `execFile` is always an injected spawnSync-
// shaped fake (see capabilityFetchHelpers.mjs's runSubprocess doc comment for
// why "execFile" here is spawnSync-shaped, not Node's real async execFile),
// and HTTP goes through an injected `fetchImpl`/`lookup` pair exactly like
// capabilityHttpFetch.test.mjs.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import {
  deriveCapabilitySlug,
  runCapabilityFetch,
} from '../lib/capabilityFetchRunner.mjs'
import {
  extractPageIds,
  selectConfluencePageId,
  parseTavilyResultUrls,
  dedupeSortUrls,
  isAllowedCapabilityOrigin,
} from '../lib/capabilityFetchHelpers.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-fetch-runner-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const runDir = () => join(dir, 'run')

// A deterministic clock factory per test so started_at < finished_at without
// relying on real wall-clock timing.
function makeClock() {
  let n = 0
  return () => `2026-07-16T00:00:${String(n++).padStart(2, '0')}.000Z`
}

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

describe('deriveCapabilitySlug', () => {
  it('is deterministic across calls', () => {
    const a = deriveCapabilitySlug('Developer Report Editor > Data > Sorting')
    const b = deriveCapabilitySlug('Developer Report Editor > Data > Sorting')
    expect(a).toBe(b)
    expect(a).toMatch(/^capability-matrix-.+-[0-9a-f]{8}$/)
  })

  it('two references sharing a 40-char kebab prefix yield different slugs', () => {
    const base = 'a'.repeat(60)
    const refA = `${base} one`
    const refB = `${base} two`
    const slugA = deriveCapabilitySlug(refA)
    const slugB = deriveCapabilitySlug(refB)
    expect(slugA).not.toBe(slugB)
    // Both truncate to the same 40-char kebab body...
    const bodyA = slugA.replace(/^capability-matrix-/, '').replace(/-[0-9a-f]{8}$/, '')
    const bodyB = slugB.replace(/^capability-matrix-/, '').replace(/-[0-9a-f]{8}$/, '')
    expect(bodyA).toBe(bodyB)
    // ...but the hash covers the FULL normalized reference, so they diverge.
  })

  it('throws on an empty/blank reference', () => {
    expect(() => deriveCapabilitySlug('   ')).toThrow(/CAPABILITY_SLUG_NO_REFERENCE/)
  })
})

describe('capabilityFetchHelpers — pure parsing', () => {
  it('extractPageIds dedupes 5+ digit runs, first-occurrence order', () => {
    expect(extractPageIds('42 12345 hit 12345 again 67890')).toEqual(['12345', '67890'])
  })

  it('selectConfluencePageId: 0 ids -> empty, 1 id -> ok, >1 -> error/ambiguous', () => {
    expect(selectConfluencePageId('no ids here')).toEqual({ status: 'empty', pageId: null })
    expect(selectConfluencePageId('page 424242 found')).toEqual({ status: 'ok', pageId: '424242' })
    const ambiguous = selectConfluencePageId('424242 and 555555')
    expect(ambiguous.status).toBe('error')
    expect(ambiguous.pageId).toBeNull()
  })

  it('parseTavilyResultUrls extracts only bare-URL lines, not prose containing a URL', () => {
    const md = [
      '## Sources',
      '',
      '- **Title A**',
      '  https://community.strategy.com/article/KB1',
      '  see also https://not-a-result-line.example for context',
      '',
      '- **Title B**',
      '  https://www2.strategy.com/producthelp/x',
      '',
    ].join('\n')
    expect(parseTavilyResultUrls(md)).toEqual([
      'https://community.strategy.com/article/KB1',
      'https://www2.strategy.com/producthelp/x',
    ])
  })

  it('dedupeSortUrls dedupes and sorts deterministically', () => {
    expect(dedupeSortUrls(['https://b.example/2', 'https://a.example/1', 'https://b.example/2'])).toEqual([
      'https://a.example/1',
      'https://b.example/2',
    ])
  })

  it('isAllowedCapabilityOrigin matches exact domain and subdomains, rejects others', () => {
    expect(isAllowedCapabilityOrigin('https://strategy.com/x', ['strategy.com'])).toBe(true)
    expect(isAllowedCapabilityOrigin('https://community.strategy.com/x', ['strategy.com'])).toBe(true)
    expect(isAllowedCapabilityOrigin('https://evil.example/x', ['strategy.com'])).toBe(false)
    expect(isAllowedCapabilityOrigin('http://strategy.com/x', ['strategy.com'])).toBe(false) // https only
  })
})

// A spawnSync-shaped fake driven by a plan keyed on argv.join(' '). Mirrors
// the shape read-client.test.mjs's spawnSyncFn fakes already use.
function scriptedExecFile(plan) {
  return (command, args, _options) => {
    const key = [command, ...args].join(' ')
    const handler = plan[key]
    if (!handler) throw new Error(`scriptedExecFile: no plan entry for "${key}"`)
    return handler({ command, args })
  }
}

describe('runCapabilityFetch — orchestrator ownership & receipts', () => {
  it('rejects when execFile is not injected (never falls back to a real subprocess)', async () => {
    await expect(runCapabilityFetch({ reference: 'x', runDir: runDir(), featureId: 'BCIN-1' })).rejects.toThrow(/execFile/)
  })

  it('every subprocess call receives an argv ARRAY, never a shell string', async () => {
    const seenArgvTypes = []
    const execFile = (command, args) => {
      seenArgvTypes.push(Array.isArray(args))
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      return { status: 0, stdout: '## Sources\n\n', stderr: '' }
    }
    await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
    })
    expect(seenArgvTypes.length).toBeGreaterThan(0)
    expect(seenArgvTypes.every(Boolean)).toBe(true)
  })

  it('confluence find returning zero ids records an "empty" attempt, never guesses, and export is never invoked', async () => {
    const execFile = scriptedExecFile({
      'confluence find Sorting': () => ({ status: 0, stdout: 'no matches', stderr: '' }),
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
    })
    const findAttempt = manifest.attempts.find((a) => a.tool === 'confluence-find')
    expect(findAttempt.status).toBe('empty')
    expect(findAttempt.argv).toEqual(['confluence', 'find', 'Sorting'])
    expect(manifest.attempts.some((a) => a.tool === 'confluence-export')).toBe(false)
  })

  it('confluence find returning an ambiguous match (>1 id) records "error", never guesses among candidates', async () => {
    const execFile = scriptedExecFile({
      'confluence find Sorting': () => ({ status: 0, stdout: '424242 and 555555', stderr: '' }),
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
    })
    const findAttempt = manifest.attempts.find((a) => a.tool === 'confluence-find')
    expect(findAttempt.status).toBe('error')
    expect(manifest.attempts.some((a) => a.tool === 'confluence-export')).toBe(false)
  })

  it('confluence find nonzero exit records a "error" attempt with the exit code, and the reference/bin are honored via env.CONFLUENCE_BIN', async () => {
    const execFile = scriptedExecFile({
      'confl-custom find Sorting': () => ({ status: 2, stdout: '', stderr: 'confl-custom: not found' }),
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      env: { CONFLUENCE_BIN: 'confl-custom' },
    })
    const findAttempt = manifest.attempts.find((a) => a.tool === 'confluence-find')
    expect(findAttempt.status).toBe('error')
    expect(findAttempt.exit_code).toBe(2)
    expect(findAttempt.argv).toEqual(['confl-custom', 'find', 'Sorting'])
  })

  it('a unique confluence page id invokes export (never `read`) with the exact documented argv, and hashes the normalized flat-export bytes', async () => {
    const execFile = scriptedExecFile({
      'confluence find Sorting': () => ({ status: 0, stdout: 'found page 424242', stderr: '' }),
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
      'confluence export 424242 --dest DESTDIR --file FILENAME --skip-attachments': null, // replaced below
    })
    // exportPageMarkdown calls spawnSyncFn('confluence', ['export', ...]); intercept
    // by command+argv[0] instead of a fixed dest/file (those are runner-chosen).
    const seenExportArgs = []
    const combinedExecFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'find') {
        return { status: 0, stdout: 'found page 424242', stderr: '' }
      }
      if (command === 'node') {
        return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      }
      if (command === 'confluence' && args[0] === 'export') {
        seenExportArgs.push(args)
        // Flat export layout: write the file directly at --dest/--file.
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        mkdirSync(destDir, { recursive: true })
        writeFileSync(join(destDir, filename), '# Sorting\n\nExported body.\n')
        return { status: 0, stdout: '', stderr: '' }
      }
      throw new Error(`unexpected command: ${command} ${args.join(' ')}`)
    }
    const { manifest, fetchRoot } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    expect(seenExportArgs).toHaveLength(1)
    expect(seenExportArgs[0][0]).toBe('export')
    expect(seenExportArgs[0]).not.toContain('read')
    const exportAttempt = manifest.attempts.find((a) => a.tool === 'confluence-export')
    expect(exportAttempt.status).toBe('ok')
    expect(exportAttempt.argv[0]).toBe('confluence')
    expect(exportAttempt.argv[1]).toBe('export')
    expect(exportAttempt.argv).toContain('--skip-attachments')
    expect(exportAttempt.argv).toContain(String(424242))
    const artifactAbs = join(fetchRoot, exportAttempt.artifact)
    expect(existsSync(artifactAbs)).toBe(true)
    const bytes = readFileSync(artifactAbs, 'utf8')
    expect(bytes).toContain('Exported body.')
    expect(exportAttempt.artifact_sha256).toBe(sha256(bytes))
  })

  it('exercises a NESTED confluence-cli export layout through normalizeExport and hashes the normalized bytes', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'find') return { status: 0, stdout: '424242', stderr: '' }
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      if (command === 'confluence' && args[0] === 'export') {
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        const nested = join(destDir, 'My Nested Title')
        mkdirSync(nested, { recursive: true })
        writeFileSync(join(nested, filename), '# My Nested Title\n\nNested body text.\n')
        writeFileSync(join(nested, '.confluence-export.json'), JSON.stringify({ pageId: '424242', title: 'My Nested Title' }))
        return { status: 0, stdout: '', stderr: '' }
      }
      throw new Error(`unexpected: ${command} ${args.join(' ')}`)
    }
    const { manifest, fetchRoot } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    const exportAttempt = manifest.attempts.find((a) => a.tool === 'confluence-export')
    expect(exportAttempt.status).toBe('ok')
    const artifactAbs = join(fetchRoot, exportAttempt.artifact)
    const bytes = readFileSync(artifactAbs, 'utf8')
    expect(bytes).toContain('Nested body text.')
    expect(exportAttempt.artifact_sha256).toBe(sha256(bytes))
    // The nested scratch dir must not linger once flattened.
    expect(existsSync(join(fetchRoot, 'My Nested Title'))).toBe(false)
  })

  it('a failing export records "error" with no artifact, and existing find receipt is preserved', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'find') return { status: 0, stdout: '424242', stderr: '' }
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      if (command === 'confluence' && args[0] === 'export') return { status: 1, stdout: '', stderr: 'confluence: 404 Not Found' }
      throw new Error('unexpected')
    }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    const findAttempt = manifest.attempts.find((a) => a.tool === 'confluence-find')
    const exportAttempt = manifest.attempts.find((a) => a.tool === 'confluence-export')
    expect(findAttempt.status).toBe('ok')
    expect(exportAttempt.status).toBe('error')
    expect(exportAttempt.artifact).toBeNull()
    expect(exportAttempt.artifact_sha256).toBeNull()
  })

  it('tavily attempt: canonical result URLs are extracted and recorded, with a raw captured excerpt artifact', async () => {
    const md = [
      '## Sources', '', '- **KB Title**', '  https://community.strategy.com/article/KB1', '  preview text', '',
    ].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'find') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const { manifest, fetchRoot } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: [], // suppress HTTP hydration for this test
    })
    const tavilyAttempt = manifest.attempts.find((a) => a.tool === 'tavily')
    expect(tavilyAttempt.status).toBe('ok')
    expect(tavilyAttempt.result_urls).toEqual(['https://community.strategy.com/article/KB1'])
    expect(tavilyAttempt.argv).toEqual(['node', 'skills/tavily-search/scripts/search.mjs', 'Sorting', '--deep', '-n', '10'])
    expect(tavilyAttempt.artifact).not.toBeNull()
    const artifactAbs = join(fetchRoot, tavilyAttempt.artifact)
    expect(readFileSync(artifactAbs, 'utf8')).toBe(md)
    expect(tavilyAttempt.artifact_sha256).toBe(sha256(md))
  })

  it('tavily attempt with zero result URLs records "empty"', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      throw new Error('unexpected')
    }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    expect(manifest.attempts.find((a) => a.tool === 'tavily').status).toBe('empty')
  })

  it('tavily nonzero exit records "error" with no result URLs', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 1, stdout: '', stderr: 'Missing TAVILY_API_KEY environment variable' }
      throw new Error('unexpected')
    }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    const tavilyAttempt = manifest.attempts.find((a) => a.tool === 'tavily')
    expect(tavilyAttempt.status).toBe('error')
    expect(tavilyAttempt.result_urls).toEqual([])
  })

  it('atomically writes the manifest with owner:"orchestrator" and no leftover temp files', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      throw new Error('unexpected')
    }
    const rd = runDir()
    const { manifestPath, manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: rd, featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    expect(manifest.schema_version).toBe(1)
    expect(manifest.owner).toBe('orchestrator')
    expect(manifest.reference).toBe('Sorting')
    expect(existsSync(manifestPath)).toBe(true)
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(onDisk).toEqual(manifest)
    const contextFiles = readdirSync(join(rd, 'context'))
    expect(contextFiles.filter((f) => f.includes('.tmp.'))).toEqual([])
  })

  it('manifest path and fetch root are keyed by featureId under <runDir>/context/', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      throw new Error('unexpected')
    }
    const rd = runDir()
    const { manifestPath, fetchRoot } = await runCapabilityFetch({
      reference: 'Sorting', runDir: rd, featureId: 'BCIN-8337', execFile: combinedExecFile, now: makeClock(),
    })
    expect(manifestPath).toBe(join(rd, 'context', 'capability_fetch_manifest_BCIN-8337.json'))
    expect(fetchRoot).toBe(join(rd, 'context', 'capability_fetch_BCIN-8337'))
  })

  it('secrets are never recorded in argv or receipts', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      throw new Error('unexpected')
    }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      env: { CONFLUENCE_BIN: 'confluence', TAVILY_API_KEY: 'super-secret-token-value' },
    })
    const serialized = JSON.stringify(manifest)
    expect(serialized).not.toContain('super-secret-token-value')
  })
})

describe('runCapabilityFetch — HTTP hydration cap and allowlist wiring', () => {
  it('only allowlisted Tavily-discovered URLs are fetched; sorted/deduped before capping', async () => {
    const md = [
      '## Sources', '',
      '- **B**', '  https://community.strategy.com/b', '',
      '- **A**', '  https://community.strategy.com/a', '',
      '- **Evil**', '  https://evil.example/x', '',
      '- **Dup**', '  https://community.strategy.com/a', '',
    ].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const fetchedUrls = []
    const fetchImpl = async (url) => {
      fetchedUrls.push(url)
      return {
        status: 200,
        headers: new Headers({ 'content-type': 'text/html' }),
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('<html>body</html>'))
            controller.close()
          },
        }),
      }
    }
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }]
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup,
    })
    expect(fetchedUrls).toEqual(['https://community.strategy.com/a', 'https://community.strategy.com/b'])
    const httpAttempts = manifest.attempts.filter((a) => a.tool === 'http-fetch')
    expect(httpAttempts).toHaveLength(2)
    expect(httpAttempts.every((a) => a.status === 'ok')).toBe(true)
    expect(httpAttempts.every((a) => Array.isArray(a.argv) && a.argv[0] === 'native-fetch')).toBe(true)
  })

  it('caps at 10 HTTP fetches even when more allowlisted URLs are discovered', async () => {
    const sourceLines = Array.from({ length: 15 }, (_, i) => `- **T${i}**\n  https://community.strategy.com/p${i}\n`)
    const md = ['## Sources', '', ...sourceLines].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    let calls = 0
    const fetchImpl = async () => {
      calls += 1
      return {
        status: 200,
        headers: new Headers({ 'content-type': 'text/plain' }),
        body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('x')); c.close() } }),
      }
    }
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }]
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup,
    })
    expect(calls).toBe(10)
    expect(manifest.attempts.filter((a) => a.tool === 'http-fetch')).toHaveLength(10)
  })

  it('stops issuing new fetches once the accepted-bytes cap is hit; already-issued ones still complete', async () => {
    const sourceLines = Array.from({ length: 4 }, (_, i) => `- **T${i}**\n  https://community.strategy.com/p${i}\n`)
    const md = ['## Sources', '', ...sourceLines].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const bigBody = 'x'.repeat(30)
    const fetchImpl = async () => ({
      status: 200,
      headers: new Headers({ 'content-type': 'text/plain' }),
      body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(bigBody)); c.close() } }),
    })
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }]
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup,
      maxHttpTotalBytes: 45, // first fetch (30 bytes) fits; cap trips before a 3rd
    })
    const httpAttempts = manifest.attempts.filter((a) => a.tool === 'http-fetch')
    expect(httpAttempts.length).toBeLessThan(4)
    expect(httpAttempts.length).toBeGreaterThanOrEqual(1)
  })

  it('a non-allowlisted domain from Tavily is never fetched', async () => {
    const md = ['## Sources', '', '- **Evil**', '  https://evil.example/x', ''].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    let called = false
    const fetchImpl = async () => { called = true; throw new Error('must never be called') }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup: async () => [{ address: '203.0.113.10', family: 4 }],
    })
    expect(called).toBe(false)
    expect(manifest.attempts.filter((a) => a.tool === 'http-fetch')).toHaveLength(0)
  })

  it('a rejected HTTP fetch (e.g. private address) records "error" with no artifact', async () => {
    const md = ['## Sources', '', '- **Internal**', '  https://community.strategy.com/internal', ''].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') return { status: 0, stdout: 'no hits', stderr: '' }
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const fetchImpl = async () => ({ status: 200, headers: new Headers({ 'content-type': 'text/html' }), body: null })
    const lookup = async () => [{ address: '169.254.169.254', family: 4 }]
    const { manifest, fetchRoot } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup,
    })
    const httpAttempt = manifest.attempts.find((a) => a.tool === 'http-fetch')
    expect(httpAttempt.status).toBe('error')
    expect(httpAttempt.artifact).toBeNull()
    expect(readdirSync(fetchRoot).some((f) => f.endsWith('.http.artifact'))).toBe(false)
  })
})

describe('runCapabilityFetch — trust anchor pin (ADR 0025 §4)', () => {
  it('runs entirely through the injected execFile/fetchImpl — no real subprocess or network object is ever touched by this module', async () => {
    // If runCapabilityFetch ever fell back to a real child_process/fetch call,
    // this test's fakes (which throw on unexpected input) would either never be
    // hit (leaving the assertions below false) or a real network/process call
    // would hang/error in this sandboxed test environment. Reaching a clean
    // return with only the fakes invoked is the pin.
    let confluenceCalls = 0
    let tavilyCalls = 0
    const combinedExecFile = (command, args) => {
      if (command === 'confluence') { confluenceCalls += 1; return { status: 0, stdout: 'no hits', stderr: '' } }
      if (command === 'node') { tavilyCalls += 1; return { status: 0, stdout: '## Sources\n\n', stderr: '' } }
      throw new Error(`unexpected real-looking call: ${command}`)
    }
    await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    expect(confluenceCalls).toBe(1)
    expect(tavilyCalls).toBe(1)
  })
})

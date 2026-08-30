// Batch 2 decomposition (capabilityFetchRunner.mjs, 555 lines -> split;
// runConfluenceAdapter was 101 lines, over the 50-line function limit). The
// Confluence attempt adapter extracted verbatim: full-text CQL search ->
// empty/single-hit-export/ambiguous-with-optional-summarizer.
//
// ADR 0025 §4 trust boundary this adapter must preserve: on the ambiguous
// (>1 hit) path, the RUNNER is the single writer of the confluence-summary
// grounding bytes + hash — the (response-only, tool-less) summarizer agent
// only ever returns text via `summarize.select`/`summarize.summarize`; it
// never touches disk and never supplies a hash. This file pins that no
// caller-supplied value from `summarize` reaches the receipt's
// artifact_sha256 except by the runner hashing bytes it wrote itself.
//
// No live network/subprocess: execFile/fetchImpl/searchPages are always
// injected fakes. Already characterized indirectly through
// capabilityFetchRunner.test.mjs's Confluence-focused describe blocks (drive
// this same code through runCapabilityFetch, unchanged and still passing);
// this file adds direct coverage through the new module's own public export
// surface.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { runConfluenceAdapter } from '../../lib/capability/capabilityConfluenceFetchAdapter.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { searchPages as defaultSearchPages } from '../../../../../lib/confluence/read-client.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'confluence-adapter-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

function makeClock() {
  let n = 0
  return () => `2026-07-16T00:00:${String(n++).padStart(2, '0')}.000Z`
}
function makeAttemptIdSequence() {
  let n = 0
  return () => `att-${++n}`
}
const confluenceRow = (id, title, excerpt = '') => ({ content: { id, title }, excerpt })
function makeConfluenceSearchFetch(results) {
  return async (url) => {
    if (String(url).includes('/content/search')) {
      return { status: 200, ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ results, _links: {} }) }
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
}
const exportingExecFile = (command, args) => {
  if (command === 'confluence' && args[0] === 'export') {
    const destDir = args[args.indexOf('--dest') + 1]
    const filename = args[args.indexOf('--file') + 1]
    const pageId = args[1]
    mkdirSync(destDir, { recursive: true })
    writeFileSync(join(destDir, filename), `# Page ${pageId}\n\nExported body for page ${pageId}.\n`)
    return { status: 0, stdout: '', stderr: '' }
  }
  throw new Error(`unexpected: ${command} ${args.join(' ')}`)
}
// Always injected, never resolved from the developer's real
// ~/.confluence-cli/config.json — mirrors capabilityFetchRunner.test.mjs's
// own TEST_CONFLUENCE_CONFIG.
const TEST_CONFLUENCE_CONFIG = {
  origin: 'env',
  baseUrl: 'https://example.atlassian.net',
  apiPath: '/wiki/rest/api',
  authType: 'basic',
  email: 'qa@example.com',
  token: 'test-token',
}
const baseArgs = (overrides = {}) => ({
  reference: 'Sorting', execFile: exportingExecFile, confluenceBin: 'confluence',
  searchPages: defaultSearchPages, confluenceConfig: TEST_CONFLUENCE_CONFIG,
  fetchRoot: dir, timeoutMs: 30_000, now: makeClock(), nextAttemptId: makeAttemptIdSequence(),
  ...overrides,
})

describe('runConfluenceAdapter — search + classify', () => {
  it('records "error" without a search when confluenceConfig is absent (the gate)', async () => {
    const attempts = await runConfluenceAdapter({ ...baseArgs(), confluenceConfig: null, searchPages: async () => { throw new Error('must not be called') } })
    expect(attempts).toHaveLength(1)
    expect(attempts[0]).toMatchObject({ tool: 'confluence-search', status: 'error', reason: 'no-config' })
  })

  it('records "empty" for zero rows, never exports', async () => {
    const attempts = await runConfluenceAdapter({
      ...baseArgs(), fetchImpl: makeConfluenceSearchFetch([]),
    })
    expect(attempts).toHaveLength(1)
    expect(attempts[0].status).toBe('empty')
  })

  it('a single hit is exported as the grounding confluence-export artifact', async () => {
    const attempts = await runConfluenceAdapter({
      ...baseArgs(), fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'Sorting')]),
    })
    expect(attempts).toHaveLength(2)
    expect(attempts[0]).toMatchObject({ tool: 'confluence-search', status: 'ok' })
    const exportAttempt = attempts[1]
    expect(exportAttempt.tool).toBe('confluence-export')
    expect(exportAttempt.status).toBe('ok')
    const onDisk = readFileSync(join(dir, exportAttempt.artifact))
    expect(createHash('sha256').update(onDisk).digest('hex')).toBe(exportAttempt.artifact_sha256)
  })

  it('an ambiguous match with no summarizer degrades to an audit-only "ambiguous" receipt carrying candidate ids', async () => {
    const attempts = await runConfluenceAdapter({
      ...baseArgs(),
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('1', 'A'), confluenceRow('2', 'B')]),
    })
    expect(attempts).toHaveLength(1)
    expect(attempts[0]).toMatchObject({ status: 'ambiguous', reason: 'ambiguous', candidate_page_ids: ['1', '2'] })
  })
})

describe('runConfluenceAdapter — ambiguous + summarizer flow (Step 3; ADR 0025 §4 trust boundary)', () => {
  it('exports the selected candidates as audit-only confluence-candidate rows, then the RUNNER writes + hashes the confluence-summary bytes', async () => {
    const hits = Array.from({ length: 5 }, (_, i) => confluenceRow(`page-${i}`, `Title ${i}`, `Excerpt ${i}`))
    const summarize = {
      select: async ({ hits: seen }) => { expect(seen).toHaveLength(5); return { selectedIds: ['page-1', 'page-3'] } },
      summarize: async ({ pages }) => ({ summaryMarkdown: `# S\n\nCondensed: ${pages.map((p) => p.id).join(', ')}.\n` }),
    }
    const attempts = await runConfluenceAdapter({
      ...baseArgs(), fetchImpl: makeConfluenceSearchFetch(hits), summarize,
    })
    const candidates = attempts.filter((a) => a.tool === 'confluence-candidate')
    expect(candidates).toHaveLength(2)
    expect(candidates.every((a) => a.status === 'ok' && a.artifact)).toBe(true)

    const summary = attempts.find((a) => a.tool === 'confluence-summary')
    expect(summary.status).toBe('ok')
    // Trust boundary: the hash on the receipt matches bytes the runner itself
    // wrote to disk — never a value the summarizer fake could have supplied.
    const onDisk = readFileSync(join(dir, summary.artifact))
    expect(createHash('sha256').update(onDisk).digest('hex')).toBe(summary.artifact_sha256)
    expect(onDisk.toString('utf8')).toContain('page-1, page-3')
  })

  it('clamps a selection over the ceiling to at most 10 exported candidates', async () => {
    const hits = Array.from({ length: 12 }, (_, i) => confluenceRow(`p${i}`, `T${i}`))
    const summarize = {
      select: async () => ({ selectedIds: hits.map((h) => h.content.id) }),
      summarize: async ({ pages }) => ({ summaryMarkdown: `# S\n\n${pages.length} pages\n` }),
    }
    const attempts = await runConfluenceAdapter({ ...baseArgs(), fetchImpl: makeConfluenceSearchFetch(hits), summarize })
    expect(attempts.filter((a) => a.tool === 'confluence-candidate')).toHaveLength(10)
  })

  it('a summarizer selecting nothing degrades to ambiguous (no candidates, no summary)', async () => {
    const hits = [confluenceRow('a', 'A'), confluenceRow('b', 'B')]
    const summarize = { select: async () => ({ selectedIds: [] }), summarize: async () => { throw new Error('must not be called') } }
    const attempts = await runConfluenceAdapter({ ...baseArgs(), fetchImpl: makeConfluenceSearchFetch(hits), summarize })
    expect(attempts).toHaveLength(1)
    expect(attempts[0].status).toBe('ambiguous')
  })

  it('a genuine summarize.select failure degrades to ambiguous rather than throwing', async () => {
    const hits = [confluenceRow('a', 'A'), confluenceRow('b', 'B')]
    const summarize = { select: async () => { throw new Error('boom') }, summarize: async () => { throw new Error('must not be called') } }
    const attempts = await runConfluenceAdapter({ ...baseArgs(), fetchImpl: makeConfluenceSearchFetch(hits), summarize })
    expect(attempts[0].status).toBe('ambiguous')
  })

  it('propagates OrchestratorSpawnSignal thrown by summarize.select rather than degrading', async () => {
    const hits = [confluenceRow('a', 'A'), confluenceRow('b', 'B')]
    const summarize = { select: async () => { throw new OrchestratorSpawnSignal('/run/context/.orch-select.json') } }
    await expect(runConfluenceAdapter({ ...baseArgs(), fetchImpl: makeConfluenceSearchFetch(hits), summarize }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('propagates OrchestratorSpawnSignal thrown by summarize.summarize rather than degrading', async () => {
    const hits = [confluenceRow('a', 'A'), confluenceRow('b', 'B')]
    const summarize = {
      select: async () => ({ selectedIds: ['a'] }),
      summarize: async () => { throw new OrchestratorSpawnSignal('/run/context/.orch-summary.json') },
    }
    await expect(runConfluenceAdapter({ ...baseArgs(), fetchImpl: makeConfluenceSearchFetch(hits), summarize }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('does not pass empty or whitespace-only selected bodies to summarize.summarize', async () => {
    const hits = [confluenceRow('empty', 'Empty BI Web'), confluenceRow('blank', 'Whitespace BI Web')]
    const blankExecFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'export') {
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        const pageId = args[1]
        mkdirSync(destDir, { recursive: true })
        writeFileSync(join(destDir, filename), pageId === 'empty' ? '' : '  \n\n')
        return { status: 0, stdout: '', stderr: '' }
      }
      throw new Error(`unexpected: ${command} ${args.join(' ')}`)
    }
    let summarizeCalled = false
    const summarize = {
      select: async () => ({ selectedIds: ['empty', 'blank'] }),
      summarize: async () => {
        summarizeCalled = true
        return { summaryMarkdown: '# S\n\nmust not be used\n' }
      },
    }
    const attempts = await runConfluenceAdapter({
      ...baseArgs(), execFile: blankExecFile,
      fetchImpl: makeConfluenceSearchFetch(hits), summarize,
    })
    expect(summarizeCalled).toBe(false)
    expect(attempts.some((a) => a.tool === 'confluence-summary')).toBe(false)
    const candidates = attempts.filter((a) => a.tool === 'confluence-candidate')
    expect(candidates).toHaveLength(2)
    expect(candidates.every((a) => a.status !== 'ok' && a.reason === 'export-blank')).toBe(true)
  })

  it('summarizes only the non-blank selected bodies when a mix is exported', async () => {
    const hits = [confluenceRow('empty', 'Empty'), confluenceRow('real', 'Real')]
    const mixedExecFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'export') {
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        const pageId = args[1]
        mkdirSync(destDir, { recursive: true })
        writeFileSync(join(destDir, filename), pageId === 'empty' ? '' : `# Page ${pageId}\n\nBody.\n`)
        return { status: 0, stdout: '', stderr: '' }
      }
      throw new Error(`unexpected: ${command} ${args.join(' ')}`)
    }
    const seenPages = []
    const summarize = {
      select: async () => ({ selectedIds: ['empty', 'real'] }),
      summarize: async ({ pages }) => {
        seenPages.push(pages.map((p) => p.id))
        return { summaryMarkdown: '# S\n\nfrom real\n' }
      },
    }
    const attempts = await runConfluenceAdapter({
      ...baseArgs(), execFile: mixedExecFile,
      fetchImpl: makeConfluenceSearchFetch(hits), summarize,
    })
    expect(seenPages).toEqual([['real']])
    expect(attempts.find((a) => a.tool === 'confluence-summary')?.status).toBe('ok')
  })
})

describe('runConfluenceAdapter — blank single-hit export is not grounding', () => {
  it('records export-blank instead of an ok confluence-export when the page body is empty', async () => {
    const emptyExecFile = (command, args) => {
      if (command === 'confluence' && args[0] === 'export') {
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        mkdirSync(destDir, { recursive: true })
        writeFileSync(join(destDir, filename), '')
        return { status: 0, stdout: '', stderr: '' }
      }
      throw new Error(`unexpected: ${command} ${args.join(' ')}`)
    }
    const attempts = await runConfluenceAdapter({
      ...baseArgs(), execFile: emptyExecFile,
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'BI Web')]),
    })
    const exportAttempt = attempts.find((a) => a.tool === 'confluence-export')
    expect(exportAttempt.status).not.toBe('ok')
    expect(exportAttempt.reason).toBe('export-blank')
    expect(exportAttempt.artifact_sha256).toBe(createHash('sha256').update('', 'utf8').digest('hex'))
  })
})

describe('runConfluenceAdapter — search failure discrimination', () => {
  it('discriminates "no-config" from "transport" and records an http_status when the read client surfaces one', async () => {
    const threw = await runConfluenceAdapter({
      ...baseArgs(), searchPages: async () => { throw new Error('Confluence request failed: 401 Unauthorized (redacted)') },
    })
    expect(threw[0]).toMatchObject({ status: 'error', reason: 'transport', http_status: 401 })
  })
})

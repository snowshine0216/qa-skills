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
// and HTTP — both the Confluence REST search and the artifact hydration leg —
// goes through an injected `fetchImpl`/`lookup` pair exactly like
// capabilityHttpFetch.test.mjs. `confluenceConfig` is likewise always an
// injected literal, never resolved from the developer's real
// ~/.confluence-cli/config.json, so this suite is deterministic on any machine
// regardless of whether real Confluence credentials happen to be present.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

// Credential resolution is a REAL disk read of ~/.confluence-cli/config.json
// on any developer machine with the confluence CLI configured. Spying on it
// (the true system boundary) lets this suite assert the negative that matters:
// this module must never reach for real credentials on its own. Declared
// before the module under test is imported.
vi.mock('../../../../lib/confluence/read-config.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, resolveConfluenceReadConfig: vi.fn(actual.resolveConfluenceReadConfig) }
})
import { resolveConfluenceReadConfig } from '../../../../lib/confluence/read-config.mjs'

import {
  deriveCapabilitySlug,
  runCapabilityFetch,
} from '../lib/capabilityFetchRunner.mjs'
import {
  classifyPageIdCandidates,
  selectConfluencePageIdFromRows,
  buildCapabilitySearchCql,
  parseTavilyResultUrls,
  dedupeSortUrls,
  isAllowedCapabilityOrigin,
} from '../lib/capabilityFetchHelpers.mjs'

let dir
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cap-fetch-runner-'))
  vi.mocked(resolveConfluenceReadConfig).mockClear()
})
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const runDir = () => join(dir, 'run')

// A deterministic clock factory per test so started_at < finished_at without
// relying on real wall-clock timing.
function makeClock() {
  let n = 0
  return () => `2026-07-16T00:00:${String(n++).padStart(2, '0')}.000Z`
}

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

// An injected, fake read-config — never resolved from the real
// ~/.confluence-cli/config.json (which exists on developer machines and would
// make this suite machine-dependent and credential-bearing).
const TEST_CONFLUENCE_CONFIG = {
  origin: 'env',
  baseUrl: 'https://example.atlassian.net',
  apiPath: '/wiki/rest/api',
  authType: 'basic',
  email: 'qa@example.com',
  token: 'test-token',
}

// Builds a fetchImpl fake serving the Confluence REST /content/search
// endpoint with `results` in the real API's shape ({content:{id,title},
// excerpt}), which lib/confluence/read-client.mjs's mapSearchRow flattens to
// {id,title,excerpt}. Any non-search URL is delegated to `rest` (the artifact
// hydration leg) or throws.
function makeConfluenceSearchFetch(results, rest) {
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

const confluenceRow = (id, title, excerpt = '') => ({ content: { id, title }, excerpt })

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
  // The shared 0/1/>1 classifier both the id-list and the row-based selector
  // compose, so the "never guess among candidates" contract lives in exactly
  // one place rather than being duplicated per call site.
  it('classifyPageIdCandidates: 0 ids -> empty, 1 id -> ok, >1 -> error/ambiguous', () => {
    expect(classifyPageIdCandidates([])).toEqual({ status: 'empty', pageId: null })
    expect(classifyPageIdCandidates(['424242'])).toEqual({ status: 'ok', pageId: '424242' })
    const ambiguous = classifyPageIdCandidates(['424242', '555555'])
    expect(ambiguous.status).toBe('error')
    expect(ambiguous.pageId).toBeNull()
    expect(ambiguous.reason).toBe('ambiguous')
    expect(ambiguous.ids).toEqual(['424242', '555555'])
  })

  it('classifyPageIdCandidates dedupes first-occurrence: the same page twice is ONE hit, not ambiguous', () => {
    expect(classifyPageIdCandidates(['424242', '424242'])).toEqual({ status: 'ok', pageId: '424242' })
  })

  it('selectConfluencePageIdFromRows: 0 rows -> empty, 1 row -> ok, >1 rows -> error/ambiguous', () => {
    expect(selectConfluencePageIdFromRows([])).toEqual({ status: 'empty', pageId: null })
    expect(selectConfluencePageIdFromRows([{ id: '424242', title: 'History List Subscriptions', excerpt: '' }]))
      .toEqual({ status: 'ok', pageId: '424242' })
    const ambiguous = selectConfluencePageIdFromRows([
      { id: '424242', title: 'History List Subscriptions Overview', excerpt: '' },
      { id: '555555', title: 'Web History List Admin Guide', excerpt: '' },
    ])
    expect(ambiguous.status).toBe('error')
    expect(ambiguous.pageId).toBeNull()
    expect(ambiguous.ids).toEqual(['424242', '555555'])
  })

  it('selectConfluencePageIdFromRows tolerates a null/absent row list', () => {
    expect(selectConfluencePageIdFromRows(undefined)).toEqual({ status: 'empty', pageId: null })
    expect(selectConfluencePageIdFromRows(null)).toEqual({ status: 'empty', pageId: null })
  })

  // REGRESSION (review Finding 1, with the reviewer's verified repro): the
  // previous implementation fed the `confluence search` CLI's raw stdout into
  // a blind /\d{5,}/g scan over the WHOLE blob. `search`'s output — unlike
  // `find`'s — carries a free-text excerpt per result, so a single, genuinely
  // unique hit whose excerpt merely mentions a build number ("11060700",
  // extremely plausible in MicroStrategy docs) produced TWO "ids" and was
  // refused as ambiguous — defeating the exact case this adapter exists to
  // serve. Structured rows carry the id in its own field, so prose digits can
  // never be mistaken for a page id.
  it('selectConfluencePageIdFromRows does NOT misread digits in a row excerpt as a second page id', () => {
    const rows = [{
      id: '424242',
      title: 'History List Subscriptions',
      excerpt: 'Supported since build 11060700 for subscription delivery.',
    }]
    expect(selectConfluencePageIdFromRows(rows)).toEqual({ status: 'ok', pageId: '424242' })
  })

  it('selectConfluencePageIdFromRows ignores digits in a row TITLE too', () => {
    const rows = [{ id: '424242', title: 'History List Subscriptions in 11060700', excerpt: '' }]
    expect(selectConfluencePageIdFromRows(rows)).toEqual({ status: 'ok', pageId: '424242' })
  })

  it('buildCapabilitySearchCql builds a full-text siteSearch CQL page query', () => {
    expect(buildCapabilitySearchCql('MicroStrategy Web History List subscription'))
      .toBe('type = page AND siteSearch ~ "MicroStrategy Web History List subscription"')
  })

  it('buildCapabilitySearchCql escapes quotes and backslashes so a reference cannot break out of the CQL literal', () => {
    expect(buildCapabilitySearchCql('a "quoted" \\ phrase'))
      .toBe('type = page AND siteSearch ~ "a \\"quoted\\" \\\\ phrase"')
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

  // Task 3 (docs/2026-07-17-capability-evidence-acquisition/plan.md): the
  // legacy MicroStrategy Web documentation this lane researches lives on
  // microstrategy.com, not strategy.com — the fetch allowlist must widen to
  // admit it. This is the pure suffix-match contract in isolation, pinned
  // against a `microstrategy.com`-only allowlist so it cannot be confused
  // with the pre-existing `strategy.com` coverage exercised above. Both
  // rejection cases guard the exact spoofing the plan's Decisions table
  // calls out: a same-prefix lookalike domain, and a subdomain-suffix
  // smuggle attempt.
  it('isAllowedCapabilityOrigin admits microstrategy.com and its subdomains, rejects lookalikes', () => {
    expect(isAllowedCapabilityOrigin('https://microstrategy.com/x', ['microstrategy.com'])).toBe(true)
    expect(isAllowedCapabilityOrigin('https://www2.microstrategy.com/x', ['microstrategy.com'])).toBe(true)
    // "notmicrostrategy.com" shares a suffix character-for-character with
    // "microstrategy.com" but is NOT `host === s` nor `host.endsWith('.' + s)`
    // — it must never be admitted by a naive substring/suffix check.
    expect(isAllowedCapabilityOrigin('https://notmicrostrategy.com/x', ['microstrategy.com'])).toBe(false)
    // "evil-microstrategy.com.attacker.net" embeds the allowed domain as a
    // LABEL, not a suffix — the real host is attacker.net. A check that
    // merely searched for the substring "microstrategy.com" anywhere in the
    // hostname would wrongly admit this.
    expect(isAllowedCapabilityOrigin('https://evil-microstrategy.com.attacker.net/x', ['microstrategy.com'])).toBe(false)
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

  // REGRESSION (review round 3): omitting `confluenceConfig` used to mean
  // "go resolve the developer's real credentials from disk". A guard on
  // fetchImpl protects the NETWORK but not the credential READ — the resolver
  // ran before that guard was ever consulted, so every caller that omitted
  // the param silently read ~/.confluence-cli/config.json. Real config is now
  // data supplied by an entry point that opts in; this module resolves
  // nothing, so the default is structurally incapable of touching the disk.
  it('NEVER resolves real credentials when confluenceConfig is omitted', async () => {
    const execFile = () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      // confluenceConfig deliberately omitted
    })
    expect(resolveConfluenceReadConfig).not.toHaveBeenCalled()
    // ...and with no config supplied, the Confluence leg is simply inert.
    expect(manifest.attempts.find((a) => a.tool === 'confluence-search').status).toBe('error')
    expect(manifest.attempts.some((a) => a.tool === 'confluence-export')).toBe(false)
  })

  it('NEVER resolves real credentials even when a fetchImpl IS injected', async () => {
    const execFile = () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' })
    await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'Sorting')]),
      // confluenceConfig deliberately omitted
    })
    expect(resolveConfluenceReadConfig).not.toHaveBeenCalled()
  })

  it('every subprocess call receives an argv ARRAY, never a shell string', async () => {
    const seenArgvTypes = []
    const execFile = (command, args) => {
      seenArgvTypes.push(Array.isArray(args))
      return { status: 0, stdout: '## Sources\n\n', stderr: '' }
    }
    await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: null,
    })
    expect(seenArgvTypes.length).toBeGreaterThan(0)
    expect(seenArgvTypes.every(Boolean)).toBe(true)
  })

  // `fetchImpl` is a SEAM, not a gate — `confluenceConfig` is the gate. An
  // earlier revision gated on fetchImpl instead, which looked safe but
  // silently disabled Confluence discovery in production: the phase-2.5 and
  // refine call sites pass an execFile and (now) a config, but never a
  // fetchImpl, relying on read-client's own `fetchImpl = fetch` default
  // exactly as fetchAllowlistedArtifact does for the HTTP leg. This pins that
  // a configured caller still searches without injecting a fetchImpl, so the
  // gate cannot regress back onto fetchImpl unnoticed.
  it('a configured caller still issues the search when no fetchImpl is injected (fetchImpl is a seam, not the gate)', async () => {
    let searchCalls = 0
    const execFile = () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      searchPages: async (args) => { searchCalls += 1; return { rows: [{ id: '424242', title: 'Sorting', excerpt: '' }] } },
      // no fetchImpl — read-client would fall through to its own `fetch` default
    })
    expect(searchCalls).toBe(1)
    expect(manifest.attempts.find((a) => a.tool === 'confluence-search').status).toBe('ok')
  })

  it('confluence search is never issued when no credentials are supplied, and records an "error" attempt', async () => {
    let searchCalls = 0
    const execFile = () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: null,
      fetchImpl: async () => { throw new Error('must not be called') },
      searchPages: async () => { searchCalls += 1; return { rows: [] } },
    })
    expect(searchCalls).toBe(0)
    expect(manifest.attempts.find((a) => a.tool === 'confluence-search').status).toBe('error')
  })

  it('confluence search returning zero rows records an "empty" attempt, never guesses, and export is never invoked', async () => {
    const execFile = scriptedExecFile({
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([]),
    })
    const searchAttempt = manifest.attempts.find((a) => a.tool === 'confluence-search')
    expect(searchAttempt.status).toBe('empty')
    expect(searchAttempt.argv).toEqual([
      'searchPages', '--cql', 'type = page AND siteSearch ~ "Sorting"', '--limit', '25',
    ])
    expect(manifest.attempts.some((a) => a.tool === 'confluence-export')).toBe(false)
  })

  it('a Confluence search transport/API failure records an "error" attempt rather than throwing', async () => {
    const execFile = scriptedExecFile({
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: async () => ({ status: 500, ok: false, statusText: 'Server Error', headers: new Headers() }),
    })
    expect(manifest.attempts.find((a) => a.tool === 'confluence-search').status).toBe('error')
    expect(manifest.attempts.some((a) => a.tool === 'confluence-export')).toBe(false)
  })

  // The adapter is DESIGNED to refuse often, so an ambiguous receipt that only
  // says "error" gives an operator nothing to act on. The candidate ids are
  // computed by classifyPageIdCandidates anyway, and are now trustworthy
  // structured page ids (from row.id) rather than regex noise — so forwarding
  // them turns "it refused" into "it refused, here are the pages it saw",
  // which is what lets a human narrow the legacy_reference by hand.
  it('confluence search returning an ambiguous match (>1 row) records "error" AND the candidate page ids, never guesses', async () => {
    const execFile = scriptedExecFile({
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([
        confluenceRow('424242', 'Sorting Options', 'How to configure sorting on a grid.'),
        confluenceRow('555555', 'Sorting Overview', 'General sorting behavior across report types.'),
      ]),
    })
    const searchAttempt = manifest.attempts.find((a) => a.tool === 'confluence-search')
    expect(searchAttempt.status).toBe('error')
    expect(searchAttempt.reason).toBe('ambiguous')
    expect(searchAttempt.candidate_page_ids).toEqual(['424242', '555555'])
    expect(manifest.attempts.some((a) => a.tool === 'confluence-export')).toBe(false)
  })

  // Step 9 has to report WHY evidence acquisition failed. A single bare
  // `status: 'error'` collapsed "no credentials", "401", "network down" and
  // "bad CQL" into one indistinguishable receipt — strictly less signal than
  // the old subprocess path, which at least carried a real exit code.
  it('discriminates the config gate declining ("no-config") from the call throwing ("transport")', async () => {
    const execFile = () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' })

    const noConfig = await runCapabilityFetch({
      reference: 'Sorting', runDir: join(dir, 'run-a'), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: null,
    })
    const noConfigAttempt = noConfig.manifest.attempts.find((a) => a.tool === 'confluence-search')
    expect(noConfigAttempt.status).toBe('error')
    expect(noConfigAttempt.reason).toBe('no-config')
    expect(noConfigAttempt.http_status).toBeNull()

    const threw = await runCapabilityFetch({
      reference: 'Sorting', runDir: join(dir, 'run-b'), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      searchPages: async () => { throw new Error('network unreachable') },
    })
    const threwAttempt = threw.manifest.attempts.find((a) => a.tool === 'confluence-search')
    expect(threwAttempt.status).toBe('error')
    expect(threwAttempt.reason).toBe('transport')
    expect(threwAttempt.http_status).toBeNull()
  })

  // Driven through the REAL read client (searchPages is not faked here), so
  // this also pins the assumption that read-client.mjs:62 renders the status
  // into its thrown message. If that format ever changes, http_status quietly
  // degrades to null (reason stays the truthful 'transport') and THIS test is
  // what surfaces the change rather than a silently wrong receipt.
  it('records the HTTP status on an auth failure, so a 401 is distinguishable from an unreachable host', async () => {
    const execFile = scriptedExecFile({
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: async () => ({
        status: 401, ok: false, statusText: 'Unauthorized', headers: new Headers(),
      }),
    })
    const searchAttempt = manifest.attempts.find((a) => a.tool === 'confluence-search')
    expect(searchAttempt.status).toBe('error')
    expect(searchAttempt.reason).toBe('transport')
    expect(searchAttempt.http_status).toBe(401)
  })

  it('a successful or empty search carries no failure reason', async () => {
    const execFile = scriptedExecFile({
      'node skills/tavily-search/scripts/search.mjs Sorting --deep -n 10': () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
    })
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([]),
    })
    const searchAttempt = manifest.attempts.find((a) => a.tool === 'confluence-search')
    expect(searchAttempt.status).toBe('empty')
    expect(searchAttempt.reason).toBeNull()
    expect(searchAttempt.candidate_page_ids).toEqual([])
  })

  it('the export leg still honors env.CONFLUENCE_BIN for the export subprocess', async () => {
    const seenCommands = []
    const combinedExecFile = (command, args) => {
      seenCommands.push(command)
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      if (args[0] === 'export') {
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        mkdirSync(destDir, { recursive: true })
        writeFileSync(join(destDir, filename), '# Sorting\n\nExported body.\n')
        return { status: 0, stdout: '', stderr: '' }
      }
      throw new Error(`unexpected: ${command} ${args.join(' ')}`)
    }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      env: { CONFLUENCE_BIN: 'confl-custom' },
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'Sorting')]),
    })
    expect(seenCommands).toContain('confl-custom')
    const exportAttempt = manifest.attempts.find((a) => a.tool === 'confluence-export')
    expect(exportAttempt.status).toBe('ok')
    expect(exportAttempt.argv[0]).toBe('confl-custom')
  })

  // Task 2's core case: the lane's input is a `legacy_reference` PHRASE, not a
  // page title. "MicroStrategy Web History List subscription" never equals
  // any real page title verbatim, so the old exact-title `find` adapter could
  // never resolve it. A full-text CQL search matches a differently-titled page
  // whose title/body merely mentions the phrase's terms.
  //
  // The row's excerpt deliberately carries a build number: this is also the
  // review Finding 1 repro at the integration level, proving the fix holds end
  // to end and not just in the pure classifier.
  it('resolves a page id for a phrase that is NOT an exact page title, via full-text search', async () => {
    const reference = 'MicroStrategy Web History List subscription'
    const seenUrls = []
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      if (command === 'confluence' && args[0] === 'export') {
        const destDir = args[args.indexOf('--dest') + 1]
        const filename = args[args.indexOf('--file') + 1]
        mkdirSync(destDir, { recursive: true })
        writeFileSync(join(destDir, filename), '# History List Subscriptions\n\nExported body.\n')
        return { status: 0, stdout: '', stderr: '' }
      }
      throw new Error(`unexpected: ${command} ${args.join(' ')}`)
    }
    const fetchImpl = async (url, options) => {
      seenUrls.push(String(url))
      return makeConfluenceSearchFetch([
        confluenceRow('424242', 'History List Subscriptions', 'Supported since build 11060700 for subscription delivery.'),
      ])(url, options)
    }
    const { manifest } = await runCapabilityFetch({
      reference, runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG, fetchImpl,
    })
    // The phrase reached Confluence as a full-text CQL query, not a title lookup.
    const searchUrl = new URL(seenUrls.find((u) => u.includes('/content/search')))
    expect(searchUrl.searchParams.get('cql')).toBe(`type = page AND siteSearch ~ "${reference}"`)

    const searchAttempt = manifest.attempts.find((a) => a.tool === 'confluence-search')
    expect(searchAttempt.status).toBe('ok')
    const exportAttempt = manifest.attempts.find((a) => a.tool === 'confluence-export')
    expect(exportAttempt.status).toBe('ok')
    expect(exportAttempt.query_or_url).toBe('424242')
  })

  it('a unique confluence page id invokes export (never `read`) with the exact documented argv, and hashes the normalized flat-export bytes', async () => {
    // exportPageMarkdown calls spawnSyncFn('confluence', ['export', ...]); intercept
    // by command+argv[0] instead of a fixed dest/file (those are runner-chosen).
    const seenExportArgs = []
    const combinedExecFile = (command, args) => {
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
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'Sorting', 'Sorting reference page.')]),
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
    // A grounded artifact carries no failure reason.
    expect(exportAttempt.reason).toBeNull()
  })

  it('exercises a NESTED confluence-cli export layout through normalizeExport and hashes the normalized bytes', async () => {
    const combinedExecFile = (command, args) => {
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
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'My Nested Title')]),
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

  // confluence-export is the OTHER grounding tool (GROUNDING_TOOLS =
  // {confluence-export, http-fetch}), so a silent failure here is exactly as
  // blinding as the http-fetch blind spot the first live canary run exposed.
  it('a failing export records "error" WITH a reason and no artifact, and the search receipt is preserved', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      if (command === 'confluence' && args[0] === 'export') return { status: 1, stdout: '', stderr: 'confluence: 404 Not Found' }
      throw new Error('unexpected')
    }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'Sorting')]),
    })
    const searchAttempt = manifest.attempts.find((a) => a.tool === 'confluence-search')
    const exportAttempt = manifest.attempts.find((a) => a.tool === 'confluence-export')
    expect(searchAttempt.status).toBe('ok')
    expect(exportAttempt.status).toBe('error')
    expect(exportAttempt.reason).toBe('export-failed')
    expect(exportAttempt.artifact).toBeNull()
    expect(exportAttempt.artifact_sha256).toBeNull()
  })

  // The one export failure that IS safely discriminable, and a genuinely
  // different operator action: the CLI exited 0 but produced no file, i.e. an
  // export-layout/normalization problem on our side — as opposed to
  // 'export-failed', which points at auth/404/permission in the environment.
  // Driven through the REAL exportPageMarkdown so the marker it matches is the
  // one read-client.mjs:175 actually constructs, not a fixture of my own.
  it('an export that exits 0 but writes nothing is distinguishable from an export that failed', async () => {
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      // Exit 0, but write no file at all — normalizeExport finds nothing.
      if (command === 'confluence' && args[0] === 'export') return { status: 0, stdout: '', stderr: '' }
      throw new Error('unexpected')
    }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl: makeConfluenceSearchFetch([confluenceRow('424242', 'Sorting')]),
    })
    const exportAttempt = manifest.attempts.find((a) => a.tool === 'confluence-export')
    expect(exportAttempt.status).toBe('error')
    expect(exportAttempt.reason).toBe('export-empty')
    expect(exportAttempt.artifact).toBeNull()
  })

  it('tavily attempt: canonical result URLs are extracted and recorded, with a raw captured excerpt artifact', async () => {
    const md = [
      '## Sources', '', '- **KB Title**', '  https://community.strategy.com/article/KB1', '  preview text', '',
    ].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const { manifest, fetchRoot } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: [], // suppress HTTP hydration for this test
      confluenceConfig: null, // Confluence leg not under test here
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

  // Tavily cwd bug (capability-evidence-acquisition plan, Step 1): the Tavily
  // subprocess argv carries a RELATIVE script path
  // ('skills/tavily-search/scripts/search.mjs'), which node.js resolves
  // against the child process's cwd. Nothing in this lane ever sets a cwd, so
  // when the orchestrator runs from any directory other than the repo root,
  // the real subprocess would die with MODULE_NOT_FOUND — a failure this lane
  // currently swallows into an empty `urls: []` result (see the "tavily
  // nonzero exit" test above) instead of surfacing loudly. Pinning the
  // options object handed to the injected execFile is the true system
  // boundary: it proves the fix without spawning a real subprocess or
  // touching the network.
  it('Tavily execFile call receives cwd set to the repo root, so the relative script path resolves regardless of the caller\'s process.cwd()', async () => {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
    const seenTavilyOptions = []
    const combinedExecFile = (command, args, options) => {
      if (command === 'node') {
        seenTavilyOptions.push(options)
        return { status: 0, stdout: '## Sources\n\n', stderr: '' }
      }
      throw new Error('unexpected')
    }
    await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
    })
    expect(seenTavilyOptions).toHaveLength(1)
    expect(seenTavilyOptions[0]).toMatchObject({ cwd: repoRoot })
  })

  it('atomically writes the manifest with owner:"orchestrator" and no leftover temp files', async () => {
    const combinedExecFile = (command, args) => {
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

// Every test here pins `confluenceConfig: null` — the Confluence leg is not
// under test, and declaring "no credentials" keeps its REST search from
// reaching these HTTP-hydration fakes (or, worse, resolving the developer's
// real ~/.confluence-cli/config.json and building a live URL against it).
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
      allowOrigins: ['strategy.com'], fetchImpl, lookup, confluenceConfig: null,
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
      allowOrigins: ['strategy.com'], fetchImpl, lookup, confluenceConfig: null,
    })
    expect(calls).toBe(10)
    expect(manifest.attempts.filter((a) => a.tool === 'http-fetch')).toHaveLength(10)
  })

  it('stops issuing new fetches once the accepted-bytes cap is hit; already-issued ones still complete', async () => {
    const sourceLines = Array.from({ length: 4 }, (_, i) => `- **T${i}**\n  https://community.strategy.com/p${i}\n`)
    const md = ['## Sources', '', ...sourceLines].join('\n')
    const combinedExecFile = (command, args) => {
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
      allowOrigins: ['strategy.com'], fetchImpl, lookup, confluenceConfig: null,
      maxHttpTotalBytes: 45, // first fetch (30 bytes) fits; cap trips before a 3rd
    })
    const httpAttempts = manifest.attempts.filter((a) => a.tool === 'http-fetch')
    expect(httpAttempts.length).toBeLessThan(4)
    expect(httpAttempts.length).toBeGreaterThanOrEqual(1)
  })

  it('a non-allowlisted domain from Tavily is never fetched', async () => {
    const md = ['## Sources', '', '- **Evil**', '  https://evil.example/x', ''].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    let called = false
    const fetchImpl = async () => { called = true; throw new Error('must never be called') }
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup: async () => [{ address: '203.0.113.10', family: 4 }],
      confluenceConfig: null,
    })
    expect(called).toBe(false)
    expect(manifest.attempts.filter((a) => a.tool === 'http-fetch')).toHaveLength(0)
  })

  // Task 3: the DEFAULT allowlist (no `allowOrigins` override — the shape
  // every real phase-2.5/refine call site uses) must widen to admit
  // microstrategy.com, since that is where the legacy MicroStrategy Web
  // documentation this lane researches actually lives. Pre-fix, the default
  // is `['strategy.com']` alone, so the microstrategy.com and
  // www2.microstrategy.com URLs below would be silently dropped before
  // fetchImpl is ever called — this test fails RED against that default.
  // The existing `community.strategy.com` coverage and the two lookalike
  // rejections (`notmicrostrategy.com`, `evil-microstrategy.com.attacker.net`)
  // must be unaffected by the widening.
  it('the DEFAULT allowlist (no override) admits microstrategy.com and its subdomains without narrowing existing strategy.com coverage or admitting lookalikes', async () => {
    const md = [
      '## Sources', '',
      '- **Legacy Web Doc**', '  https://microstrategy.com/documentation/webhistorylist', '',
      '- **Legacy Web Doc Mirror**', '  https://www2.microstrategy.com/producthelp/webhistorylist', '',
      '- **Existing Community Coverage**', '  https://community.strategy.com/article/KB1', '',
      '- **Lookalike**', '  https://notmicrostrategy.com/x', '',
      '- **Suffix Smuggle**', '  https://evil-microstrategy.com.attacker.net/x', '',
    ].join('\n')
    const combinedExecFile = (command, args) => {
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
      reference: 'History List subscription', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile,
      now: makeClock(), fetchImpl, lookup, confluenceConfig: null,
      // Deliberately NO `allowOrigins` override — this exercises the
      // function's own default parameter, which is the exact thing Task 3
      // changes.
    })
    expect(fetchedUrls).toEqual([
      'https://community.strategy.com/article/KB1',
      'https://microstrategy.com/documentation/webhistorylist',
      'https://www2.microstrategy.com/producthelp/webhistorylist',
    ])
    const httpAttempts = manifest.attempts.filter((a) => a.tool === 'http-fetch')
    expect(httpAttempts).toHaveLength(3)
    expect(httpAttempts.every((a) => a.status === 'ok')).toBe(true)
  })

  // FIELD EVIDENCE (round 5): this is the exact shape of the first live canary
  // run. The machine sat behind corporate split-horizon DNS, so a legitimate
  // public docs host resolved to an RFC1918 address and the SSRF guard
  // correctly refused. fetchAllowlistedArtifact returned
  // {ok:false, error:{code:'CAPABILITY_FETCH_PRIVATE_ADDRESS'}} — and
  // runHttpAdapters threw the code away, leaving `reason: null`. Diagnosing a
  // one-line answer took a deep dive with hand-instrumentation. Note this very
  // test existed and passed throughout: asserting only `status === 'error'`
  // could never have caught a dropped reason.
  it('a rejected HTTP fetch records the REAL refusal code (private address), not a bare "error"', async () => {
    const md = ['## Sources', '', '- **Internal**', '  https://community.strategy.com/internal', ''].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const fetchImpl = async () => ({ status: 200, headers: new Headers({ 'content-type': 'text/html' }), body: null })
    const lookup = async () => [{ address: '169.254.169.254', family: 4 }]
    const { manifest, fetchRoot } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup, confluenceConfig: null,
    })
    const httpAttempt = manifest.attempts.find((a) => a.tool === 'http-fetch')
    expect(httpAttempt.status).toBe('error')
    expect(httpAttempt.reason).toBe('CAPABILITY_FETCH_PRIVATE_ADDRESS')
    expect(httpAttempt.artifact).toBeNull()
    expect(readdirSync(fetchRoot).some((f) => f.endsWith('.http.artifact'))).toBe(false)
  })

  // The three conclusions Step 9 must tell apart: "the SSRF guard refused a
  // private-resolving host" (above) vs "the page 404'd" (here) vs "the content
  // type was wrong" (below). Each is a different answer to "does evidence
  // exist?", and all three were previously the same receipt.
  it('an HTTP error carries both the refusal code and the real HTTP status', async () => {
    const md = ['## Sources', '', '- **Gone**', '  https://community.strategy.com/gone', ''].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const fetchImpl = async () => ({ status: 404, headers: new Headers({ 'content-type': 'text/html' }), body: null })
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }]
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup, confluenceConfig: null,
    })
    const httpAttempt = manifest.attempts.find((a) => a.tool === 'http-fetch')
    expect(httpAttempt.status).toBe('error')
    expect(httpAttempt.reason).toBe('CAPABILITY_FETCH_HTTP_ERROR')
    expect(httpAttempt.http_status).toBe(404)
  })

  it('a disallowed content type is distinguishable from a network refusal', async () => {
    const md = ['## Sources', '', '- **Pdf**', '  https://community.strategy.com/manual.pdf', ''].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const fetchImpl = async () => ({ status: 200, headers: new Headers({ 'content-type': 'application/pdf' }), body: null })
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }]
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup, confluenceConfig: null,
    })
    const httpAttempt = manifest.attempts.find((a) => a.tool === 'http-fetch')
    expect(httpAttempt.reason).toBe('CAPABILITY_FETCH_CONTENT_TYPE_DISALLOWED')
  })

  it('a successful HTTP fetch carries no failure reason', async () => {
    const md = ['## Sources', '', '- **Ok**', '  https://community.strategy.com/ok', ''].join('\n')
    const combinedExecFile = (command, args) => {
      if (command === 'node') return { status: 0, stdout: md, stderr: '' }
      throw new Error('unexpected')
    }
    const fetchImpl = async () => ({
      status: 200,
      headers: new Headers({ 'content-type': 'text/html' }),
      body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('<html>ok</html>')); c.close() } }),
    })
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }]
    const { manifest } = await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      allowOrigins: ['strategy.com'], fetchImpl, lookup, confluenceConfig: null,
    })
    const httpAttempt = manifest.attempts.find((a) => a.tool === 'http-fetch')
    expect(httpAttempt.status).toBe('ok')
    expect(httpAttempt.reason).toBeNull()
    expect(httpAttempt.http_status).toBeNull()
  })
})

describe('runCapabilityFetch — trust anchor pin (ADR 0025 §4)', () => {
  it('runs entirely through the injected execFile/fetchImpl — no real subprocess or network object is ever touched by this module', async () => {
    // If runCapabilityFetch ever fell back to a real child_process/fetch call,
    // this test's fakes (which throw on unexpected input) would either never be
    // hit (leaving the assertions below false) or a real network/process call
    // would hang/error in this sandboxed test environment. Reaching a clean
    // return with only the fakes invoked is the pin.
    let confluenceSearchCalls = 0
    let tavilyCalls = 0
    const combinedExecFile = (command) => {
      if (command === 'node') { tavilyCalls += 1; return { status: 0, stdout: '## Sources\n\n', stderr: '' } }
      throw new Error(`unexpected real-looking call: ${command}`)
    }
    const fetchImpl = async (url, options) => {
      confluenceSearchCalls += 1
      return makeConfluenceSearchFetch([])(url, options)
    }
    await runCapabilityFetch({
      reference: 'Sorting', runDir: runDir(), featureId: 'BCIN-1', execFile: combinedExecFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG, fetchImpl,
    })
    expect(confluenceSearchCalls).toBe(1)
    expect(tavilyCalls).toBe(1)
  })

  // The read client is the sanctioned Confluence path (the same module this
  // lane already imports exportPageMarkdown from). Pinning that the adapter
  // calls searchPages — rather than re-deriving a query or shelling the
  // unpinned confluence-cli — is what keeps discovery on the REST API's
  // structured rows.
  it('discovery goes through the sanctioned read client searchPages, with the built CQL and a bounded limit', async () => {
    const seen = []
    const execFile = () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' })
    const fetchImpl = async () => { throw new Error('searchPages is faked; fetchImpl must not be reached') }
    await runCapabilityFetch({
      reference: 'History List subscription', runDir: runDir(), featureId: 'BCIN-1', execFile, now: makeClock(),
      confluenceConfig: TEST_CONFLUENCE_CONFIG,
      fetchImpl,
      searchPages: async (args) => { seen.push(args); return { rows: [] } },
    })
    expect(seen).toHaveLength(1)
    expect(seen[0].cql).toBe('type = page AND siteSearch ~ "History List subscription"')
    expect(seen[0].limit).toBe(25)
    expect(seen[0].config).toBe(TEST_CONFLUENCE_CONFIG)
    expect(seen[0].fetchImpl).toBe(fetchImpl)
    // The lane's own timeout budget is carried into the search, rather than
    // silently inheriting fetchWithPolicy's larger 60s default.
    expect(seen[0].signal).toBeInstanceOf(AbortSignal)
  })
})

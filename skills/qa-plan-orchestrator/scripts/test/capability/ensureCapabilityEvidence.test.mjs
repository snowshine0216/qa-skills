// Item 5.3/5.4 (plan 2026-07-16-parity-capability-gaps-remediation.md; ADR
// 0025 §4/§5). `ensureCapabilityEvidence` is the shared fresh/refine
// capability-evidence PREPARATION step: it decides which of four stages a run
// is at (local / fetch-prepared / draft-adopted / unreachable) and never
// dispatches an agent itself — dispatch is the caller's job because
// `runSingleAgent` throws `OrchestratorSpawnSignal` as control flow (see
// runPhase2_5.mjs's wiring for that half).
//
// `renderCapabilityDraftPrompt` is the companion renderer that inlines bounded
// manifest excerpts into the draft-resolver's prompt, bounded at 128 KiB per
// artifact / 1.5 MiB total, and fails typed rather than shipping an
// empty-evidence prompt when nothing fits.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

// Credential resolution is a REAL disk read of ~/.confluence-cli/config.json
// on any developer machine that has the confluence CLI configured. Spying on
// it here (the true system boundary) is what lets the suite assert the
// negative: library code must never reach for real credentials on its own.
// This mock must be declared before the module under test is imported.
vi.mock('../../../../../lib/confluence/read-config.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, resolveConfluenceReadConfig: vi.fn(actual.resolveConfluenceReadConfig) }
})
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'

import { ensureCapabilityEvidence, renderCapabilityDraftPrompt, describeCapabilityFetchFailure, resolvedCapabilityMatrixState, resolveCapabilityFetchExecFile, resolveCapabilityFetchConfluenceConfig } from '../../lib/capability/ensureCapabilityEvidence.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { deriveCapabilitySlug } from '../../lib/capability/capabilityFetchRunner.mjs'
import { hashCapabilityReference, normalizeReference } from '../../lib/featureRouting/featureTypeRouting.mjs'
import { persistFeatureDecision, readParityShard } from '../../lib/capability/parityMapStore.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ensure-cap-evidence-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

// Task 5 round 2 (reviewer "Note only"): capability DISCOVERY reads
// <KNOWLEDGE_DIR>/_catalog.json, and resolveKnowledgeDir falls back to the
// REAL committed knowledge/ tree whenever a caller's env omits KNOWLEDGE_DIR.
// Before discovery existed, nothing in this module read the catalog, so tests
// here had no reason to isolate it.
//
// Every test below that reaches discovery (no local article + no fetch
// manifest) therefore passes KNOWLEDGE_DIR explicitly. Verified, and the
// reason this is not merely tidiness: this suite's shared REFERENCE
// ("Developer Report Editor > Data > Sorting") scores 0.60 / overlap 3 against
// the real capability-matrix-advanced-sort entry — it CLEARS the overlap floor
// and is rejected by the 0.75 threshold ALONE. Left implicit, an unrelated
// future threshold change (or a new real corpus entry) would silently turn
// these into discovery halts. The coupling is made explicit here rather than
// left load-bearing on a constant these tests never mention.
//
// A per-call empty dir, NOT a global vitest setup file: an earlier round tried
// defaulting KNOWLEDGE_DIR globally and broke refine.pendingReviewNotice /
// refine.spineResolve, which deliberately inherit the real knowledge tree.
const emptyKnowledgeEnv = () => ({ KNOWLEDGE_DIR: mkdtempSync(join(dir, 'no-catalog-')) })

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

const FEATURE_ID = 'BCIN-9001'
const REFERENCE = 'Developer Report Editor > Data > Sorting'
const SLUG = deriveCapabilitySlug(REFERENCE)

function runDirFor() { return join(dir, 'run') }
function contextDir() { return join(runDirFor(), 'context') }
function manifestPathFor() { return join(contextDir(), `capability_fetch_manifest_${FEATURE_ID}.json`) }
function draftPathFor() { return join(contextDir(), `capability_matrix_draft_${FEATURE_ID}.md`) }
function fetchRootFor() { return join(contextDir(), `capability_fetch_${FEATURE_ID}`) }

function baseDecision(overrides = {}) {
  return {
    feature_type: 'parity-port',
    legacy_reference: REFERENCE,
    capability_applicability: 'required',
    decided: true,
    source: 'operator-declaration',
    diagnostics: [],
    ...overrides,
  }
}

function buildDecisionContext({ mapDir, capabilityMatrixPaths = [], capabilitySlug = null, mapEntry = null, decision = baseDecision() } = {}) {
  return { ok: true, mapDir, mapEntry, decision, capabilitySlug, capabilityGatedReason: null, capabilityMatrixPaths }
}

const ARTIFACT_TEXT = [
  '# Advanced Sorting',
  '',
  'The grid metric position control offers Top and Bottom placement for row and column sorts.',
  'Sorting supports 1, 2, or 3 attributes on the rows axis in the worked example.',
].join('\n')

function writeManifestFixture({ attempts, artifactFilename = 'att-2-confluence-424242.page.md', artifactText = ARTIFACT_TEXT }) {
  mkdirSync(fetchRootFor(), { recursive: true })
  writeFileSync(join(fetchRootFor(), artifactFilename), artifactText)
  const manifest = { schema_version: 1, owner: 'orchestrator', reference: REFERENCE, attempts }
  mkdirSync(contextDir(), { recursive: true })
  writeFileSync(manifestPathFor(), JSON.stringify(manifest, null, 2))
  return manifest
}

const OK_EXPORT_ATTEMPT = (overrides = {}) => ({
  attempt_id: 'att-2', tool: 'confluence-export', argv: ['confluence', 'export', '424242'],
  started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: '424242',
  result_urls: [], effective_url: null, artifact_id: 'att-2',
  artifact: 'att-2-confluence-424242.page.md', artifact_sha256: sha256(ARTIFACT_TEXT),
  ...overrides,
})

const TAVILY_ATTEMPT = (overrides = {}) => ({
  attempt_id: 'att-3', tool: 'tavily', argv: ['node', 'search.mjs'],
  started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: REFERENCE,
  result_urls: ['https://community.strategy.com/x'], effective_url: null, artifact_id: 'att-3',
  artifact: 'att-3-tavily.md', artifact_sha256: sha256('tavily excerpt'),
  ...overrides,
})

function buildDraftText({ status = 'reviewed', slug = SLUG, sourceToken = 'receipt:att-2#att-2', assertionSpan = 'The grid metric position control offers Top and Bottom placement' } = {}) {
  const frontmatter = [
    'title: Capability Matrix — Test',
    'type: domain',
    'tags: [capability-matrix, test]',
    `source: legacy-capability-research/${slug}`,
    `status: ${status}`,
  ].join('\n')
  return [
    `---\n${frontmatter}\n---`,
    '',
    'Body text for the article.',
    '',
    '## Capability matrix',
    '',
    '```',
    ['id: grid-metric-position', 'values: Top | Bottom', 'axes: -', `source: ${sourceToken}`].join('\n'),
    '```',
    '',
    '## Unconfirmed',
    '',
    '',
    '## Evidence bindings',
    '',
    '| stanza_id | value | receipt_token | assertion_span |',
    '| --- | --- | --- | --- |',
    `| grid-metric-position | Top | ${sourceToken} | ${assertionSpan} |`,
    `| grid-metric-position | Bottom | ${sourceToken} | ${assertionSpan} |`,
    '',
  ].join('\n')
}

async function seedRequiredDecision(mapDir, reference = REFERENCE) {
  return persistFeatureDecision(mapDir, FEATURE_ID, {
    feature_type: 'parity-port', legacy_reference: reference, capability_applicability: 'required',
  })
}

const scriptedExecFile = (plan) => (command, args) => {
  const key = [command, ...args].join(' ')
  const handler = plan[key]
  if (!handler) throw new Error(`scriptedExecFile: no plan entry for "${key}"`)
  return handler()
}

const EMPTY_FETCH_EXEC_FILE = scriptedExecFile({
  [`confluence find ${REFERENCE}`]: () => ({ status: 0, stdout: 'no matches', stderr: '' }),
  [`node skills/tavily-search/scripts/search.mjs ${REFERENCE} --deep -n 10`]: () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' }),
})

// ---- stage: local ---------------------------------------------------------

describe('ensureCapabilityEvidence — stage "local"', () => {
  it('a usable local article with status:draft surfaces a pendingReview marker, no fetch/manifest involved', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const domainDir = join(knowledgeDir, 'domain')
    mkdirSync(domainDir, { recursive: true })
    const articlePath = join(domainDir, `${SLUG}.md`)
    writeFileSync(articlePath, buildDraftText({ status: 'draft' }))

    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map'), capabilityMatrixPaths: [articlePath], capabilitySlug: SLUG })
    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir } })

    expect(result.stage).toBe('local')
    expect(result.fetchManifestPath).toBeNull()
    expect(result.article.readStatus).toBe('ok')
    expect(result.pendingReview).toEqual({ slug: SLUG, path: articlePath })
    expect(existsSync(manifestPathFor())).toBe(false)
  })

  it('a usable local REVIEWED article has no pendingReview', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const domainDir = join(knowledgeDir, 'domain')
    mkdirSync(domainDir, { recursive: true })
    const articlePath = join(domainDir, `${SLUG}.md`)
    writeFileSync(articlePath, buildDraftText({ status: 'reviewed' }))

    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map'), capabilityMatrixPaths: [articlePath], capabilitySlug: SLUG })
    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID })

    expect(result.stage).toBe('local')
    expect(result.pendingReview).toBeNull()
  })
})

// ---- one draft lifecycle: local vs remote pendingReview shape pin --------

describe('ensureCapabilityEvidence — one draft lifecycle (delta 3, no origin field)', () => {
  it('a restored historical LOCAL draft and a freshly remote-built draft produce byte-identical pendingReview SHAPE', async () => {
    // Local restored draft.
    const knowledgeDirLocal = join(dir, 'knowledge-local')
    mkdirSync(join(knowledgeDirLocal, 'domain'), { recursive: true })
    const localArticlePath = join(knowledgeDirLocal, 'domain', `${SLUG}.md`)
    writeFileSync(localArticlePath, buildDraftText({ status: 'draft' }))
    const localDecisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map-local'), capabilityMatrixPaths: [localArticlePath], capabilitySlug: SLUG })
    const localResult = await ensureCapabilityEvidence({ decisionContext: localDecisionContext, runDir: join(dir, 'run-local'), featureId: FEATURE_ID })

    // Remote-built draft, adopted via the fetch/validate/persist path.
    const mapDirRemote = join(dir, 'parity-map-remote')
    await seedRequiredDecision(mapDirRemote)
    const knowledgeDirRemote = join(dir, 'knowledge-remote')
    const runDirRemote = join(dir, 'run-remote')
    mkdirSync(join(runDirRemote, 'context'), { recursive: true })
    writeManifestFixtureAt(runDirRemote, { attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()] })
    writeFileSync(join(runDirRemote, 'context', `capability_matrix_draft_${FEATURE_ID}.md`), buildDraftText({ status: 'reviewed' }))
    const remoteDecisionContext = buildDecisionContext({ mapDir: mapDirRemote, capabilityMatrixPaths: [], capabilitySlug: null })
    const remoteResult = await ensureCapabilityEvidence({ decisionContext: remoteDecisionContext, runDir: runDirRemote, featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDirRemote } })

    expect(localResult.stage).toBe('local')
    expect(remoteResult.stage).toBe('draft-adopted')
    expect(Object.keys(localResult.pendingReview).sort()).toEqual(['path', 'slug'])
    expect(Object.keys(remoteResult.pendingReview).sort()).toEqual(['path', 'slug'])
    expect(localResult.pendingReview).not.toHaveProperty('origin')
    expect(remoteResult.pendingReview).not.toHaveProperty('origin')
  })
})

function writeManifestFixtureAt(runDir, { attempts, artifactFilename = 'att-2-confluence-424242.page.md', artifactText = ARTIFACT_TEXT }) {
  const fetchRoot = join(runDir, 'context', `capability_fetch_${FEATURE_ID}`)
  mkdirSync(fetchRoot, { recursive: true })
  writeFileSync(join(fetchRoot, artifactFilename), artifactText)
  const manifest = { schema_version: 1, owner: 'orchestrator', reference: REFERENCE, attempts }
  writeFileSync(join(runDir, 'context', `capability_fetch_manifest_${FEATURE_ID}.json`), JSON.stringify(manifest, null, 2))
  return manifest
}

// ---- discovery (Task 5) — proposal halts BEFORE the fetch lane -----------

describe('ensureCapabilityEvidence — capability discovery (Task 5) halts before the fetch lane', () => {
  function writeCatalog(knowledgeDir, entries) {
    mkdirSync(knowledgeDir, { recursive: true })
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ schema_version: 1, entries }))
  }

  // Tuned to overlap fully with REFERENCE ('Developer Report Editor > Data >
  // Sorting') so this test does not depend on the exact threshold constant —
  // every one of the reference's 5 tokens is corroborated.
  const MATCHING_ENTRY = {
    slug: 'capability-matrix-developer-sorting',
    title: 'Capability Matrix — Developer Report Editor Sorting',
    tags: ['capability-matrix', 'developer-report-editor', 'data', 'sorting'],
    status: 'draft',
  }

  it('a matching catalog entry HALTS (throws) naming the candidate, before any fetch manifest is written', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    writeCatalog(knowledgeDir, [MATCHING_ENTRY])
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })

    await expect(ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir },
    })).rejects.toThrow(/HALT_CAPABILITY_DISCOVERY_PROPOSED/)

    expect(existsSync(manifestPathFor())).toBe(false) // fetch lane never reached
  })

  it('the thrown halt names the exact re-declaration (including capability_matrix=<slug>) an operator would supply', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    writeCatalog(knowledgeDir, [MATCHING_ENTRY])
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })

    let caught
    try {
      await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir } })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeDefined()
    expect(caught.message).toContain(`capability_matrix=${MATCHING_ENTRY.slug}`)
    expect(caught.message).toContain(FEATURE_ID)
  })

  it('no matching entry -> discovery is a no-op, fetch-prepared proceeds exactly as before', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    writeCatalog(knowledgeDir, []) // catalog present but empty
    const execFile = (command, args) => EMPTY_FETCH_EXEC_FILE(command, args)
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })

    const result = await ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile, env: { KNOWLEDGE_DIR: knowledgeDir },
    })
    expect(result.stage).toBe('fetch-prepared')
  })

  it('an absent catalog (no _catalog.json at all) degrades to no-op, never blocks the fetch lane', async () => {
    const knowledgeDir = join(dir, 'knowledge-absent')
    const execFile = (command, args) => EMPTY_FETCH_EXEC_FILE(command, args)
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })

    const result = await ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile, env: { KNOWLEDGE_DIR: knowledgeDir },
    })
    expect(result.stage).toBe('fetch-prepared')
  })

  // Round 2, Important 1 (blast radius): discovery sat BEFORE
  // readManifestIfPresent, so a resumed run with an already-fetched,
  // already-validated draft re-halted and that draft could never be adopted if
  // the candidate was wrong. Discovery exists to avoid REDUNDANT research —
  // once research has already produced a manifest, it is moot. It now fires
  // only when there is no fetch generation yet.
  it('does NOT fire when a fetch manifest already exists — an already-researched draft is still adoptable', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    writeCatalog(knowledgeDir, [MATCHING_ENTRY]) // would otherwise halt
    const mapDir = join(dir, 'parity-map')
    await seedRequiredDecision(mapDir)
    writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()] })
    writeFileSync(draftPathFor(), buildDraftText({ status: 'reviewed' }))
    const decisionContext = buildDecisionContext({ mapDir, capabilityMatrixPaths: [] })

    const result = await ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir },
    })
    expect(result.stage).toBe('draft-adopted') // NOT a discovery halt
  })

  it('does NOT fire when a manifest exists but no draft yet (mid-research resume proceeds)', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    writeCatalog(knowledgeDir, [MATCHING_ENTRY])
    writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })

    const result = await ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir },
    })
    expect(result.stage).toBe('fetch-prepared')
  })

  // Step 3 live dispatch (ADR 0025 §4): the fetch try/catch here degrades a
  // GENUINE fetch failure to `unreachable` (CAPABILITY_FETCH_FAILED). It must
  // NOT do that to an OrchestratorSpawnSignal — that signal is the live
  // Confluence summarizer handing off to the orchestrator, and swallowing it
  // would silently skip the multi-hit summarizer and treat the run as evidence-
  // unreachable instead of waiting for the summary. Pins the re-throw guard.
  it('re-throws an OrchestratorSpawnSignal from the fetch (summarizer dispatch) instead of degrading to unreachable', async () => {
    const CONFLUENCE_CONFIG = {
      origin: 'env', baseUrl: 'https://example.atlassian.net', apiPath: '/wiki/rest/api',
      authType: 'basic', email: 'qa@example.com', token: 't',
    }
    const multiHitFetch = async (url) => {
      if (String(url).includes('/content/search')) {
        return {
          status: 200, ok: true, headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ results: [
            { content: { id: 'a', title: 'A' }, excerpt: 'ea' },
            { content: { id: 'b', title: 'B' }, excerpt: 'eb' },
          ], _links: {} }),
        }
      }
      throw new Error(`unexpected fetch: ${url}`)
    }
    const summarize = {
      select: async () => { throw new OrchestratorSpawnSignal('/run/context/.orch-confl-select.json') },
      summarize: async () => { throw new Error('unreachable — select threw first') },
    }
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map'), capabilityMatrixPaths: [] })

    await expect(ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID,
      execFile: (c, a) => EMPTY_FETCH_EXEC_FILE(c, a), confluenceConfig: CONFLUENCE_CONFIG,
      fetchImpl: multiHitFetch, summarize, env: emptyKnowledgeEnv(),
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    // And nothing was sealed to disk — the next --resume re-enters the fetch.
    expect(existsSync(manifestPathFor())).toBe(false)
  })

  // The livelock fix, end to end at this layer.
  it('a persisted rejection on the mapEntry suppresses the halt and reaches the fetch lane', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    writeCatalog(knowledgeDir, [MATCHING_ENTRY])
    const execFile = (command, args) => EMPTY_FETCH_EXEC_FILE(command, args)

    // Without the rejection: halts.
    const halting = buildDecisionContext({ mapDir: join(dir, 'parity-map') })
    await expect(ensureCapabilityEvidence({
      decisionContext: halting, runDir: runDirFor(), featureId: FEATURE_ID, execFile, env: { KNOWLEDGE_DIR: knowledgeDir },
    })).rejects.toThrow(/HALT_CAPABILITY_DISCOVERY_PROPOSED/)
    expect(existsSync(manifestPathFor())).toBe(false)

    // With the operator's rejection recorded on the shard: falls through.
    const rejected = buildDecisionContext({
      mapDir: join(dir, 'parity-map'),
      mapEntry: {
        feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required',
        capability_discovery_rejections: [{ slug: MATCHING_ENTRY.slug, reference_hash: hashCapabilityReference(REFERENCE) }],
      },
    })
    const result = await ensureCapabilityEvidence({
      decisionContext: rejected, runDir: runDirFor(), featureId: FEATURE_ID, execFile, env: { KNOWLEDGE_DIR: knowledgeDir },
    })
    expect(result.stage).toBe('fetch-prepared') // reached research, nothing bound
    expect(result.decisionContext.mapEntry.capability_matrix).toBeUndefined()
  })

  it('a resolved local article short-circuits BEFORE discovery is ever attempted (localStage wins regardless of catalog content)', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const domainDir = join(knowledgeDir, 'domain')
    mkdirSync(domainDir, { recursive: true })
    const articlePath = join(domainDir, `${SLUG}.md`)
    writeFileSync(articlePath, buildDraftText({ status: 'draft' }))
    // A catalog that WOULD propose something else entirely, to prove it is
    // never even consulted once a local article already resolves.
    writeCatalog(knowledgeDir, [MATCHING_ENTRY])

    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map'), capabilityMatrixPaths: [articlePath], capabilitySlug: SLUG })
    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir } })
    expect(result.stage).toBe('local')
  })
})

// ---- stage: fetch-prepared --------------------------------------------

describe('ensureCapabilityEvidence — stage "fetch-prepared"', () => {
  // REGRESSION (review round 3): this suite was fully offline before the
  // Confluence adapter moved to the REST read client — the Confluence leg went
  // through `execFile` only, and nothing here ever touched credentials. When
  // runCapabilityFetch began resolving a read-config internally whenever the
  // caller omitted `confluenceConfig`, this suite silently inherited a real
  // read of ~/.confluence-cli/config.json (ensureCapabilityEvidence never
  // threads that param, so there was no way to opt out). Nothing failed
  // because no fetchImpl is injected here, so the credentials were read into
  // memory and discarded — containment, not correctness. Resolving real
  // credentials must be an explicit act by an entry point, never a default
  // buried in library code.
  it('NEVER resolves real Confluence credentials — the fetch path must not read ~/.confluence-cli/config.json', async () => {
    const execFile = (command, args) => EMPTY_FETCH_EXEC_FILE(command, args)
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })
    const result = await ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile, now: () => '2026-07-16T00:00:00.000Z',
    })
    expect(result.stage).toBe('fetch-prepared')
    expect(resolveConfluenceReadConfig).not.toHaveBeenCalled()
  })

  it('first entry (no manifest, no draft) invokes the fetch runner exactly once and returns fetch-prepared', async () => {
    let calls = 0
    const execFile = (command, args) => { calls += 1; return EMPTY_FETCH_EXEC_FILE(command, args) }
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })
    const result = await ensureCapabilityEvidence({
      decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile, now: () => '2026-07-16T00:00:00.000Z',
    })

    expect(result.stage).toBe('fetch-prepared')
    expect(result.article).toBeNull()
    expect(result.pendingReview).toBeNull()
    expect(result.fetchManifestPath).toBe(manifestPathFor())
    expect(existsSync(manifestPathFor())).toBe(true)
    expect(calls).toBeGreaterThan(0)
  })

  it('a resume with an existing manifest but no draft yet does NOT re-fetch (manifest reuse)', async () => {
    let calls = 0
    const execFile = (command, args) => { calls += 1; return EMPTY_FETCH_EXEC_FILE(command, args) }
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })

    const env = emptyKnowledgeEnv() // reaches discovery — see emptyKnowledgeEnv's note
    const first = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile, env })
    expect(first.stage).toBe('fetch-prepared')
    const callsAfterFirst = calls
    expect(callsAfterFirst).toBeGreaterThan(0)

    const second = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile, env })
    expect(second.stage).toBe('fetch-prepared')
    expect(calls).toBe(callsAfterFirst) // no additional subprocess calls — the SAME manifest was reused
  })

  it('a corrupt existing manifest degrades to unreachable rather than silently re-fetching', async () => {
    mkdirSync(contextDir(), { recursive: true })
    writeFileSync(manifestPathFor(), '{ not valid json')
    let calls = 0
    const execFile = () => { calls += 1; return { status: 0, stdout: '', stderr: '' } }
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile })

    expect(result.stage).toBe('unreachable')
    expect(calls).toBe(0) // never re-fetches over a corrupt manifest
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

// ---- stage: draft-adopted -----------------------------------------------

describe('ensureCapabilityEvidence — stage "draft-adopted"', () => {
  it('validates, persists, and returns the FRESH map entry — never a stale pre-write snapshot', async () => {
    const mapDir = join(dir, 'parity-map')
    await seedRequiredDecision(mapDir)
    const knowledgeDir = join(dir, 'knowledge')
    writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()] })
    writeFileSync(draftPathFor(), buildDraftText({ status: 'reviewed' }))

    // The decisionContext passed IN carries a mapEntry with no capability_matrix yet
    // (capabilityMatrixPaths was empty, which is why we are in this branch at all).
    const staleMapEntrySnapshot = await readParityShard(mapDir, FEATURE_ID)
    expect(staleMapEntrySnapshot.capability_matrix).toBeUndefined()
    const decisionContext = buildDecisionContext({ mapDir, mapEntry: staleMapEntrySnapshot, capabilityMatrixPaths: [] })

    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir } })

    expect(result.stage).toBe('draft-adopted')
    expect(result.article.readStatus).toBe('ok')
    expect(result.pendingReview).toEqual({ slug: SLUG, path: join(knowledgeDir, 'domain', `${SLUG}.md`) })
    // The returned decisionContext.mapEntry must be the FRESH committed entry —
    // it now carries the just-written association, unlike the snapshot passed in.
    expect(result.decisionContext.mapEntry.capability_matrix).toBe(SLUG)
    expect(result.decisionContext.mapEntry.capability_reference_hash).toBe(hashCapabilityReference(normalizeReference(REFERENCE)))
    // And it matches exactly what is now on disk (never a pre-write snapshot).
    const onDisk = await readParityShard(mapDir, FEATURE_ID)
    expect(result.decisionContext.mapEntry).toEqual(onDisk)
  })

  it('the persisted article is forced to status:draft on disk regardless of the draft agent\'s claimed status', async () => {
    const mapDir = join(dir, 'parity-map')
    await seedRequiredDecision(mapDir)
    const knowledgeDir = join(dir, 'knowledge')
    writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    writeFileSync(draftPathFor(), buildDraftText({ status: 'reviewed' }))
    const decisionContext = buildDecisionContext({ mapDir, capabilityMatrixPaths: [] })

    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir } })

    const onDiskText = readFileSync(join(knowledgeDir, 'domain', `${SLUG}.md`), 'utf8')
    expect(onDiskText).toMatch(/^status: draft$/m)
    expect(result.article.reviewStatus).toBe('draft')
  })
})

// ---- stage: unreachable ---------------------------------------------------

describe('ensureCapabilityEvidence — stage "unreachable" (draft validation failure degrades cleanly)', () => {
  it('a draft whose stanza source is not a groundable receipt degrades to unreachable with loud warnings, nothing persisted', async () => {
    const mapDir = join(dir, 'parity-map')
    await seedRequiredDecision(mapDir)
    const knowledgeDir = join(dir, 'knowledge')
    writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()] })
    // Cites the Tavily attempt — discovery-only, can never ground a claim.
    writeFileSync(draftPathFor(), buildDraftText({ sourceToken: 'receipt:att-3#att-3' }))
    const decisionContext = buildDecisionContext({ mapDir, capabilityMatrixPaths: [] })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir } })

    expect(result.stage).toBe('unreachable')
    expect(result.pendingReview).toBeNull()
    expect(result.article.diagnostics.length).toBeGreaterThan(0)
    expect(warn).toHaveBeenCalled()
    expect(existsSync(join(knowledgeDir, 'domain', `${SLUG}.md`))).toBe(false)
    const shard = await readParityShard(mapDir, FEATURE_ID)
    expect(shard.capability_matrix).toBeUndefined()
    warn.mockRestore()
  })
})

// ---- resolveCapabilityFetchExecFile ----------------------------------------

// Task 4 (2026-07-17-capability-evidence-acquisition/plan.md), round 2: the
// lane is ON by default, but the opt-out predicate is FAIL-SAFE, not narrow.
//
// Round 1 shipped a narrow "only 0/false opt out" predicate and documented the
// gap. Review round 2 rejected that as fail-DANGEROUS, and it was right: the
// two error directions are not symmetric. A failed opt-IN was merely inert (it
// degraded cleanly to `unreachable`, a stage the system already handles); a
// failed opt-OUT is a live network call plus a real credential read. So the
// predicate must bias toward DISABLING.
//
// Two concrete round-1 defects this block now pins against:
//   1. 'no' — a token THIS REPO's own earlier test used to mean "off" — was
//      reclassified into "live network + real credentials". Any reasonable
//      off-synonym must disable, never silently enable.
//   2. '' (empty string) — round 1's `String(x ?? '')` made empty ENABLE, and
//      test-setup/capability-fetch-isolation.mjs's `=== undefined` check does
//      not normalize '', so a `.env` line `FQPO_ENABLE_CAPABILITY_FETCH=`
//      (dotenv yields '') defeated BOTH layers at once. This repo genuinely
//      uses .env (TAVILY_API_KEY, JIRA_*, FEISHU_*), so that is a realistic
//      keystroke, not a hypothetical.
//
// And anything UNRECOGNIZED throws: a typo must be loud, never silently live.
describe('resolveCapabilityFetchExecFile — ON by default; fail-safe opt-out; unrecognized values throw', () => {
  it('resolves to a real spawnSync-shaped function when FQPO_ENABLE_CAPABILITY_FETCH is unset (default-on — the whole point of the flip)', () => {
    expect(typeof resolveCapabilityFetchExecFile({})).toBe('function')
  })

  it.each(['0', 'false', 'FALSE', 'no', 'NO', 'off', 'Off', 'n', 'N', '', '   ', '  0  ', ' false '])(
    'is undefined (no live subprocess) for the disabling value %j — every reasonable off-synonym, empty, and whitespace, case-insensitive and trimmed',
    (value) => {
      expect(resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: value })).toBeUndefined()
    },
  )

  it.each(['1', 'true', 'TRUE', 'yes', 'on', 'y', ' 1 '])(
    'resolves to a real function for the enabling value %j',
    (value) => {
      expect(typeof resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: value })).toBe('function')
    },
  )

  it.each(['garbage', 'maybe', 'disabled', '2', 'flase'])(
    'THROWS on the unrecognized value %j rather than silently going live — a typo must be loud',
    (value) => {
      expect(() => resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: value }))
        .toThrow(/FQPO_ENABLE_CAPABILITY_FETCH/)
    },
  )

  it('names both the variable and the accepted values in the throw, so the fix is obvious from the message alone', () => {
    let error
    try { resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: 'flase' }) } catch (e) { error = e }
    expect(error.message).toContain('FQPO_ENABLE_CAPABILITY_FETCH')
    expect(error.message).toContain('flase')
    expect(error.message).toMatch(/0.*false.*no.*off/)
    expect(error.message).toMatch(/1.*true.*yes.*on/)
  })
})

// The exact counterpart of the block above, for the Confluence credentials
// the REST read client needs. This resolver is the ONE sanctioned place that
// may read them; everything downstream takes config as data. It MUST share the
// SAME flag and the SAME predicate as resolveCapabilityFetchExecFile (Task 4
// controller addendum): separate flags would permit an incoherent "subprocess
// on / Confluence off" state, which is exactly the bug Task 2 fixed. The
// duplicated case lists here are the point — they pin that the two resolvers
// agree branch-for-branch, so a future edit to one is caught if it drifts.
describe('resolveCapabilityFetchConfluenceConfig — ON by default; fail-safe opt-out; unrecognized values throw', () => {
  beforeEach(() => { vi.mocked(resolveConfluenceReadConfig).mockClear() })

  it('consults the read-config resolver when FQPO_ENABLE_CAPABILITY_FETCH is unset (default-on) — driven off an explicit env tuple so the assertion never depends on whether this machine has a ~/.confluence-cli profile', () => {
    const config = resolveCapabilityFetchConfluenceConfig({
      CONFLUENCE_BASE_URL: 'https://example.atlassian.net',
      CONFLUENCE_EMAIL: 'qa@example.com',
      CONFLUENCE_API_TOKEN: 'token',
    })
    expect(resolveConfluenceReadConfig).toHaveBeenCalledTimes(1)
    expect(config).toMatchObject({ baseUrl: 'https://example.atlassian.net', origin: 'env' })
  })

  it.each(['0', 'false', 'FALSE', 'no', 'NO', 'off', 'Off', 'n', 'N', '', '   ', '  0  ', ' false '])(
    'returns null WITHOUT reading credentials at all for the disabling value %j',
    (value) => {
      expect(resolveCapabilityFetchConfluenceConfig({ FQPO_ENABLE_CAPABILITY_FETCH: value })).toBeNull()
      // The point is not merely the null — it is that no disk read was attempted.
      expect(resolveConfluenceReadConfig).not.toHaveBeenCalled()
    },
  )

  it.each(['1', 'true', 'TRUE', 'yes', 'on', 'y', ' 1 '])(
    'consults the read-config resolver for the enabling value %j',
    (value) => {
      const config = resolveCapabilityFetchConfluenceConfig({
        FQPO_ENABLE_CAPABILITY_FETCH: value,
        CONFLUENCE_BASE_URL: 'https://example.atlassian.net',
        CONFLUENCE_EMAIL: 'qa@example.com',
        CONFLUENCE_API_TOKEN: 'token',
      })
      expect(resolveConfluenceReadConfig).toHaveBeenCalledTimes(1)
      expect(config).toMatchObject({ baseUrl: 'https://example.atlassian.net' })
    },
  )

  it.each(['garbage', 'maybe', 'disabled', '2', 'flase'])(
    'THROWS on the unrecognized value %j WITHOUT reading credentials — a typo must be loud, never silently live',
    (value) => {
      expect(() => resolveCapabilityFetchConfluenceConfig({ FQPO_ENABLE_CAPABILITY_FETCH: value }))
        .toThrow(/FQPO_ENABLE_CAPABILITY_FETCH/)
      expect(resolveConfluenceReadConfig).not.toHaveBeenCalled()
    },
  )

  it('degrades to null rather than throwing when enabled (default-on) but no credentials exist — the unrecognized-value throw must not swallow this pre-existing degrade', () => {
    vi.mocked(resolveConfluenceReadConfig).mockImplementationOnce(() => { throw new Error('no complete tuple') })
    expect(resolveCapabilityFetchConfluenceConfig({})).toBeNull()
  })
})

describe('ensureCapabilityEvidence — a missing/failing fetch degrades to unreachable, never crashes', () => {
  it('with no execFile injected, fetch-prepared never spawns a subprocess and degrades cleanly', async () => {
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    // reaches discovery — see emptyKnowledgeEnv's note
    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: emptyKnowledgeEnv() }) // execFile omitted

    expect(result.stage).toBe('unreachable')
    expect(existsSync(manifestPathFor())).toBe(false) // no manifest — nothing was ever fetched
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

// ---- resolvedCapabilityMatrixState -----------------------------------------

describe('resolvedCapabilityMatrixState — downstream {capabilityMatrixPaths, capabilitySlug} derivation', () => {
  it('draft-adopted: derives capabilityMatrixPaths/capabilitySlug from pendingReview (mapEntry-only update)', async () => {
    const mapDir = join(dir, 'parity-map')
    await seedRequiredDecision(mapDir)
    const knowledgeDir = join(dir, 'knowledge')
    writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    writeFileSync(draftPathFor(), buildDraftText({ status: 'reviewed' }))
    const decisionContext = buildDecisionContext({ mapDir, capabilityMatrixPaths: [] })

    const ensured = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: knowledgeDir } })
    expect(ensured.stage).toBe('draft-adopted')
    // The literal contract: draft-adopted only overrides decisionContext.mapEntry.
    expect(ensured.decisionContext.capabilityMatrixPaths).toEqual([])

    const resolved = resolvedCapabilityMatrixState(ensured)
    expect(resolved.capabilityMatrixPaths).toEqual([join(knowledgeDir, 'domain', `${SLUG}.md`)])
    expect(resolved.capabilitySlug).toBe(SLUG)
    expect(resolved.decisionContext.mapEntry.capability_matrix).toBe(SLUG)
  })

  it('local (no pendingReview): passes through the already-correct capabilityMatrixPaths/capabilitySlug unchanged', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
    const articlePath = join(knowledgeDir, 'domain', `${SLUG}.md`)
    writeFileSync(articlePath, buildDraftText({ status: 'reviewed' }))
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map'), capabilityMatrixPaths: [articlePath], capabilitySlug: SLUG })

    const ensured = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID })
    const resolved = resolvedCapabilityMatrixState(ensured)
    expect(resolved.capabilityMatrixPaths).toEqual([articlePath])
    expect(resolved.capabilitySlug).toBe(SLUG)
  })

  it('unreachable: capabilityMatrixPaths stays empty', async () => {
    const mapDir = join(dir, 'parity-map')
    await seedRequiredDecision(mapDir)
    writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()] })
    writeFileSync(draftPathFor(), buildDraftText({ sourceToken: 'receipt:att-3#att-3' }))
    const decisionContext = buildDecisionContext({ mapDir, capabilityMatrixPaths: [] })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const ensured = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, env: { KNOWLEDGE_DIR: join(dir, 'knowledge') } })
    const resolved = resolvedCapabilityMatrixState(ensured)
    expect(resolved.capabilityMatrixPaths).toEqual([])
    expect(resolved.capabilitySlug).toBeNull()
    warn.mockRestore()
  })
})

// ---- renderCapabilityDraftPrompt ------------------------------------------

describe('renderCapabilityDraftPrompt', () => {
  it('inlines ok grounding-eligible excerpts, names the slug, and states the required rules', async () => {
    const manifest = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()] })
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })

    expect(result.ok).toBe(true)
    expect(result.prompt).toContain(SLUG)
    expect(result.prompt).toContain('receipt:att-2#att-2')
    expect(result.prompt).toContain('Top and Bottom placement')
    expect(result.prompt).toMatch(/untrusted/i)
    expect(result.prompt).toMatch(/receipt:<attempt_id>#<artifact_id>/)
    expect(result.prompt).toMatch(/Tavily/)
    expect(result.prompt).not.toContain('tavily excerpt') // discovery-only text never inlined as grounding
  })

  // Step 5 / #363: when NO grounding-tool attempt ever succeeded, the failure
  // is NOT a budget overflow — it is "every grounding leg failed". The result
  // must carry the FAILED grounding attempts' real receipt diagnostics
  // (reason/http_status) so the remedy can name a reachable action instead of
  // "repair the machine-owned manifest by hand".
  it('returns CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE (with the failed grounding receipts) when a grounding leg was attempted but failed — the BCIN-8194 #363 shape', async () => {
    const manifest = writeManifestFixture({ attempts: [
      { attempt_id: 'att-1', tool: 'confluence-search', argv: [], started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ambiguous', reason: 'ambiguous', http_status: null, query_or_url: REFERENCE, result_urls: [], candidate_page_ids: ['1', '2'], effective_url: null, artifact_id: null, artifact: null, artifact_sha256: null },
      TAVILY_ATTEMPT(),
      { attempt_id: 'att-4', tool: 'http-fetch', argv: ['native-fetch'], started_at: 't0', finished_at: 't1', exit_code: null, status: 'error', reason: 'CAPABILITY_FETCH_PRIVATE_ADDRESS', http_status: null, query_or_url: 'https://docs.example/x', result_urls: [], candidate_page_ids: [], effective_url: null, artifact_id: null, artifact: null, artifact_sha256: null },
    ] })
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE')
    expect(result.failures).toEqual([
      { tool: 'http-fetch', status: 'error', reason: 'CAPABILITY_FETCH_PRIVATE_ADDRESS', http_status: null, query_or_url: 'https://docs.example/x' },
    ])
  })

  it('returns CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE with empty failures when NO grounding leg was ever attempted (tavily-only)', async () => {
    const manifest = writeManifestFixture({ attempts: [TAVILY_ATTEMPT()] })
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE')
    expect(result.failures).toEqual([])
  })

  it('describeCapabilityFetchFailure (#363) names the receipt reason/http_status + a reachable action, never "repair the manifest by hand"', async () => {
    const manifest = writeManifestFixture({ attempts: [
      TAVILY_ATTEMPT(),
      { attempt_id: 'att-4', tool: 'http-fetch', argv: [], started_at: 't0', finished_at: 't1', exit_code: null, status: 'error', reason: 'CAPABILITY_FETCH_PRIVATE_ADDRESS', http_status: null, query_or_url: 'https://docs.example/x', result_urls: [], candidate_page_ids: [], effective_url: null, artifact_id: null, artifact: null, artifact_sha256: null },
    ] })
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    const body = describeCapabilityFetchFailure(result, { featureId: FEATURE_ID, fetchRoot: fetchRootFor(), reentry: '--resume' })
    expect(body).toContain('CAPABILITY_FETCH_PRIVATE_ADDRESS') // the real receipt reason
    expect(body).toContain('http-fetch')
    expect(body).toContain('--resume')
    expect(body).not.toMatch(/repair the fetch manifest\/artifacts/) // the old unactionable remedy is gone
  })

  it('caps a single artifact at 128 KiB, never cutting through a UTF-8 code point', async () => {
    const bigText = `${'a'.repeat(128 * 1024 - 1)}€€€` // multi-byte char straddling the 128 KiB boundary
    const manifest = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT({ artifact_sha256: sha256(bigText) })], artifactText: bigText })
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    expect(result.ok).toBe(true)
    // The included excerpt must be valid UTF-8 text with no replacement character.
    expect(result.prompt).not.toContain('�')
  })

  it('stops including further artifacts once the 1.5 MiB total budget is exhausted, noting omissions', async () => {
    const big1 = 'x'.repeat(128 * 1024)
    const big2 = 'y'.repeat(128 * 1024)
    // 13 * 128 KiB > 1.5 MiB (12 * 128 KiB = 1536 KiB = 1.5 MiB exactly) — the 13th cannot fit.
    const attempts = Array.from({ length: 13 }, (_, i) => OK_EXPORT_ATTEMPT({
      attempt_id: `att-${i + 10}`, artifact_id: `att-${i + 10}`,
      artifact: `att-${i + 10}-confluence.page.md`, artifact_sha256: sha256(i % 2 === 0 ? big1 : big2),
    }))
    mkdirSync(fetchRootFor(), { recursive: true })
    attempts.forEach((a, i) => writeFileSync(join(fetchRootFor(), a.artifact), i % 2 === 0 ? big1 : big2))
    const manifest = { schema_version: 1, owner: 'orchestrator', reference: REFERENCE, attempts }
    mkdirSync(contextDir(), { recursive: true })
    writeFileSync(manifestPathFor(), JSON.stringify(manifest, null, 2))

    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    expect(result.ok).toBe(true)
    expect(result.prompt).toMatch(/omit/i)
    expect(result.prompt).toContain('att-22') // the last (13th) attempt id must be named as omitted
  })
})

// ---- prompt deliverability (BCIN-8194 live-run regression) -----------------
//
// The byte budget above (128 KiB/artifact, 1.5 MiB total) is TOKEN-BLIND, and
// the draft-resolver has zero tools BY DESIGN (ADR 0025 §4) — so every byte of
// its evidence must fit inline in one prompt. The first live BCIN-8194 run
// rendered a 942 KiB prompt (~283K tokens) that no subagent context can hold,
// which means the lane could fetch grounded evidence it could never deliver.
//
// Measured on that run's real artifacts: HTML markup (script/style/nav chrome)
// was 85% of the payload and grounded nothing — 991 KiB raw vs 147 KiB of
// actual text. So the fix is to inline the TEXT of an HTML artifact, plus a
// token-aware backstop that sheds raw http-fetch before curated Confluence
// grounding.
describe('renderCapabilityDraftPrompt — prompt deliverability', () => {
  const HTML_ARTIFACT = [
    '<!doctype html>',
    '<html lang="en"><head>',
    '<title>History List Subscriptions</title>',
    '<style>.nav{color:red;font-family:Roboto}</style>',
    '<script>var tracker=1;function beacon(){return "never evidence"}</script>',
    '</head><body>',
    '<nav><a href="/home">Home</a><a href="/docs">Docs</a></nav>',
    '<h1>History List</h1>',
    '<p>History List subscriptions support <b>OLAP</b> cubes only.</p>',
    '<!-- an HTML comment that is not evidence -->',
    '</body></html>',
  ].join('\n')

  const HTTP_ATTEMPT = (overrides = {}) => ({
    attempt_id: 'att-7', tool: 'http-fetch', argv: ['native-fetch'],
    started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok',
    query_or_url: 'https://www2.strategy.com/producthelp/x', result_urls: [],
    candidate_page_ids: [], effective_url: null, artifact_id: 'att-7',
    artifact: 'att-7-http.artifact', artifact_sha256: sha256(HTML_ARTIFACT),
    ...overrides,
  })

  // Writes N artifacts of arbitrary text and returns the manifest.
  function writeMulti(specs) {
    mkdirSync(fetchRootFor(), { recursive: true })
    specs.forEach(({ attempt, text }) => writeFileSync(join(fetchRootFor(), attempt.artifact), text))
    const manifest = { schema_version: 1, owner: 'orchestrator', reference: REFERENCE, attempts: specs.map((s) => s.attempt) }
    mkdirSync(contextDir(), { recursive: true })
    writeFileSync(manifestPathFor(), JSON.stringify(manifest, null, 2))
    return manifest
  }

  it('inlines the TEXT of an HTML artifact — prose survives, script/style/markup never reach the prompt', async () => {
    const manifest = writeMulti([{ attempt: HTTP_ATTEMPT(), text: HTML_ARTIFACT }])
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })

    expect(result.ok).toBe(true)
    // The grounding prose — and its receipt token — must survive intact.
    expect(result.prompt).toContain('receipt:att-7#att-7')
    expect(result.prompt).toMatch(/History List subscriptions support\s+OLAP\s+cubes only\./)
    // Inert markup must NOT: it is pure token cost and grounds nothing.
    expect(result.prompt).not.toContain('<script')
    expect(result.prompt).not.toContain('never evidence')
    expect(result.prompt).not.toContain('font-family')
    expect(result.prompt).not.toContain('<!doctype')
    expect(result.prompt).not.toContain('an HTML comment')
  })

  it('sheds raw http-fetch before curated Confluence grounding when the token ceiling binds', async () => {
    // Each artifact is plain text well under the 128 KiB/artifact byte cap, and
    // the total stays under 1.5 MiB — so ONLY a token-aware ceiling can bind.
    const filler = 'History List subscription behavior prose. '.repeat(2_400) // ~100 KB each
    const httpSpecs = Array.from({ length: 8 }, (_, i) => ({
      attempt: HTTP_ATTEMPT({
        attempt_id: `att-${i + 10}`, artifact_id: `att-${i + 10}`,
        artifact: `att-${i + 10}-http.artifact`, artifact_sha256: sha256(filler),
      }),
      text: filler,
    }))
    // The curated summary is LAST in manifest order — the position that a
    // naive first-come budget would starve.
    const summary = {
      attempt: OK_EXPORT_ATTEMPT({
        attempt_id: 'att-99', artifact_id: 'att-99', tool: 'confluence-summary',
        artifact: 'att-99-confluence-summary.md', artifact_sha256: sha256(ARTIFACT_TEXT),
      }),
      text: ARTIFACT_TEXT,
    }
    const manifest = writeMulti([...httpSpecs, summary])

    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    expect(result.ok).toBe(true)
    // The curated Confluence summary SURVIVES — it is the highest-value grounding.
    expect(result.prompt).toContain('receipt:att-99#att-99')
    expect(result.prompt).toContain('Top and Bottom placement')
    // Raw http-fetch is shed instead, and named rather than silently dropped.
    expect(result.prompt).toMatch(/omit/i)
    expect(result.prompt).toMatch(/token-budget-exhausted/)
  })

  it('keeps the rendered prompt inside a deliverable context budget on the real BCIN-8194 shape', async () => {
    // 10 HTML artifacts at the 128 KiB/artifact cap = the exact live shape that
    // produced an undeliverable 942 KiB prompt.
    const bigHtml = `${HTML_ARTIFACT}\n${'<div class="filler"><span>chrome chrome chrome</span></div>\n'.repeat(2_000)}`
    const specs = Array.from({ length: 10 }, (_, i) => ({
      attempt: HTTP_ATTEMPT({
        attempt_id: `att-${i + 20}`, artifact_id: `att-${i + 20}`,
        artifact: `att-${i + 20}-http.artifact`, artifact_sha256: sha256(bigHtml),
      }),
      text: bigHtml,
    }))
    const manifest = writeMulti(specs)

    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    expect(result.ok).toBe(true)
    // A subagent context is ~200K tokens; the rendered prompt must leave room
    // for the system prompt and the article the agent has to write.
    expect(result.prompt.length).toBeLessThan(600_000)
  })
})

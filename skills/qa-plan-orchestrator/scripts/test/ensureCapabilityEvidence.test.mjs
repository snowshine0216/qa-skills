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
import { ensureCapabilityEvidence, renderCapabilityDraftPrompt, resolvedCapabilityMatrixState, resolveCapabilityFetchExecFile } from '../lib/ensureCapabilityEvidence.mjs'
import { deriveCapabilitySlug } from '../lib/capabilityFetchRunner.mjs'
import { hashCapabilityReference, normalizeReference } from '../lib/featureTypeRouting.mjs'
import { persistFeatureDecision, readParityShard } from '../lib/parityMapStore.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ensure-cap-evidence-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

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

// ---- stage: fetch-prepared --------------------------------------------

describe('ensureCapabilityEvidence — stage "fetch-prepared"', () => {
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

    const first = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile })
    expect(first.stage).toBe('fetch-prepared')
    const callsAfterFirst = calls
    expect(callsAfterFirst).toBeGreaterThan(0)

    const second = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID, execFile })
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

describe('resolveCapabilityFetchExecFile — the live-fetch execFile is opt-in, never a silent default', () => {
  it('is undefined (no live subprocess spawned) when FQPO_ENABLE_CAPABILITY_FETCH is unset', () => {
    expect(resolveCapabilityFetchExecFile({})).toBeUndefined()
  })

  it('is undefined for any non-truthy value', () => {
    expect(resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: '0' })).toBeUndefined()
    expect(resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: 'no' })).toBeUndefined()
  })

  it('resolves to a real spawnSync-shaped function ONLY on explicit opt-in', () => {
    expect(typeof resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: '1' })).toBe('function')
    expect(typeof resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: 'true' })).toBe('function')
  })
})

describe('ensureCapabilityEvidence — a missing/failing fetch degrades to unreachable, never crashes', () => {
  it('with no execFile injected, fetch-prepared never spawns a subprocess and degrades cleanly', async () => {
    const decisionContext = buildDecisionContext({ mapDir: join(dir, 'parity-map') })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const result = await ensureCapabilityEvidence({ decisionContext, runDir: runDirFor(), featureId: FEATURE_ID }) // execFile omitted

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

  it('returns CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED when no eligible (ok, grounding-tool) artifact exists at all', async () => {
    const manifest = writeManifestFixture({ attempts: [TAVILY_ATTEMPT()] })
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot: fetchRootFor(), slug: SLUG, decision: baseDecision() })
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED' })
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

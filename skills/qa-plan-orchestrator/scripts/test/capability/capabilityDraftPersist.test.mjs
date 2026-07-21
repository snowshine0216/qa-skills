// Item 5.1 (plan 2026-07-16-parity-capability-gaps-remediation.md; ADR 0025 §4/§5).
// `validateCapabilityDraft` is the ONCE-ONLY, build-time grounding check: it
// re-reads the run's own manifest/artifacts from disk (never trusts a
// caller-supplied manifest object) and is never re-run against a persisted
// article later — the run dir is expected to be gone by the time anyone reads
// the committed article again. `persistCapabilityDraft` is the no-overwrite
// publish boundary: it never re-validates, never consults the run dir, and
// never replaces a non-matching article (writeFileAtomicExclusive is the ONLY
// no-overwrite mechanism — no lock, ADR 0025 §6).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, symlinkSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import {
  validateCapabilityDraft,
  persistCapabilityDraft,
} from '../../lib/capability/capabilityDraftPersist.mjs'
import {
  splitFrontmatter,
  forceDraftStatus,
  frontmatterHasCapabilityMatrixTag,
  frontmatterSourceSlug,
  extractCapabilityMatrixFence,
  parseEvidenceBindingsTable,
  parseReceiptToken,
  stanzaTokens,
} from '../../lib/capability/capabilityDraftPersistHelpers.mjs'
import { estimateTokens } from '../../lib/capability/capabilityPromptExcerpts.mjs'
import { readCapabilityMatrixArticle } from '../../lib/capability/capabilityArticle.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/featureTypeRouting.mjs'
import { persistFeatureDecision, readParityShard } from '../../lib/capability/parityMapStore.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-draft-persist-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

// ---- fixture builders -------------------------------------------------

const REFERENCE = 'Developer Report Editor > Data > Sorting'
const SLUG = 'capability-matrix-developer-report-editor-data-a1b2c3d4'

const ARTIFACT_TEXT = [
  '# Advanced Sorting',
  '',
  'The grid metric position control offers Top and Bottom placement for row and column sorts.',
  'Sorting supports 1, 2, or 3 attributes on the rows axis in the worked example.',
].join('\n')

function buildManifest({ attempts }) {
  return { schema_version: 1, owner: 'orchestrator', reference: REFERENCE, attempts }
}

function writeManifestFixture({ attempts, artifactFilename = 'att-2-confluence-424242.page.md', artifactText = ARTIFACT_TEXT }) {
  const fetchRoot = join(dir, 'fetch-root')
  mkdirSync(fetchRoot, { recursive: true })
  writeFileSync(join(fetchRoot, artifactFilename), artifactText)
  const manifestPath = join(dir, 'manifest.json')
  const manifest = buildManifest({ attempts })
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  return { manifestPath, fetchRoot, manifest }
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

const FAILED_HTTP_ATTEMPT = (overrides = {}) => ({
  attempt_id: 'att-4', tool: 'http-fetch', argv: ['native-fetch'],
  started_at: 't0', finished_at: 't1', exit_code: null, status: 'error', query_or_url: 'https://x',
  result_urls: [], effective_url: null, artifact_id: null, artifact: null, artifact_sha256: null,
  ...overrides,
})

function buildDraftText({ status = 'reviewed', slug = SLUG, stanzas, bindingsRows, unconfirmed = [] }) {
  const frontmatter = [
    'title: Capability Matrix — Test',
    'type: domain',
    'tags: [capability-matrix, test]',
    `source: legacy-capability-research/${slug}`,
    `status: ${status}`,
  ].join('\n')
  const stanzaBlocks = stanzas.map((s) => [
    `id: ${s.id}`,
    `values: ${s.values.join(' | ')}`,
    `axes: ${s.axes && s.axes.length ? s.axes.join('|') : '-'}`,
    `source: ${s.source}`,
  ].join('\n')).join('\n\n')
  const unconfirmedLines = unconfirmed.length
    ? unconfirmed.map((u) => `- id: ${u.dimensionId}:${u.value}\n  reason: test reason`)
    : []
  const bindingsRowLines = bindingsRows.map((r) => `| ${r.stanza_id} | ${r.value} | ${r.receipt_token} | ${r.assertion_span} |`)
  return [
    `---\n${frontmatter}\n---`,
    '',
    'Body text for the article.',
    '',
    '## Capability matrix',
    '',
    '```',
    stanzaBlocks,
    '```',
    '',
    '## Unconfirmed',
    '',
    ...unconfirmedLines,
    '',
    '## Evidence bindings',
    '',
    '| stanza_id | value | receipt_token | assertion_span |',
    '| --- | --- | --- | --- |',
    ...bindingsRowLines,
    '',
  ].join('\n')
}

function happyPathDraft() {
  return buildDraftText({
    stanzas: [{
      id: 'grid-metric-position', values: ['top', 'bottom'], axes: [], source: 'receipt:att-2#att-2',
    }],
    bindingsRows: [
      { stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'The grid metric position control offers Top and Bottom placement for row and column sorts.' },
      { stanza_id: 'grid-metric-position', value: 'bottom', receipt_token: 'receipt:att-2#att-2', assertion_span: 'The grid metric position control offers Top and Bottom placement for row and column sorts.' },
    ],
  })
}

// ---- capabilityDraftPersistHelpers (pure) ------------------------------

describe('capabilityDraftPersistHelpers', () => {
  it('splitFrontmatter round-trips a well-formed fence', () => {
    const { frontmatter, body } = splitFrontmatter('---\nstatus: reviewed\n---\nbody text')
    expect(frontmatter).toBe('\nstatus: reviewed\n')
    expect(body).toBe('\nbody text')
  })

  it('splitFrontmatter returns null when there is no leading fence', () => {
    expect(splitFrontmatter('no frontmatter here')).toBeNull()
  })

  it('forceDraftStatus replaces an existing status line', () => {
    const out = forceDraftStatus('\ntitle: x\nstatus: reviewed\n')
    expect(out).toContain('status: draft')
    expect(out).not.toContain('status: reviewed')
  })

  it('forceDraftStatus inserts a status line when absent', () => {
    const out = forceDraftStatus('\ntitle: x\n')
    expect(out).toContain('status: draft')
  })

  it('frontmatterHasCapabilityMatrixTag detects the inline-array form', () => {
    expect(frontmatterHasCapabilityMatrixTag('tags: [capability-matrix, other]')).toBe(true)
    expect(frontmatterHasCapabilityMatrixTag('tags: [other, thing]')).toBe(false)
  })

  it('frontmatterSourceSlug extracts the slug after legacy-capability-research/', () => {
    expect(frontmatterSourceSlug(`source: legacy-capability-research/${SLUG}`)).toBe(SLUG)
    expect(frontmatterSourceSlug('source: something-else')).toBeNull()
  })

  it('extractCapabilityMatrixFence returns null for no/duplicate fences', () => {
    expect(extractCapabilityMatrixFence('no matrix section')).toBeNull()
    expect(extractCapabilityMatrixFence('## Capability matrix\n\nno fence')).toBeNull()
    expect(extractCapabilityMatrixFence('## Capability matrix\n\n```a```\n```b```')).toBeNull()
  })

  it('parseEvidenceBindingsTable parses rows, skips header/separator', () => {
    const text = [
      'Some preceding article body.', '',
      '## Evidence bindings', '',
      '| stanza_id | value | receipt_token | assertion_span |',
      '| --- | --- | --- | --- |',
      '| s1 | v1 | receipt:a#b | some span text |',
      '## Related',
    ].join('\n')
    expect(parseEvidenceBindingsTable(text)).toEqual([
      { stanza_id: 's1', value: 'v1', receipt_token: 'receipt:a#b', assertion_span: 'some span text' },
    ])
  })

  it('parseReceiptToken accepts only the exact receipt:<attempt>#<artifact> grammar', () => {
    expect(parseReceiptToken('receipt:att-2#art-2')).toEqual({ attemptId: 'att-2', artifactId: 'art-2' })
    expect(parseReceiptToken('KB123')).toBeNull()
    expect(parseReceiptToken('https://example.com/x')).toBeNull()
    expect(parseReceiptToken('receipt:att-2')).toBeNull()
  })

  it('stanzaTokens strips stopwords and separators', () => {
    expect(stanzaTokens('grid-metric-position')).toEqual(['grid', 'metric', 'position'])
  })
})

// ---- validateCapabilityDraft --------------------------------------------

describe('validateCapabilityDraft — happy path', () => {
  it('accepts a well-formed draft grounded in an ok confluence-export attempt', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const result = await validateCapabilityDraft({ draftText: happyPathDraft(), manifestPath, fetchRoot })
    expect(result.errors).toEqual([])
    expect(result.ok).toBe(true)
    expect(result.stanzas).toHaveLength(1)
  })

  it('forces status:draft in normalizedDraftText even when the input claims status:reviewed', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const result = await validateCapabilityDraft({ draftText: happyPathDraft(), manifestPath, fetchRoot })
    expect(result.ok).toBe(true)
    expect(result.normalizedDraftText).toMatch(/^status: draft$/m)
    expect(result.normalizedDraftText).not.toMatch(/^status: reviewed$/m)
    // And it round-trips correctly through the existing reader (write to disk, read back).
    const p = join(dir, 'roundtrip.md')
    writeFileSync(p, result.normalizedDraftText)
    const read = await readCapabilityMatrixArticle(p)
    expect(read.reviewStatus).toBe('draft')
    expect(read.readStatus).toBe('ok')
  })

  it('an ok HTTP-fetch attempt also grounds a stanza (not just confluence-export)', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({
      attempts: [{
        attempt_id: 'att-5', tool: 'http-fetch', argv: ['native-fetch'], started_at: 't0', finished_at: 't1',
        exit_code: 0, status: 'ok', query_or_url: 'https://x', result_urls: [], effective_url: 'https://x',
        artifact_id: 'att-5', artifact: 'att-2-confluence-424242.page.md', artifact_sha256: sha256(ARTIFACT_TEXT),
      }],
    })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-5#att-5' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-5#att-5', assertion_span: 'The grid metric position control offers Top and Bottom placement for row and column sorts.' }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(true)
  })

  // BCIN-8194 live-run regression: the renderer inlines the TEXT of an HTML
  // artifact (markup was 85% of the payload and grounded nothing), so the agent
  // can only ever quote the EXTRACTED text — the raw bytes it never saw contain
  // `<p>`/`<b>` between the words. Validating the span against raw bytes made
  // every HTML-grounded row fail CAPABILITY_EVIDENCE_SPAN_NOT_FOUND, rejecting
  // a perfectly honest article. Renderer and validator must extract IDENTICALLY;
  // this test is what pins them together.
  it('accepts a span quoted from an HTML artifact as the resolver actually saw it (extracted text, not raw markup)', async () => {
    const html = [
      '<!doctype html><html><head><title>History List</title>',
      '<style>.x{color:red}</style><script>var t=1</script></head><body>',
      '<p>History List subscriptions support <b>OLAP</b> cubes only.</p>',
      '</body></html>',
    ].join('\n')
    const { manifestPath, fetchRoot } = writeManifestFixture({
      attempts: [{
        attempt_id: 'att-5', tool: 'http-fetch', argv: ['native-fetch'], started_at: 't0', finished_at: 't1',
        exit_code: 0, status: 'ok', query_or_url: 'https://x', result_urls: [], effective_url: 'https://x',
        artifact_id: 'att-5', artifact: 'att-5-http.artifact', artifact_sha256: sha256(html),
      }],
      artifactFilename: 'att-5-http.artifact',
      artifactText: html,
    })
    const draft = buildDraftText({
      stanzas: [{ id: 'history-list-cube-type', values: ['OLAP'], axes: [], source: 'receipt:att-5#att-5' }],
      bindingsRows: [{
        stanza_id: 'history-list-cube-type', value: 'OLAP', receipt_token: 'receipt:att-5#att-5',
        // Verbatim from the EXTRACTED text — markup gone, words intact.
        assertion_span: 'History List subscriptions support OLAP cubes only.',
      }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.errors ?? []).toEqual([])
    expect(result.ok).toBe(true)
  })

  // The other direction: extraction must not become a laundering channel. A
  // span that appears NOWHERE in the artifact — raw or extracted — still fails.
  it('still rejects a span that is absent from the extracted text of an HTML artifact', async () => {
    const html = '<!doctype html><html><body><p>History List supports OLAP cubes only.</p></body></html>'
    const { manifestPath, fetchRoot } = writeManifestFixture({
      attempts: [{
        attempt_id: 'att-5', tool: 'http-fetch', argv: ['native-fetch'], started_at: 't0', finished_at: 't1',
        exit_code: 0, status: 'ok', query_or_url: 'https://x', result_urls: [], effective_url: 'https://x',
        artifact_id: 'att-5', artifact: 'att-5-http.artifact', artifact_sha256: sha256(html),
      }],
      artifactFilename: 'att-5-http.artifact',
      artifactText: html,
    })
    const draft = buildDraftText({
      stanzas: [{ id: 'history-list-cube-type', values: ['MTDI'], axes: [], source: 'receipt:att-5#att-5' }],
      bindingsRows: [{
        stanza_id: 'history-list-cube-type', value: 'MTDI', receipt_token: 'receipt:att-5#att-5',
        assertion_span: 'History List fully supports MTDI cubes on every platform.',
      }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_EVIDENCE_SPAN_NOT_FOUND')).toBe(true)
  })
})

describe('validateCapabilityDraft — frontmatter/structure rejections', () => {
  it('rejects a manifest path that cannot be read, without throwing', async () => {
    const fetchRoot = join(dir, 'fetch-root')
    mkdirSync(fetchRoot, { recursive: true })
    const result = await validateCapabilityDraft({ draftText: happyPathDraft(), manifestPath: join(dir, 'missing.json'), fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('rejects a draft missing the capability-matrix tag', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace('tags: [capability-matrix, test]', 'tags: [other]')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.map((e) => e.code)).toContain('CAPABILITY_DRAFT_MISSING_TAG')
  })

  it('rejects a draft whose source: is not legacy-capability-research/<slug>', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace(`source: legacy-capability-research/${SLUG}`, 'source: something-else')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.map((e) => e.code)).toContain('CAPABILITY_DRAFT_INVALID_SOURCE')
  })

  it('rejects zero stanzas (no machine fence)', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace(/```[\s\S]*```/, '')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
  })

  it('rejects a semicolon anywhere in the fenced machine block', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace('values: top | bottom', 'values: top | bottom; extra')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.map((e) => e.code)).toContain('CAPABILITY_DRAFT_SEMICOLON_IN_FENCE')
  })

  it('rejects overlap between a machine stanza value and its own ## Unconfirmed declaration (disjointness)', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top', 'bottom'], axes: [], source: 'receipt:att-2#att-2' }],
      unconfirmed: [{ dimensionId: 'grid-metric-position', value: 'bottom' }],
      bindingsRows: [
        { stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'The grid metric position control offers Top and Bottom placement for row and column sorts.' },
        { stanza_id: 'grid-metric-position', value: 'bottom', receipt_token: 'receipt:att-2#att-2', assertion_span: 'The grid metric position control offers Top and Bottom placement for row and column sorts.' },
      ],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.map((e) => e.code)).toContain('CAPABILITY_DRAFT_UNCONFIRMED_OVERLAP')
  })
})

describe('validateCapabilityDraft — stanza source grounding (critical cases)', () => {
  it('rejects a stanza with no source at all', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace('source: receipt:att-2#att-2', 'source:')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.map((e) => e.code)).toContain('CAPABILITY_DRAFT_STANZA_MISSING_SOURCE')
  })

  it('rejects a free-text source like "KB123"', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace('source: receipt:att-2#att-2', 'source: KB123')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_DRAFT_STANZA_SOURCE_INVALID')).toBe(true)
  })

  it('rejects a bare URL source', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace('source: receipt:att-2#att-2', 'source: https://community.strategy.com/article/KB1')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_DRAFT_STANZA_SOURCE_INVALID')).toBe(true)
  })

  it('CRITICAL: a Tavily-sourced citation is ALWAYS rejected, even with a valid resolvable artifact', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({
      attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()],
      artifactFilename: 'att-2-confluence-424242.page.md',
    })
    // Also write the tavily artifact so it's a REAL, resolvable, byte-matching file —
    // proving rejection is about tool type, not about a missing artifact.
    writeFileSync(join(fetchRoot, 'att-3-tavily.md'), 'tavily excerpt')
    const draft = happyPathDraft().replace('source: receipt:att-2#att-2', 'source: receipt:att-3#att-3')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_DRAFT_STANZA_SOURCE_INVALID')).toBe(true)
  })

  it('rejects a source attempt id absent from the manifest', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = happyPathDraft().replace('source: receipt:att-2#att-2', 'source: receipt:att-99#att-99')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_DRAFT_STANZA_SOURCE_INVALID')).toBe(true)
  })

  it('rejects a source pointing to a failed (non-ok) attempt', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [FAILED_HTTP_ATTEMPT()] })
    const draft = happyPathDraft().replace('source: receipt:att-2#att-2', 'source: receipt:att-4#att-4')
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_DRAFT_STANZA_SOURCE_INVALID')).toBe(true)
  })
})

describe('validateCapabilityDraft — evidence bindings (value-level, critical cases)', () => {
  it('rejects a missing row for a confirmed value', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top', 'bottom'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [
        { stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'The grid metric position control offers Top and Bottom placement for row and column sorts.' },
      ], // "bottom" row missing
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_EVIDENCE_MISSING_ROW')).toBe(true)
  })

  it('rejects a span not present verbatim in the captured artifact bytes', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'this sentence is not in the artifact at all' }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_EVIDENCE_SPAN_NOT_FOUND')).toBe(true)
  })

  it('rejects a span present in the artifact but not containing the cited value', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'Sorting supports 1, 2, or 3 attributes on the rows axis in the worked example.' }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_EVIDENCE_VALUE_ABSENT')).toBe(true)
  })

  it('rejects an unrelated-concept span (contains the value by coincidence, no stanza-id token present)', async () => {
    const artifactText = `${ARTIFACT_TEXT}\nThe word top also appears in an unrelated sentence about weather.`
    const { manifestPath, fetchRoot } = writeManifestFixture({
      attempts: [OK_EXPORT_ATTEMPT({ artifact_sha256: sha256(artifactText) })],
      artifactText,
    })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'The word top also appears in an unrelated sentence about weather.' }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_EVIDENCE_UNRELATED_CONCEPT')).toBe(true)
  })

  it('rejects a duplicate/conflicting row for the same stanza/value', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [
        { stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'The grid metric position control offers Top and Bottom placement for row and column sorts.' },
        { stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: 'Sorting supports 1, 2, or 3 attributes on the rows axis in the worked example.' },
      ],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_EVIDENCE_DUPLICATE_ROW')).toBe(true)
  })

  it('rejects a span over 500 characters', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({
      attempts: [OK_EXPORT_ATTEMPT()],
      artifactText: `${ARTIFACT_TEXT}\n${'x'.repeat(600)} top position metric grid`,
    })
    const longSpan = `${'x'.repeat(600)} top position metric grid`
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: longSpan }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_EVIDENCE_SPAN_TOO_LONG')).toBe(true)
  })

  it('rejects a row binding to a search-only (Tavily) artifact', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT(), TAVILY_ATTEMPT()] })
    writeFileSync(join(fetchRoot, 'att-3-tavily.md'), 'tavily excerpt mentions top position')
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-3#att-3', assertion_span: 'tavily excerpt mentions top position' }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
  })

  it('rejects a row binding to a failed artifact', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT(), FAILED_HTTP_ATTEMPT()] })
    const draft = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-4#att-4', assertion_span: 'anything' }],
    })
    const result = await validateCapabilityDraft({ draftText: draft, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
  })
})

describe('validateCapabilityDraft — once-only, no later re-consultation of the run dir', () => {
  it('persisting, then deleting manifest+fetchRoot, still lets the article resolve normally (proves no runtime dependency)', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const validation = await validateCapabilityDraft({ draftText: happyPathDraft(), manifestPath, fetchRoot })
    expect(validation.ok).toBe(true)

    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    await persistFeatureDecision(mapDir, 'BCIN-1', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required' })
    const { articlePath } = await persistCapabilityDraft({
      draftText: validation.normalizedDraftText, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE),
      knowledgeDir, mapDir, featureId: 'BCIN-1',
    })

    rmSync(manifestPath, { force: true })
    rmSync(fetchRoot, { recursive: true, force: true })

    const read = await readCapabilityMatrixArticle(articlePath)
    expect(read.readStatus).toBe('ok')
    expect(read.reviewStatus).toBe('draft')
    expect(read.stanzas).toHaveLength(1)
  })
})

// ---- persistCapabilityDraft ----------------------------------------------

async function seedDecision(mapDir, featureId, reference = REFERENCE) {
  return persistFeatureDecision(mapDir, featureId, { feature_type: 'parity-port', legacy_reference: reference, capability_applicability: 'required' })
}

describe('persistCapabilityDraft — fresh write + shard association', () => {
  it('writes the article to <knowledgeDir>/domain/<slug>.md and upserts the shard', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    await seedDecision(mapDir, 'BCIN-1')
    const draftText = happyPathDraft().replace('status: reviewed', 'status: draft')
    const result = await persistCapabilityDraft({
      draftText, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })
    expect(result.slug).toBe(SLUG)
    expect(result.status).toBe('draft')
    expect(result.articlePath).toBe(join(knowledgeDir, 'domain', `${SLUG}.md`))
    expect(readFileSync(result.articlePath, 'utf8')).toBe(draftText)
    expect(result.mapEntry.capability_matrix).toBe(SLUG)

    const shard = await readParityShard(mapDir, 'BCIN-1')
    expect(shard.capability_matrix).toBe(SLUG)
  })

  it('never calls validateCapabilityDraft internally — succeeds with no manifest/fetchRoot on disk anywhere', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    await seedDecision(mapDir, 'BCIN-1')
    // No manifest.json, no fetch-root directory exist anywhere under `dir` at this point.
    const result = await persistCapabilityDraft({
      draftText: 'not even a valid capability-matrix draft, just some text',
      slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })
    expect(result.status).toBe('draft')
    expect(existsSync(result.articlePath)).toBe(true)
  })

  it('propagates PARITY_MAP_DECISION_CHANGED rather than swallowing it, after the article is already written', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    await seedDecision(mapDir, 'BCIN-1', 'a completely different reference')
    const draftText = happyPathDraft()
    await expect(persistCapabilityDraft({
      draftText, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })).rejects.toThrow(/PARITY_MAP_DECISION_CHANGED/)
    // The article write happens before association, so it's on disk despite the throw.
    const articlePath = join(knowledgeDir, 'domain', `${SLUG}.md`)
    expect(existsSync(articlePath)).toBe(true)
  })
})

describe('persistCapabilityDraft — idempotency / recovery', () => {
  it('target byte-identical to what would be written -> skip write, still upserts the shard', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    const domainDir = join(knowledgeDir, 'domain')
    mkdirSync(domainDir, { recursive: true })
    const draftText = happyPathDraft()
    const articlePath = join(domainDir, `${SLUG}.md`)
    writeFileSync(articlePath, draftText) // pre-existing, byte-identical to what persist would write
    const beforeMtime = readFileSync(articlePath, 'utf8')

    await seedDecision(mapDir, 'BCIN-1')
    const result = await persistCapabilityDraft({
      draftText, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })
    expect(readFileSync(articlePath, 'utf8')).toBe(beforeMtime) // unchanged content
    expect(result.mapEntry.capability_matrix).toBe(SLUG)
  })

  it('calling twice with the same args is fully idempotent', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    await seedDecision(mapDir, 'BCIN-1')
    const draftText = happyPathDraft()
    const first = await persistCapabilityDraft({
      draftText, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })
    const second = await persistCapabilityDraft({
      draftText, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })
    expect(second.articlePath).toBe(first.articlePath)
    expect(second.mapEntry.capability_matrix).toBe(SLUG)
  })
})

describe('persistCapabilityDraft — overwrite guard (never replaces a non-matching article)', () => {
  it('throws CAPABILITY_ARTICLE_CONFLICT when target exists with different bytes and matching provenance; bytes unchanged', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    const domainDir = join(knowledgeDir, 'domain')
    mkdirSync(domainDir, { recursive: true })
    const articlePath = join(domainDir, `${SLUG}.md`)
    const existingContent = happyPathDraft().replace('status: reviewed', 'status: draft').replace('top position', 'DIFFERENT CONTENT top position')
    writeFileSync(articlePath, existingContent)
    await seedDecision(mapDir, 'BCIN-1')

    await expect(persistCapabilityDraft({
      draftText: happyPathDraft(), slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })).rejects.toThrow(/CAPABILITY_ARTICLE_CONFLICT/)
    expect(readFileSync(articlePath, 'utf8')).toBe(existingContent)
  })

  it('throws CAPABILITY_ARTICLE_CONFLICT when target exists with non-matching provenance too (same error, never overwrite)', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    const domainDir = join(knowledgeDir, 'domain')
    mkdirSync(domainDir, { recursive: true })
    const articlePath = join(domainDir, `${SLUG}.md`)
    const existingContent = '---\ntitle: unrelated\nsource: hand-authored\nstatus: reviewed\n---\nunrelated content'
    writeFileSync(articlePath, existingContent)
    await seedDecision(mapDir, 'BCIN-1')

    await expect(persistCapabilityDraft({
      draftText: happyPathDraft(), slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })).rejects.toThrow(/CAPABILITY_ARTICLE_CONFLICT/)
    expect(readFileSync(articlePath, 'utf8')).toBe(existingContent)
  })

  it('rejects a symlink target without following it, bytes/target unchanged', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    const domainDir = join(knowledgeDir, 'domain')
    mkdirSync(domainDir, { recursive: true })
    const outsideTarget = join(dir, 'outside.md')
    writeFileSync(outsideTarget, 'outside content')
    const articlePath = join(domainDir, `${SLUG}.md`)
    symlinkSync(outsideTarget, articlePath)
    await seedDecision(mapDir, 'BCIN-1')

    await expect(persistCapabilityDraft({
      draftText: happyPathDraft(), slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })).rejects.toThrow()
    expect(readFileSync(outsideTarget, 'utf8')).toBe('outside content')
  })

  it('rejects an unsafe slug (path-escape attempt) before ever touching the filesystem', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    await seedDecision(mapDir, 'BCIN-1')
    await expect(persistCapabilityDraft({
      draftText: happyPathDraft(), slug: '../../etc/evil', referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1',
    })).rejects.toThrow()
    expect(existsSync(join(dir, 'etc', 'evil.md'))).toBe(false)
  })

  it('two concurrent absent-target writers with different bytes: exactly one wins, the loser gets CAPABILITY_ARTICLE_CONFLICT, only the winner associates', async () => {
    const knowledgeDir = join(dir, 'knowledge')
    const mapDir = join(dir, 'parity-map')
    await seedDecision(mapDir, 'BCIN-1')
    const draftA = happyPathDraft()
    const draftB = happyPathDraft().replace('Body text for the article.', 'DIFFERENT body text for the article.')
    expect(draftB).not.toBe(draftA)

    const results = await Promise.allSettled([
      persistCapabilityDraft({ draftText: draftA, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1' }),
      persistCapabilityDraft({ draftText: draftB, slug: SLUG, referenceHash: hashCapabilityReference(REFERENCE), knowledgeDir, mapDir, featureId: 'BCIN-1' }),
    ])
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason.message).toMatch(/CAPABILITY_ARTICLE_CONFLICT/)

    const articlePath = join(knowledgeDir, 'domain', `${SLUG}.md`)
    const onDisk = readFileSync(articlePath, 'utf8')
    expect([draftA, draftB]).toContain(onDisk)
    const shard = await readParityShard(mapDir, 'BCIN-1')
    expect(shard.capability_matrix).toBe(SLUG)
  })
})

// ---- grounding parity: the validator may only accept what the prompt showed ----
//
// The draft-resolver is tool-less (ADR 0025 §4): the ONLY text it can quote is
// what `renderCapabilityDraftPrompt` inlined. Validating an assertion_span
// against anything wider — the whole artifact when the prompt truncated it, or
// an artifact the budget shed entirely — makes the grounding gate fail OPEN: a
// span the resolver could never have read validates clean and is persisted as
// evidence. These pin the gate to the prompt's actual contents.
describe('validateCapabilityDraft — grounding parity with the rendered prompt', () => {
  // 128 KiB per artifact / 120K tokens overall @ 3.5 chars-per-token: three
  // max-size artifacts spend ~112K tokens, so a fourth is always shed.
  const filler = (marker) => `${marker}\n${'lorem ipsum dolor sit amet consectetur. '.repeat(4200)}`

  function bigExportAttempt(n, text) {
    return {
      attempt_id: `att-${n}`, tool: 'confluence-export', argv: ['confluence', 'export', String(n)],
      started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: String(n),
      result_urls: [], effective_url: null, artifact_id: `att-${n}`,
      artifact: `att-${n}-confluence-${n}.page.md`, artifact_sha256: sha256(text),
    }
  }

  it('REJECTS a span quoted from an artifact the token budget shed from the prompt', async () => {
    const fetchRoot = join(dir, 'fetch-root')
    mkdirSync(fetchRoot, { recursive: true })

    // Three oversized confluence exports exhaust the token ceiling...
    const attempts = []
    for (const n of [2, 3, 4]) {
      const text = filler(`# Export ${n}`)
      writeFileSync(join(fetchRoot, `att-${n}-confluence-${n}.page.md`), text)
      attempts.push(bigExportAttempt(n, text))
    }
    // ...so this http-fetch (TOOL_PRIORITY ranks it last) is omitted entirely.
    // It must be big enough not to fit the ~7.6K tokens the three exports left
    // over, or it would simply be included and prove nothing.
    const SHED_SPAN = 'The grid metric position control offers top placement but was never shown to the resolver.'
    const shedText = `# Shed\n\n${SHED_SPAN}\n${'padding text to exceed the remaining token budget. '.repeat(1200)}`
    expect(estimateTokens(shedText)).toBeGreaterThan(7_653)
    writeFileSync(join(fetchRoot, 'att-9-http.artifact'), shedText)
    attempts.push({
      attempt_id: 'att-9', tool: 'http-fetch', argv: ['native-fetch'],
      started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: 'https://x',
      result_urls: [], effective_url: 'https://x', artifact_id: 'att-9',
      artifact: 'att-9-http.artifact', artifact_sha256: sha256(shedText),
    })

    const manifestPath = join(dir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(buildManifest({ attempts }), null, 2))

    const draftText = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-9#att-9' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-9#att-9', assertion_span: SHED_SPAN }],
    })

    const result = await validateCapabilityDraft({ draftText, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    // The nested receipt code is carried in the wrapper's message, the way
    // every other unresolvable-receipt case in this suite reports it.
    expect(result.errors.map((e) => e.message).join('\n')).toContain('CAPABILITY_RECEIPT_ARTIFACT_NOT_IN_PROMPT')
    expect(result.errors.map((e) => e.code)).toContain('CAPABILITY_EVIDENCE_RECEIPT_INVALID')
  })

  it('REJECTS a span quoted from past the per-artifact truncation point', async () => {
    const fetchRoot = join(dir, 'fetch-root')
    mkdirSync(fetchRoot, { recursive: true })

    const TAIL_SPAN = 'The grid metric position control sits beyond the truncation cut.'
    // >128 KiB, with the quotable sentence deliberately AFTER the cut.
    const text = `${filler('# Big export')}\n${TAIL_SPAN}\n`
    expect(Buffer.byteLength(text, 'utf8')).toBeGreaterThan(128 * 1024)
    writeFileSync(join(fetchRoot, 'att-2-confluence-2.page.md'), text)

    const manifestPath = join(dir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(buildManifest({ attempts: [bigExportAttempt(2, text)] }), null, 2))

    const draftText = buildDraftText({
      stanzas: [{ id: 'grid-metric-position', values: ['top'], axes: [], source: 'receipt:att-2#att-2' }],
      bindingsRows: [{ stanza_id: 'grid-metric-position', value: 'top', receipt_token: 'receipt:att-2#att-2', assertion_span: TAIL_SPAN }],
    })

    const result = await validateCapabilityDraft({ draftText, manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.map((e) => e.code)).toContain('CAPABILITY_EVIDENCE_SPAN_NOT_FOUND')
  })

  // Non-vacuity control: the two rejections above must come from the budget,
  // not from having broken ordinary grounding.
  it('still ACCEPTS a span from an artifact the prompt included in full', async () => {
    const { manifestPath, fetchRoot } = writeManifestFixture({ attempts: [OK_EXPORT_ATTEMPT()] })
    const result = await validateCapabilityDraft({ draftText: happyPathDraft(), manifestPath, fetchRoot })
    expect(result.errors).toEqual([])
    expect(result.ok).toBe(true)
  })
})

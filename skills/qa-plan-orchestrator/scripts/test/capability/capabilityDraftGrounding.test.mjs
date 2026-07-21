// Batch 2B split of capabilityDraftPersist.mjs: the once-only, build-time
// grounding check (receipt-token resolution + hash verification + evidence-
// binding validation) now lives in capabilityDraftGrounding.mjs. Focused pin
// of its direct import surface; the full trust-boundary suite (hash-mismatch
// spoofing, path-escape, Tavily-can-never-ground, span verbatim/relatedness)
// stays in capabilityDraftPersist.test.mjs, unchanged, importing through the
// facade.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { validateCapabilityDraft } from '../../lib/capability/capabilityDraftGrounding.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-draft-grounding-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')
const SLUG = 'capability-matrix-developer-report-editor-data-a1b2c3d4'
const ARTIFACT_TEXT = 'The grid metric position control offers Top and Bottom placement.'

function writeManifest({ attempts, artifactText = ARTIFACT_TEXT, artifactFilename = 'att-2-confluence-424242.page.md' }) {
  const fetchRoot = join(dir, 'fetch-root')
  mkdirSync(fetchRoot, { recursive: true })
  writeFileSync(join(fetchRoot, artifactFilename), artifactText)
  const manifestPath = join(dir, 'manifest.json')
  writeFileSync(manifestPath, JSON.stringify({ schema_version: 1, owner: 'orchestrator', attempts }))
  return { manifestPath, fetchRoot }
}

const OK_EXPORT_ATTEMPT = (overrides = {}) => ({
  attempt_id: 'att-2', tool: 'confluence-export', argv: [], started_at: 't0', finished_at: 't1',
  exit_code: 0, status: 'ok', query_or_url: '424242', result_urls: [], effective_url: null,
  artifact_id: 'att-2', artifact: 'att-2-confluence-424242.page.md', artifact_sha256: sha256(ARTIFACT_TEXT),
  ...overrides,
})

function buildDraftText({ sourceToken = 'receipt:att-2#att-2', assertionSpan = 'The grid metric position control offers Top and Bottom placement' } = {}) {
  return [
    `---\ntitle: Capability Matrix — Test\ntype: domain\ntags: [capability-matrix, test]\nsource: legacy-capability-research/${SLUG}\nstatus: reviewed\n---`,
    '', 'Body text.', '',
    '## Capability matrix', '', '```',
    ['id: grid-metric-position', 'values: Top | Bottom', 'axes: -', `source: ${sourceToken}`].join('\n'),
    '```', '', '## Unconfirmed', '', '',
    '## Evidence bindings', '',
    '| stanza_id | value | receipt_token | assertion_span |',
    '| --- | --- | --- | --- |',
    `| grid-metric-position | Top | ${sourceToken} | ${assertionSpan} |`,
    `| grid-metric-position | Bottom | ${sourceToken} | ${assertionSpan} |`,
    '',
  ].join('\n')
}

describe('validateCapabilityDraft — direct import from the new leaf', () => {
  it('accepts a well-formed draft grounded in an ok confluence-export attempt', async () => {
    const { manifestPath, fetchRoot } = writeManifest({ attempts: [OK_EXPORT_ATTEMPT()] })
    const result = await validateCapabilityDraft({ draftText: buildDraftText(), manifestPath, fetchRoot })
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.stanzas).toHaveLength(1)
  })

  it('rejects a stanza source citing a Tavily attempt — discovery-only, never a grounding source', async () => {
    const { manifestPath, fetchRoot } = writeManifest({
      attempts: [OK_EXPORT_ATTEMPT(), {
        attempt_id: 'att-3', tool: 'tavily', argv: [], started_at: 't0', finished_at: 't1', exit_code: 0,
        status: 'ok', query_or_url: 'x', result_urls: [], effective_url: null, artifact_id: 'att-3',
        artifact: 'att-3-tavily.md', artifact_sha256: sha256('tavily excerpt'),
      }],
    })
    writeFileSync(join(fetchRoot, 'att-3-tavily.md'), 'tavily excerpt')
    const result = await validateCapabilityDraft({ draftText: buildDraftText({ sourceToken: 'receipt:att-3#att-3' }), manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'CAPABILITY_DRAFT_STANZA_SOURCE_INVALID')).toBe(true)
  })

  it('rejects a receipt whose artifact bytes do not match the manifest-recorded hash (tamper detection)', async () => {
    const { manifestPath, fetchRoot } = writeManifest({ attempts: [OK_EXPORT_ATTEMPT({ artifact_sha256: sha256('a different original') })] })
    const result = await validateCapabilityDraft({ draftText: buildDraftText(), manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /CAPABILITY_RECEIPT_HASH_MISMATCH/.test(e.message))).toBe(true)
  })

  it('degrades to a typed failure (never throws) when the manifest is unreadable', async () => {
    const result = await validateCapabilityDraft({ draftText: buildDraftText(), manifestPath: join(dir, 'no-such-manifest.json'), fetchRoot: dir })
    expect(result.ok).toBe(false)
    expect(result.errors[0].code).toBe('CAPABILITY_DRAFT_MANIFEST_UNREADABLE')
  })

  it('rejects draft text with no leading frontmatter fence', async () => {
    const { manifestPath, fetchRoot } = writeManifest({ attempts: [OK_EXPORT_ATTEMPT()] })
    const result = await validateCapabilityDraft({ draftText: 'no frontmatter here', manifestPath, fetchRoot })
    expect(result.ok).toBe(false)
    expect(result.errors[0].code).toBe('CAPABILITY_DRAFT_FRONTMATTER_MISSING')
  })

  it('always normalizes the frontmatter status to draft regardless of the agent-claimed status', async () => {
    const { manifestPath, fetchRoot } = writeManifest({ attempts: [OK_EXPORT_ATTEMPT()] })
    const result = await validateCapabilityDraft({ draftText: buildDraftText(), manifestPath, fetchRoot })
    expect(result.normalizedDraftText).toMatch(/^status: draft$/m)
  })
})

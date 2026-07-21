// Batch 2B split of ensureCapabilityEvidence.mjs: the draft-resolver prompt
// renderer + typed failure describer now live in
// capabilityDraftPromptRenderer.mjs. Focused pin of the direct import
// surface; the full BCIN-8194 prompt-deliverability suite (HTML-to-text
// inlining, token-ceiling shedding, UTF-8-safe truncation) stays in
// ensureCapabilityEvidence.test.mjs, unchanged, importing through the
// facade.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { renderCapabilityDraftPrompt, describeCapabilityFetchFailure } from '../../lib/capability/capabilityDraftPromptRenderer.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-draft-prompt-renderer-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')
const SLUG = 'capability-matrix-developer-report-editor-data-a1b2c3d4'
const ARTIFACT_TEXT = 'The grid metric position control offers Top and Bottom placement.'

function writeOkExportFixture() {
  const fetchRoot = join(dir, 'fetch-root')
  mkdirSync(fetchRoot, { recursive: true })
  writeFileSync(join(fetchRoot, 'att-2-confluence-424242.page.md'), ARTIFACT_TEXT)
  const manifest = {
    schema_version: 1, owner: 'orchestrator',
    attempts: [{
      attempt_id: 'att-2', tool: 'confluence-export', argv: [], started_at: 't0', finished_at: 't1',
      exit_code: 0, status: 'ok', query_or_url: '424242', result_urls: [], effective_url: null,
      artifact_id: 'att-2', artifact: 'att-2-confluence-424242.page.md', artifact_sha256: sha256(ARTIFACT_TEXT),
    }],
  }
  return { manifest, fetchRoot }
}

function writeFailedHttpFixture() {
  const fetchRoot = join(dir, 'fetch-root')
  mkdirSync(fetchRoot, { recursive: true })
  const manifest = {
    schema_version: 1, owner: 'orchestrator',
    attempts: [{
      attempt_id: 'att-4', tool: 'http-fetch', argv: [], started_at: 't0', finished_at: 't1', exit_code: null,
      status: 'error', reason: 'CAPABILITY_FETCH_PRIVATE_ADDRESS', http_status: null, query_or_url: 'https://x',
      result_urls: [], effective_url: null, artifact_id: null, artifact: null, artifact_sha256: null,
    }],
  }
  return { manifest, fetchRoot }
}

describe('renderCapabilityDraftPrompt — direct import from the new leaf', () => {
  it('inlines the ok grounding-eligible excerpt and states the citation grammar', async () => {
    const { manifest, fetchRoot } = writeOkExportFixture()
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot, slug: SLUG, decision: { feature_type: 'parity-port', legacy_reference: 'x' } })
    expect(result.ok).toBe(true)
    expect(result.prompt).toContain(SLUG)
    expect(result.prompt).toContain('receipt:att-2#att-2')
    expect(result.prompt).toMatch(/receipt:<attempt_id>#<artifact_id>/)
  })

  it('returns CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE with the failed grounding receipts when every grounding leg failed', async () => {
    const { manifest, fetchRoot } = writeFailedHttpFixture()
    const result = await renderCapabilityDraftPrompt({ manifest, fetchRoot, slug: SLUG, decision: {} })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE')
    expect(result.failures).toEqual([{ tool: 'http-fetch', status: 'error', reason: 'CAPABILITY_FETCH_PRIVATE_ADDRESS', http_status: null, query_or_url: 'https://x' }])
  })
})

describe('describeCapabilityFetchFailure — direct import from the new leaf', () => {
  it('names the receipt reason + a reachable NEXT_ACTION, never "repair the manifest by hand"', async () => {
    const { manifest, fetchRoot } = writeFailedHttpFixture()
    const rendered = await renderCapabilityDraftPrompt({ manifest, fetchRoot, slug: SLUG, decision: {} })
    const body = describeCapabilityFetchFailure(rendered, { featureId: 'BCIN-9001', fetchRoot, reentry: '--resume' })
    expect(body).toContain('CAPABILITY_FETCH_PRIVATE_ADDRESS')
    expect(body).toContain('--resume')
    expect(body).not.toMatch(/repair the fetch manifest\/artifacts/)
  })
})

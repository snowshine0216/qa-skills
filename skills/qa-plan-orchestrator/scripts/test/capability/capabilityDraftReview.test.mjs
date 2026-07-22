// Step 6 (plan 2026-07-18): the final-stage promote gate. A consumed draft
// capability article is surfaced for review at Phase 7 finalize and promoted
// draft->reviewed ONLY on explicit operator confirmation — never auto-promoted.
// The promote consults capabilityMatrixGuard so an ineligible flip is blocked.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finalizeConsumedDraftReview, collectGroundingReceipts, isPromoteConfirmed } from '../../lib/capability/capabilityDraftReview.mjs'
import { promoteCapabilityDraft } from '../../lib/capability/capabilityDraftAdmin.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/referenceHashing.mjs'

let mapDir, knowledgeDir, runDir
const FEATURE = 'BCIN-8337'
const SLUG = 'capability-matrix-advanced-sort'
const REFERENCE = 'Developer Report Editor sorting'
const REF_HASH = hashCapabilityReference(REFERENCE)

const ARTICLE_DRAFT = [
  '---', 'title: Capability Matrix — Advanced Sort', 'type: domain',
  'tags: [capability-matrix, advanced-sort]', 'source: legacy-capability-research/advanced-sort',
  'status: draft', '---', '', 'body', '',
].join('\n')

const writeShard = () => writeFileSync(join(mapDir, `${FEATURE}.json`), JSON.stringify({
  schema_version: 1, feature_key: FEATURE,
  entry: { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: SLUG, capability_reference_hash: REF_HASH },
}))
const writeArticle = (text = ARTICLE_DRAFT) => {
  mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
  writeFileSync(join(knowledgeDir, 'domain', `${SLUG}.md`), text)
}
const readArticle = () => readFileSync(join(knowledgeDir, 'domain', `${SLUG}.md`), 'utf8')
const writeManifest = () => {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `capability_fetch_manifest_${FEATURE}.json`), JSON.stringify({
    schema_version: 1, owner: 'orchestrator', reference: REFERENCE,
    attempts: [
      { attempt_id: 'att-1', tool: 'confluence-search', status: 'ambiguous', artifact: null, artifact_id: null },
      { attempt_id: 'att-2', tool: 'tavily', status: 'ok', artifact: 'att-2-tavily.md', artifact_id: 'att-2' },
      { attempt_id: 'att-7', tool: 'http-fetch', status: 'ok', artifact: 'att-7-http.artifact', artifact_id: 'att-7' },
    ],
  }))
}

beforeEach(() => {
  mapDir = mkdtempSync(join(tmpdir(), 'review-shards-'))
  knowledgeDir = mkdtempSync(join(tmpdir(), 'review-knowledge-'))
  runDir = mkdtempSync(join(tmpdir(), 'review-run-'))
})
afterEach(() => {
  for (const d of [mapDir, knowledgeDir, runDir]) rmSync(d, { recursive: true, force: true })
})

describe('isPromoteConfirmed — explicit opt-in only', () => {
  it('is false unless the env explicitly confirms', () => {
    expect(isPromoteConfirmed({})).toBe(false)
    expect(isPromoteConfirmed({ FQPO_PROMOTE_CONSUMED_DRAFTS: '0' })).toBe(false)
    expect(isPromoteConfirmed({ FQPO_PROMOTE_CONSUMED_DRAFTS: '1' })).toBe(true)
    expect(isPromoteConfirmed({ FQPO_PROMOTE_CONSUMED_DRAFTS: 'yes' })).toBe(true)
  })
})

describe('collectGroundingReceipts — only ok grounding-tool receipts', () => {
  it('returns the grounding receipt tokens from the manifest (never tavily/ambiguous)', async () => {
    writeManifest()
    const receipts = await collectGroundingReceipts(runDir, FEATURE)
    expect(receipts).toEqual(['receipt:att-7#att-7']) // http-fetch grounds; tavily + confluence-search do not
  })
  it('returns [] when no manifest exists (locally restored draft)', async () => {
    expect(await collectGroundingReceipts(runDir, FEATURE)).toEqual([])
  })
})

describe('finalizeConsumedDraftReview — final-stage promote gate (Step 6)', () => {
  it('no consumed draft (pendingReview null) -> no-op, no prompt, no promote', async () => {
    const logs = []
    const res = await finalizeConsumedDraftReview({ pendingReview: null, featureId: FEATURE, runDir, knowledgeDir, mapDir, env: {}, log: (m) => logs.push(m) })
    expect(res).toEqual({ prompted: [], promoted: [], declined: [] })
    expect(logs).toEqual([])
  })

  it('consumed draft + NO confirmation -> surfaces the review prompt (path + receipts), leaves status:draft, never promotes', async () => {
    writeShard(); writeArticle(); writeManifest()
    const logs = []
    let promoteCalled = false
    const res = await finalizeConsumedDraftReview({
      pendingReview: { slug: SLUG, path: join(knowledgeDir, 'domain', `${SLUG}.md`) },
      featureId: FEATURE, runDir, knowledgeDir, mapDir, env: {},
      promote: async () => { promoteCalled = true; return { ok: true } },
      log: (m) => logs.push(m),
    })
    expect(res).toEqual({ prompted: [SLUG], promoted: [], declined: [SLUG] })
    expect(promoteCalled).toBe(false)
    expect(logs.some((l) => l.includes('CAPABILITY_DRAFT_REVIEW_REQUIRED') && l.includes(SLUG) && l.includes('receipt:att-7#att-7'))).toBe(true)
    expect(readArticle()).toContain('status: draft') // untouched
  })

  it('consumed draft + explicit confirmation -> promotes draft->reviewed via the REAL promote (guard passes)', async () => {
    writeShard(); writeArticle(); writeManifest()
    const logs = []
    const res = await finalizeConsumedDraftReview({
      pendingReview: { slug: SLUG, path: join(knowledgeDir, 'domain', `${SLUG}.md`) },
      featureId: FEATURE, runDir, knowledgeDir, mapDir, env: { FQPO_PROMOTE_CONSUMED_DRAFTS: '1' },
      log: (m) => logs.push(m),
    })
    expect(res).toEqual({ prompted: [SLUG], promoted: [SLUG], declined: [] })
    expect(readArticle()).toContain('status: reviewed')
    expect(logs.some((l) => l.includes('CAPABILITY_DRAFT_PROMOTED'))).toBe(true)
  })
})

describe('promote consults capabilityMatrixGuard — an ineligible article is never flipped', () => {
  it('an article WITHOUT the capability-matrix tag is refused (guard blocks the bad flip), status untouched', async () => {
    writeShard()
    // Same slug/source, but the capability-matrix tag is missing -> isCapabilityMatrixEntry() is false.
    writeArticle(ARTICLE_DRAFT.replace('tags: [capability-matrix, advanced-sort]', 'tags: [advanced-sort]'))
    const result = await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId: FEATURE, slug: SLUG })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('CAPABILITY_DRAFT_ADMIN_PROVENANCE_MISMATCH')
    expect(readArticle()).toContain('status: draft') // never mutated
  })
})

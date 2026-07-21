// The safe promote/demote CLI (plan Item 5.2, ADR 0025 §5). Operator promotion
// is the ONLY trust gate for a draft article — no machine re-verification, no
// signature. This module must never mutate anything on a validation failure:
// wrong feature/slug/provenance is a no-op, not a partial write.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCapabilityDraftAdminCli } from '../../capability-draft-admin.mjs'
import { promoteCapabilityDraft, demoteCapabilityDraft } from '../../lib/capability/capabilityDraftAdmin.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/referenceHashing.mjs'

let mapDir
let knowledgeDir

const ARTICLE_DRAFT = [
  '---',
  'title: Capability Matrix — Advanced Sort',
  'type: domain',
  'tags: [capability-matrix, advanced-sort]',
  'source: legacy-capability-research/advanced-sort',
  'status: draft',
  '---',
  '',
  'body text unaffected by promote',
  '',
].join('\n')

const REFERENCE = 'Developer Report Editor sorting'
const REF_HASH = hashCapabilityReference(REFERENCE)

const writeShard = (key, entry) =>
  writeFileSync(join(mapDir, `${key}.json`), JSON.stringify({ schema_version: 1, feature_key: key, entry }, null, 2))

const writeArticle = (slug, text = ARTICLE_DRAFT) => {
  mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
  writeFileSync(join(knowledgeDir, 'domain', `${slug}.md`), text)
}

const readArticle = (slug) => readFileSync(join(knowledgeDir, 'domain', `${slug}.md`), 'utf8')

beforeEach(() => {
  mapDir = mkdtempSync(join(tmpdir(), 'admin-shards-'))
  knowledgeDir = mkdtempSync(join(tmpdir(), 'admin-knowledge-'))
})
afterEach(() => {
  rmSync(mapDir, { recursive: true, force: true })
  rmSync(knowledgeDir, { recursive: true, force: true })
})

describe('promoteCapabilityDraft — atomic status:draft -> reviewed, nothing else changes', () => {
  it('flips status to reviewed when feature/slug/provenance all match', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')

    const result = await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })

    expect(result.ok).toBe(true)
    const text = readArticle('capability-matrix-advanced-sort')
    expect(text).toMatch(/^status: reviewed$/m)
    expect(text).toMatch(/^title: Capability Matrix — Advanced Sort$/m) // untouched
    expect(text).toMatch(/^tags: \[capability-matrix, advanced-sort\]$/m) // untouched
    expect(text).toContain('body text unaffected by promote') // untouched
  })

  it('is idempotent — promoting an already-reviewed article succeeds without rewriting it', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort', ARTICLE_DRAFT.replace('status: draft', 'status: reviewed'))
    const before = readArticle('capability-matrix-advanced-sort')

    const result = await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })

    expect(result.ok).toBe(true)
    expect(readArticle('capability-matrix-advanced-sort')).toBe(before)
  })

  it.each([
    ['wrong feature', 'BCIN-9999', 'capability-matrix-advanced-sort'],
    ['wrong slug', 'BCIN-8337', 'capability-matrix-unrelated'],
  ])('refuses with NO mutation on %s', async (_label, featureId, slug) => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')
    const before = readArticle('capability-matrix-advanced-sort')

    const result = await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId, slug })

    expect(result.ok).toBe(false)
    expect(readArticle('capability-matrix-advanced-sort')).toBe(before)
  })

  it('refuses an unassociated article (shard has no capability_matrix at all)', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required' })
    writeArticle('capability-matrix-advanced-sort')
    const before = readArticle('capability-matrix-advanced-sort')

    const result = await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })

    expect(result.ok).toBe(false)
    expect(readArticle('capability-matrix-advanced-sort')).toBe(before)
  })

  it('refuses provenance mismatch (article source/tag do not identify it as this capability-matrix slug)', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort', [
      '---', 'title: Unrelated', 'type: domain', 'tags: [other]', 'source: some-other-origin', 'status: draft', '---', '', 'body',
    ].join('\n'))
    const before = readArticle('capability-matrix-advanced-sort')

    const result = await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })

    expect(result.ok).toBe(false)
    expect(readArticle('capability-matrix-advanced-sort')).toBe(before)
  })

  it('fails when the article file does not exist, no mutation possible', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    const result = await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })
    expect(result.ok).toBe(false)
    expect(existsSync(join(knowledgeDir, 'domain', 'capability-matrix-advanced-sort.md'))).toBe(false)
  })
})

describe('demoteCapabilityDraft — removes only this feature\'s binding; deletes article only when unreferenced', () => {
  it('removes the association but KEEPS the article when another feature still references the slug', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeShard('BCIN-8729', { feature_type: 'parity-port', legacy_reference: 'other ref', capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: hashCapabilityReference('other ref') })
    writeArticle('capability-matrix-advanced-sort')

    const result = await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })

    expect(result.ok).toBe(true)
    expect(result.remaining).toEqual(['BCIN-8729'])
    expect(existsSync(join(knowledgeDir, 'domain', 'capability-matrix-advanced-sort.md'))).toBe(true)
    const shard8337 = JSON.parse(readFileSync(join(mapDir, 'BCIN-8337.json'), 'utf8'))
    expect(shard8337.entry.capability_matrix).toBeUndefined()
  })

  it('deletes the article when this was the LAST binding', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')

    const result = await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })

    expect(result.ok).toBe(true)
    expect(result.remaining).toEqual([])
    expect(existsSync(join(knowledgeDir, 'domain', 'capability-matrix-advanced-sort.md'))).toBe(false)
  })

  it('refuses a wrong-slug demote with no mutation', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')

    const result = await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-wrong' })

    expect(result.ok).toBe(false)
    expect(existsSync(join(knowledgeDir, 'domain', 'capability-matrix-advanced-sort.md'))).toBe(true)
  })

  it('is idempotent — demoting twice in a row succeeds both times with the same outcome', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')

    const first = await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })
    expect(first).toMatchObject({ ok: true, remaining: [], articleDeleted: true })

    const second = await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })
    expect(second).toMatchObject({ ok: true, remaining: [], articleDeleted: false }) // already gone — nothing left to delete
  })

  it('a feature never bound to this slug, with no other users, reports zero remaining and removes the orphaned article', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'not-applicable' })
    writeArticle('capability-matrix-advanced-sort')

    const result = await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })

    expect(result).toMatchObject({ ok: true, remaining: [], articleDeleted: true })
    expect(existsSync(join(knowledgeDir, 'domain', 'capability-matrix-advanced-sort.md'))).toBe(false)
  })

  it('an interrupted demote (article already gone) still clears the association, never leaves it dangling', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    // no article written — simulates a prior interrupted demote that deleted the file but not yet the binding
    const result = await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId: 'BCIN-8337', slug: 'capability-matrix-advanced-sort' })
    expect(result.ok).toBe(true)
    const shard = JSON.parse(readFileSync(join(mapDir, 'BCIN-8337.json'), 'utf8'))
    expect(shard.entry.capability_matrix).toBeUndefined()
  })
})

describe('runCapabilityDraftAdminCli — argv parsing + injected paths', () => {
  it('promote via CLI argv, injected shard-dir/knowledge paths', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')

    const exitCode = await runCapabilityDraftAdminCli(
      ['promote', '--feature', 'BCIN-8337', '--slug', 'capability-matrix-advanced-sort'],
      { mapDir, knowledgeDir },
    )
    expect(exitCode).toBe(0)
    expect(readArticle('capability-matrix-advanced-sort')).toMatch(/^status: reviewed$/m)
  })

  it('demote via CLI argv', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')

    const exitCode = await runCapabilityDraftAdminCli(
      ['demote', '--feature', 'BCIN-8337', '--slug', 'capability-matrix-advanced-sort'],
      { mapDir, knowledgeDir },
    )
    expect(exitCode).toBe(0)
    expect(existsSync(join(knowledgeDir, 'domain', 'capability-matrix-advanced-sort.md'))).toBe(false)
  })

  it('exits nonzero on validation failure (wrong slug), never mutating', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required', capability_matrix: 'capability-matrix-advanced-sort', capability_reference_hash: REF_HASH })
    writeArticle('capability-matrix-advanced-sort')
    const before = readArticle('capability-matrix-advanced-sort')

    const exitCode = await runCapabilityDraftAdminCli(
      ['promote', '--feature', 'BCIN-8337', '--slug', 'capability-matrix-wrong'],
      { mapDir, knowledgeDir },
    )
    expect(exitCode).not.toBe(0)
    expect(readArticle('capability-matrix-advanced-sort')).toBe(before)
  })

  it('exits nonzero and does nothing on an unknown verb', async () => {
    const exitCode = await runCapabilityDraftAdminCli(['bogus-verb', '--feature', 'X', '--slug', 'y'], { mapDir, knowledgeDir })
    expect(exitCode).not.toBe(0)
  })

  it('exits nonzero when --feature or --slug is missing', async () => {
    expect(await runCapabilityDraftAdminCli(['promote', '--slug', 'y'], { mapDir, knowledgeDir })).not.toBe(0)
    expect(await runCapabilityDraftAdminCli(['promote', '--feature', 'X'], { mapDir, knowledgeDir })).not.toBe(0)
  })
})

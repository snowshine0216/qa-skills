import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flipDraftToReviewed, buildPromoteManifest, applyPromotion, runPromotePass } from '../../lib/promote/promote.mjs'
import { buildCatalog } from '../../lib/catalog/catalogBuilder.mjs'
import { writeCatalogAndIndex } from '../../lib/catalog/catalogWriter.mjs'

function tmp() { return mkdtempSync(join(tmpdir(), 'promote-')) }

function writeArticle(dir, type, slug, status, tags = ['grid']) {
  mkdirSync(join(dir, type), { recursive: true })
  writeFileSync(join(dir, type, `${slug}.md`),
    `---\ntitle: ${slug}\ntype: ${type}\ntags: [${tags.join(', ')}]\nsource: qa/${slug}\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: ${status}\n---\n\n${slug} body.\n`)
}

describe('flipDraftToReviewed', () => {
  it('rewrites status to reviewed and bumps updated_at in place', async () => {
    const dir = tmp()
    writeArticle(dir, 'operational', 'novel', 'draft')
    const res = await flipDraftToReviewed(dir, { slug: 'novel', type: 'operational' }, '2026-05-01T00:00:00Z')
    const written = readFileSync(join(dir, 'operational', 'novel.md'), 'utf8')
    expect(res.error).toBeUndefined()
    expect(written).toContain('status: reviewed')
    expect(written).toContain('updated_at: 2026-05-01T00:00:00Z')
    expect(written).toContain('created_at: 2026-04-18T00:00:00Z')
    expect(written).toContain('novel body.')
    rmSync(dir, { recursive: true, force: true })
  })

  it('returns an error when the article file is missing', async () => {
    const dir = tmp()
    const res = await flipDraftToReviewed(dir, { slug: 'ghost', type: 'operational' }, '2026-05-01T00:00:00Z')
    expect(res.error).toMatch(/ghost/)
    rmSync(dir, { recursive: true, force: true })
  })

  // Item 3.6 (ADR 0025 incident note): flipDraftToReviewed IS the "auto-flip"
  // operation named in the incident ("the fuse flipped it to status: reviewed").
  // Defense-in-depth: even if a caller somehow invokes this directly on the
  // capability-matrix article (bypassing planPromotions' selector-level exclusion),
  // it must refuse rather than silently promote a hand-curated article in place.
  it('refuses to flip a capability-matrix-tagged article and leaves its bytes unchanged', async () => {
    const dir = tmp()
    mkdirSync(join(dir, 'domain'), { recursive: true })
    const before = `---\ntitle: Capability Matrix\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: legacy-capability-research/advanced-sort\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`
    writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), before)
    const res = await flipDraftToReviewed(dir, { slug: 'capability-matrix-advanced-sort', type: 'domain' }, '2026-05-01T00:00:00Z')
    expect(res.error).toMatch(/^FUSE_CAPABILITY_MATRIX_FORBIDDEN:/)
    expect(readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')).toBe(before)
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('buildPromoteManifest', () => {
  it('builds a qa-wiki-compiler manifest that merges the draft into the target', async () => {
    const dir = tmp()
    writeArticle(dir, 'operational', 'base', 'reviewed')
    writeArticle(dir, 'operational', 'newdraft', 'draft')
    const out = buildPromoteManifest({
      knowledgeDir: dir,
      draft: { slug: 'newdraft', type: 'operational', source: 'qa/newdraft' },
      target: { slug: 'base', type: 'operational', source: 'qa/base' },
      nowIso: '2026-05-01T00:00:00Z',
    })
    expect(out.manifest.requests[0].openclaw.agentName).toBe('qa-wiki-compiler')
    expect(out.manifest.requests[0].openclaw.args.output_file).toBe(out.outputFile)
    expect(out.prompt).toContain('base body.')      // existing/target content
    expect(out.prompt).toContain('newdraft body.')  // new/draft content
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('applyPromotion', () => {
  it('writes the merged article as reviewed and archives the draft', async () => {
    const dir = tmp()
    writeArticle(dir, 'operational', 'base', 'reviewed')
    writeArticle(dir, 'operational', 'newdraft', 'draft')
    const merged = `---\ntitle: base\ntype: operational\ntags: [grid, sort]\nsource: qa/base\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-05-01T00:00:00Z\nstatus: draft\n---\n\nmerged.\n## Key Facts\n- x\n`
    const res = await applyPromotion({
      knowledgeDir: dir,
      target: { slug: 'base', type: 'operational' },
      draft: { slug: 'newdraft', type: 'operational' },
      llmOutput: merged,
    })
    expect(res.error).toBeUndefined()
    expect(readFileSync(join(dir, 'operational', 'base.md'), 'utf8')).toContain('status: reviewed')
    expect(existsSync(join(dir, 'operational', 'newdraft.md'))).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  // "forged manifest" required case at the promote surface: a manifest naming the
  // capability article as `_draft` (the archive role applyPromotion feeds into
  // writeFusedArticle's sourcesToArchive) must fail and leave it byte-unchanged.
  it('refuses when the forged _draft is the capability-matrix article, and leaves it byte-unchanged', async () => {
    const dir = tmp()
    writeArticle(dir, 'operational', 'base', 'reviewed')
    mkdirSync(join(dir, 'domain'), { recursive: true })
    const capBefore = `---\ntitle: Capability Matrix\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: legacy-capability-research/advanced-sort\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`
    writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), capBefore)
    const merged = `---\ntitle: base\ntype: operational\ntags: [grid]\nsource: qa/base\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-05-01T00:00:00Z\nstatus: draft\n---\n\nmerged.\n`
    const res = await applyPromotion({
      knowledgeDir: dir,
      target: { slug: 'base', type: 'operational' },
      draft: { slug: 'capability-matrix-advanced-sort', type: 'domain' },
      llmOutput: merged,
    })
    expect(res.error).toMatch(/^FUSE_CAPABILITY_MATRIX_FORBIDDEN:/)
    expect(readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')).toBe(capBefore)
    expect(readFileSync(join(dir, 'operational', 'base.md'), 'utf8')).toContain('status: reviewed') // untouched, not flipped
    rmSync(dir, { recursive: true, force: true })
  })
})

// Item 3.6 (ADR 0025 incident note): runPromotePass must never present a
// capability-matrix draft to flipNovel or to the pending-merge dispatch, and it
// must say so loudly (§5 "consume + surface loudly", not silent-skip) with the
// exact PROMOTE_SKIP_CAPABILITY_MATRIX line.
describe('runPromotePass capability-matrix exclusion', () => {
  async function reindex(dir) {
    const { catalog } = await buildCatalog(dir)
    writeCatalogAndIndex(dir, catalog)
  }

  it('never flips a capability-matrix draft and logs the exact PROMOTE_SKIP_CAPABILITY_MATRIX message', async () => {
    const dir = tmp()
    mkdirSync(join(dir, 'domain'), { recursive: true })
    writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'),
      `---\ntitle: Capability Matrix\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: legacy-capability-research/advanced-sort\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`)
    writeArticle(dir, 'operational', 'novel', 'draft', ['unique-topic'])
    await reindex(dir)

    const pass = await runPromotePass({ knowledgeDir: dir, nowIso: '2026-05-01T00:00:00Z' })

    expect(pass.flipped).toEqual(['novel'])
    expect(readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')).toContain('status: draft')
    expect(pass.skippedCapabilityMatrix).toEqual([
      'PROMOTE_SKIP_CAPABILITY_MATRIX: domain/capability-matrix-advanced-sort.md is a hand-curated capability article — excluded from promote (never fused, never auto-flipped)',
    ])
    expect(pass.pending).toBeNull()
    rmSync(dir, { recursive: true, force: true })
  })
})

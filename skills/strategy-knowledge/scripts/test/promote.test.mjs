import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flipDraftToReviewed, buildPromoteManifest, applyPromotion } from '../lib/promote.mjs'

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
})

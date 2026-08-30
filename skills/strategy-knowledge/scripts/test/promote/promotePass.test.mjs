import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildCatalog } from '../../lib/catalog/catalogBuilder.mjs'
import { writeCatalogAndIndex } from '../../lib/catalog/catalogWriter.mjs'
import { runPromotePass } from '../../lib/promote/promote.mjs'

function writeArticle(dir, type, slug, status, tags, title = slug) {
  mkdirSync(join(dir, type), { recursive: true })
  writeFileSync(join(dir, type, `${slug}.md`),
    `---\ntitle: ${title}\ntype: ${type}\ntags: [${tags.join(', ')}]\nsource: qa/${slug}\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: ${status}\n---\n\n${slug} body.\n`)
}

async function reindex(dir) {
  const { catalog } = await buildCatalog(dir)
  writeCatalogAndIndex(dir, catalog)
}

describe('runPromotePass', () => {
  it('flips novel drafts to reviewed and surfaces the first draft-with-target as pending', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'promote-pass-'))
    writeArticle(dir, 'operational', 'base', 'reviewed', ['grid', 'sort'], 'Grid sort behavior')
    writeArticle(dir, 'operational', 'mergeable', 'draft', ['grid', 'sort'], 'Grid sort patterns')  // has target → base
    writeArticle(dir, 'operational', 'novel', 'draft', ['unique-topic'])       // no target → flip
    await reindex(dir)

    const res = await runPromotePass({ knowledgeDir: dir, nowIso: '2026-05-01T00:00:00Z' })

    expect(res.flipped).toEqual(['novel'])
    expect(readFileSync(join(dir, 'operational', 'novel.md'), 'utf8')).toContain('status: reviewed')
    expect(res.pending?.draft.slug).toBe('mergeable')
    expect(res.pending?.target.slug).toBe('base')
    expect(res.errors).toEqual([])
    rmSync(dir, { recursive: true, force: true })
  })

  it('returns no pending and no flips when there are no drafts', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'promote-pass-'))
    writeArticle(dir, 'operational', 'base', 'reviewed', ['grid'])
    await reindex(dir)
    const res = await runPromotePass({ knowledgeDir: dir, nowIso: '2026-05-01T00:00:00Z' })
    expect(res.flipped).toEqual([])
    expect(res.pending).toBeNull()
    expect(res.draftCount).toBe(0)
    rmSync(dir, { recursive: true, force: true })
  })
})

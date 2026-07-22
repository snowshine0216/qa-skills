import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFusedArticle } from '../../lib/compile/articleCompiler.mjs'

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'),
    `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nExisting body.\n`)
}

describe('writeFusedArticle', () => {
  it('replaces the target slug with fused content, preserves created_at, bumps updated_at', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fuse-write-'))
    seed(dir)
    const fused = `---\ntitle: Existing\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-19T12:00:00Z\nstatus: draft\n---\n\nFused body.\n\n## Key Facts\n- Merged fact\n`
    const target = {
      slug: 'existing-BCIN-2681', type: 'operational',
    }
    const result = await writeFusedArticle({
      knowledgeDir: dir, target, fusedLlmOutput: fused, sourcesToArchive: [],
    })
    expect(existsSync(result.articlePath)).toBe(true)
    const written = readFileSync(result.articlePath, 'utf8')
    expect(written).toContain('created_at: 2026-04-18T00:00:00Z')
    expect(written).toContain('updated_at: 2026-04-19T12:00:00Z')
    expect(written).toContain('## Key Facts')
    rmSync(dir, { recursive: true, force: true })
  })

  it('rejects fused output that drops created_at', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fuse-write-'))
    seed(dir)
    const bad = `---\ntitle: X\ntype: operational\ntags: []\nsource: qa/X\nupdated_at: 2026-04-19T12:00:00Z\nstatus: draft\n---\n\nBody.\n`
    const target = { slug: 'existing-BCIN-2681', type: 'operational' }
    const result = await writeFusedArticle({
      knowledgeDir: dir, target, fusedLlmOutput: bad, sourcesToArchive: [],
    })
    expect(result.error).toMatch(/created_at/)
    rmSync(dir, { recursive: true, force: true })
  })
})

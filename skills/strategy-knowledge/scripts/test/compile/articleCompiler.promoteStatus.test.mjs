import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFusedArticle } from '../../lib/compile/articleCompiler.mjs'

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  writeFileSync(join(dir, 'operational', 'base.md'),
    `---\ntitle: Base\ntype: operational\ntags: [grid]\nsource: qa/base\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: reviewed\n---\n\nBase body.\n`)
  writeFileSync(join(dir, 'operational', 'draft.md'),
    `---\ntitle: Draft\ntype: operational\ntags: [grid]\nsource: qa/draft\ncreated_at: 2026-04-19T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nDraft body.\n`)
}

const fused = `---\ntitle: Base\ntype: operational\ntags: [grid, sort]\nsource: qa/base\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-20T00:00:00Z\nstatus: draft\n---\n\nFused.\n## Key Facts\n- merged\n`

describe('writeFusedArticle status option (promote)', () => {
  it('defaults to draft when status not supplied (back-compat)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'promote-write-'))
    seed(dir)
    const result = await writeFusedArticle({
      knowledgeDir: dir, target: { slug: 'base', type: 'operational' }, fusedLlmOutput: fused, sourcesToArchive: [],
    })
    expect(readFileSync(result.articlePath, 'utf8')).toContain('status: draft')
    rmSync(dir, { recursive: true, force: true })
  })

  it('writes status: reviewed when status="reviewed" and archives the draft', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'promote-write-'))
    seed(dir)
    const result = await writeFusedArticle({
      knowledgeDir: dir,
      target: { slug: 'base', type: 'operational' },
      fusedLlmOutput: fused,
      sourcesToArchive: [{ slug: 'draft', type: 'operational' }],
      status: 'reviewed',
    })
    expect(readFileSync(result.articlePath, 'utf8')).toContain('status: reviewed')
    expect(result.archived.length).toBe(1)
    expect(result.archived[0]).toMatch(/draft\.md\.archived-/)
    rmSync(dir, { recursive: true, force: true })
  })
})

import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { spawnSync } from 'node:child_process'
import { buildCatalog } from '../../lib/catalog/catalogBuilder.mjs'
import { writeCatalogAndIndex } from '../../lib/catalog/catalogWriter.mjs'
import { main } from '../../lib/promote/cmd-promote.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib', 'promote', 'cmd-promote.mjs')

function writeArticle(dir, type, slug, status, tags, title = slug) {
  mkdirSync(join(dir, type), { recursive: true })
  writeFileSync(join(dir, type, `${slug}.md`),
    `---\ntitle: ${title}\ntype: ${type}\ntags: [${tags.join(', ')}]\nsource: qa/${slug}\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: ${status}\n---\n\n${slug} body.\n`)
}
async function reindex(dir) {
  const { catalog } = await buildCatalog(dir)
  writeCatalogAndIndex(dir, catalog)
}

describe('cmd-promote main()', () => {
  it('emit: flips novel drafts and writes a promote manifest for the mergeable draft', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-promote-'))
    writeArticle(dir, 'operational', 'base', 'reviewed', ['grid', 'sort'], 'Grid sort behavior')
    writeArticle(dir, 'operational', 'mergeable', 'draft', ['grid', 'sort'], 'Grid sort patterns')
    writeArticle(dir, 'operational', 'novel', 'draft', ['unique-topic'])
    await reindex(dir)

    const code = await main([dir])
    expect(code).toBe(0)
    expect(readFileSync(join(dir, 'operational', 'novel.md'), 'utf8')).toContain('status: reviewed')
    const manifestPath = join(dir, 'raw', '_promote', 'mergeable', 'spawn_manifest_promote.json')
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest._target.slug).toBe('base')
    expect(manifest._draft.slug).toBe('mergeable')
    rmSync(dir, { recursive: true, force: true })
  })

  it('apply: merges the LLM output into the reviewed base and archives the draft', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-promote-'))
    writeArticle(dir, 'operational', 'base', 'reviewed', ['grid', 'sort'], 'Grid sort behavior')
    writeArticle(dir, 'operational', 'mergeable', 'draft', ['grid', 'sort'], 'Grid sort patterns')
    await reindex(dir)
    await main([dir]) // emit to produce the manifest

    const outDir = join(dir, 'raw', '_promote', 'mergeable')
    const outFile = join(outDir, 'llm_promote_output.md')
    writeFileSync(outFile,
      `---\ntitle: base\ntype: operational\ntags: [grid, sort]\nsource: qa/base\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-05-01T00:00:00Z\nstatus: reviewed\n---\n\nmerged.\n## Key Facts\n- x\n`)

    const code = await main([dir, '--promote-output', outFile])
    expect(code).toBe(0)
    expect(readFileSync(join(dir, 'operational', 'base.md'), 'utf8')).toContain('status: reviewed')
    expect(existsSync(join(dir, 'operational', 'mergeable.md'))).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  it('subprocess smoke: exits 0 with no drafts (main guard fires)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-promote-'))
    writeArticle(dir, 'operational', 'base', 'reviewed', ['grid'])
    await reindex(dir)
    const r = spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/No mergeable drafts/)
    rmSync(dir, { recursive: true, force: true })
  })

  // Item 3.6 (ADR 0025 incident note): the emit path must surface the exact
  // PROMOTE_SKIP_CAPABILITY_MATRIX line for the operator, never flip the capability
  // article, never propose it as a fuse target/draft, and never touch its bytes.
  it('emit: logs the exact PROMOTE_SKIP_CAPABILITY_MATRIX line and leaves the capability article untouched', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-promote-'))
    mkdirSync(join(dir, 'domain'), { recursive: true })
    const capabilityArticle = `---\ntitle: Capability Matrix — Advanced Sort\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: legacy-capability-research/advanced-sort\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`
    writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), capabilityArticle)
    writeArticle(dir, 'operational', 'base', 'reviewed', ['grid'])
    writeArticle(dir, 'operational', 'novel', 'draft', ['unique-topic'])
    await reindex(dir)

    const code = await main([dir])
    expect(code).toBe(0)
    expect(readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')).toBe(capabilityArticle)
    rmSync(dir, { recursive: true, force: true })
  })

  it('emit subprocess: stdout contains the exact PROMOTE_SKIP_CAPABILITY_MATRIX line', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-promote-'))
    mkdirSync(join(dir, 'domain'), { recursive: true })
    writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'),
      `---\ntitle: Capability Matrix — Advanced Sort\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: legacy-capability-research/advanced-sort\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`)
    await reindex(dir)
    const r = spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain(
      'PROMOTE_SKIP_CAPABILITY_MATRIX: domain/capability-matrix-advanced-sort.md is a hand-curated capability article — excluded from promote (never fused, never auto-flipped)'
    )
    rmSync(dir, { recursive: true, force: true })
  })
})

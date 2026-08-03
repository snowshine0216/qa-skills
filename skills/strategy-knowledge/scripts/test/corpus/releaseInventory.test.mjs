import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildReleaseCorpus } from '../../lib/corpus/corpusBuild.mjs'
import { verifyReleaseInventory } from '../../lib/corpus/releaseInventory.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('release corpus accounting', () => {
  it('indexes and dispositions every frozen page while staging stays separate from live knowledge', async () => {
    const root = mkdtempSync(join(tmpdir(), 'release-corpus-'))
    roots.push(root)
    const mirrorRoot = join(root, 'sources', 'fixture')
    const knowledgeRoot = join(root, 'knowledge')
    const pagePath = 'pages/1/versions/1/page.md'
    await mkdir(join(mirrorRoot, 'pages/1/versions/1'), { recursive: true })
    await mkdir(join(knowledgeRoot, 'domain'), { recursive: true })
    await mkdir(join(knowledgeRoot, 'operational'), { recursive: true })
    await writeFile(join(mirrorRoot, pagePath), '# QA Summary\nLibrary dashboard and document functional coverage.')
    const manifest = {
      source_id: 'fixture', release: '26.08', snapshot_id: 'sha256:snapshot',
      counts: { frozen_discovered: 2, terminally_accounted: 2 },
      pages: [
        { page_id: '1', version: 1, title: 'BCIN-1 Dashboard', status: 'mirrored', body_path: pagePath, body_sha256: 'a', attachments: [] },
        { page_id: '2', version: 1, title: 'BCIN-2 placeholder', status: 'excluded', attachments: [{ attachment_id: 'missing', attachment_version: 1, error: 'restricted source attachment' }] },
      ],
    }

    const result = await buildReleaseCorpus({ mirrorRoot, knowledgeRoot, manifest, now: '2026-08-03T00:00:00Z' })
    const verification = verifyReleaseInventory(result.inventory)

    expect(verification).toMatchObject({ valid: true, counts: { frozen: 2, accounted: 2, indexed: 2, dispositioned: 2 } })
    expect(verification.document_page_ids).toEqual(['1'])
    expect(result.inventory.pages.map(row => row.knowledge_disposition)).toEqual(['staged', 'not-eligible'])
    expect(result.inventory.pages[1].attachment_status).toMatchObject({ total: 1, unresolved: 0 })
    expect(result.inventory.pages[0].facets.product_objects).toContain('dashboard')
    expect(result.inventory.pages[0].version).toBe(1)
    expect(result.artifactIndex.artifacts.some(row => row.kind === 'staging-proposal')).toBe(true)
    expect(existsSync(join(knowledgeRoot, 'inventory/releases/26.08.json'))).toBe(true)
    expect(readFileSync(join(knowledgeRoot, 'feedback/events.jsonl'), 'utf8')).toBe('')
    expect(existsSync(join(knowledgeRoot, 'domain', 'bcin-1-dashboard.md'))).toBe(false)
  })
})

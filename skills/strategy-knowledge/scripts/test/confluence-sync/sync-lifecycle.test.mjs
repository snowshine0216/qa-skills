import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildReleaseCorpus } from '../../lib/corpus/corpusBuild.mjs'
import { resolveSyncDataPaths, resolveSyncRunPaths } from '../../lib/confluence-sync/syncLifecycle.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('canonical sync lifecycle paths', () => {
  it('uses the shared identity and main-output run root for a new production run', () => {
    const paths = resolveSyncRunPaths({
      mainRoot: '/main', sourceId: 'cqt-feature-qa', release: '26.08',
      now: () => new Date('2026-08-04T00:00:00.123Z'),
      randomBytes: () => Buffer.from('11111111', 'hex'),
    })
    const runId = 'cqt-feature-qa-26.08-20260804T000000123Z-11111111'
    expect(paths).toEqual({
      runId,
      runDir: `/main/output/strategy-knowledge/confluence-sync/runs/${runId}`,
      scratchDir: `/main/output/strategy-knowledge/confluence-sync/runs/${runId}/scratch`,
    })
  })

  it('stages mutable mirror and corpus data under authoritative main output', () => {
    expect(resolveSyncDataPaths({ mainRoot: '/main', sourceId: 'cqt-feature-qa' })).toEqual({
      outputDir: '/main/output/strategy-knowledge/confluence-sync/mirror/cqt-feature-qa',
      knowledgeRoot: '/main/output/strategy-knowledge/confluence-sync/staging',
    })
  })

  it('partitions every mutable sync artifact by source and release', () => {
    expect(resolveSyncDataPaths({ mainRoot: '/main', sourceId: 'cqt-feature-qa', release: '26.07' })).toEqual({
      outputDir: '/main/output/strategy-knowledge/confluence-sync/mirror/cqt-feature-qa/26.07',
      manifestPath: '/main/output/strategy-knowledge/confluence-sync/mirror/cqt-feature-qa/26.07/manifest.json',
      knowledgeRoot: '/main/output/strategy-knowledge/confluence-sync/staging/cqt-feature-qa/26.07',
      inventoryDir: '/main/output/strategy-knowledge/confluence-sync/staging/cqt-feature-qa/26.07/inventory',
      releaseIndexPath: '/main/output/strategy-knowledge/confluence-sync/staging/cqt-feature-qa/26.07/inventory/releases/26.07.json',
    })

    const next = resolveSyncDataPaths({ mainRoot: '/main', sourceId: 'cqt-feature-qa', release: '26.08' })
    expect(next.outputDir).not.toBe('/main/output/strategy-knowledge/confluence-sync/mirror/cqt-feature-qa/26.07')
    expect(next.releaseIndexPath).not.toContain('/26.07/')
  })

  it('builds a release partition without nesting another staging directory', async () => {
    const root = mkdtempSync(join(tmpdir(), 'partitioned-corpus-'))
    roots.push(root)
    const mirrorRoot = join(root, 'mirror')
    const knowledgeRoot = join(root, 'staging', 'cqt-feature-qa', '26.08')
    const pagePath = 'pages/1/versions/1/page.md'
    await mkdir(join(mirrorRoot, 'pages/1/versions/1'), { recursive: true })
    await writeFile(join(mirrorRoot, pagePath), '# QA Summary\nDashboard coverage.')
    const manifest = {
      source_id: 'cqt-feature-qa', release: '26.08', snapshot_id: 'sha256:snapshot',
      counts: { frozen_discovered: 1, terminally_accounted: 1 },
      pages: [{ page_id: '1', version: 1, title: 'BCIN-1 Dashboard', status: 'mirrored', body_path: pagePath, attachments: [] }],
    }

    await buildReleaseCorpus({ mirrorRoot, knowledgeRoot, manifest, now: '2026-08-07T00:00:00Z' })

    expect(existsSync(join(knowledgeRoot, 'staging'))).toBe(true)
    expect(existsSync(join(knowledgeRoot, 'staging', 'staging'))).toBe(false)
    expect(existsSync(join(knowledgeRoot, 'inventory', 'artifacts.json'))).toBe(true)
    expect(existsSync(join(knowledgeRoot, 'inventory', 'lineage.json'))).toBe(true)
    expect(existsSync(join(knowledgeRoot, 'inventory', 'releases', '26.08.json'))).toBe(true)
    expect(readFileSync(join(knowledgeRoot, 'feedback', 'events.jsonl'), 'utf8')).toBe('')
    const proposalFiles = await readdir(join(knowledgeRoot, 'staging'))
    expect(proposalFiles.some(file => file.endsWith('.json'))).toBe(true)
  })
})

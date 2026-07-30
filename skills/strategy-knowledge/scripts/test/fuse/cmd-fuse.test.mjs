import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const CMD = fileURLToPath(new URL('../../lib/fuse/cmd-fuse.mjs', import.meta.url))

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  const common = (title, slug, created) =>
    `---\ntitle: ${title}\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: ${created}\nupdated_at: ${created}\nstatus: draft\n---\n\n## Key Facts\n- Fact ${slug}\n`
  writeFileSync(join(dir, 'operational', 'a-BCIN-2681.md'), common('A', 'a', '2026-04-18T00:00:00Z'))
  writeFileSync(join(dir, 'operational', 'b-BCIN-2681.md'), common('B', 'b', '2026-04-18T12:00:00Z'))
  writeFileSync(join(dir, 'operational', 'c-BCIN-2681.md'), common('C', 'c', '2026-04-19T00:00:00Z'))
  writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
    schema_version: 1, content_hash: 'x',
    entries: [
      { slug: 'a-BCIN-2681', title: 'A', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T00:00:00Z' },
      { slug: 'b-BCIN-2681', title: 'B', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T12:00:00Z' },
      { slug: 'c-BCIN-2681', title: 'C', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-19T00:00:00Z' },
    ],
  }))
}

describe('cmd-fuse orchestrator emit', () => {
  it('identifies the oldest as target and emits a fuse manifest that lists the other two as archives', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-fuse-'))
    seed(dir)
    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681',
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })
    expect(res.status).toBe(0)
    const match = res.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)
    expect(match).not.toBeNull()
    const manifest = JSON.parse(readFileSync(match[1], 'utf8'))
    expect(manifest._target.slug).toBe('a-BCIN-2681')
    const archiveSlugs = manifest._archives.map(a => a.slug).sort()
    expect(archiveSlugs).toEqual(['b-BCIN-2681', 'c-BCIN-2681'])
    rmSync(dir, { recursive: true, force: true })
  })

  it('exits 1 with error when --fuse-output is given but spawn_manifest_fuse.json is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-fuse-'))
    mkdirSync(join(dir, 'operational'), { recursive: true })
    writeFileSync(join(dir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
    const rawDir = join(dir, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawDir, { recursive: true })
    const fuseOutFile = join(rawDir, 'llm_fuse_output.md')
    writeFileSync(fuseOutFile, 'content')
    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681', '--fuse-output', fuseOutFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/missing manifest/i)
    rmSync(dir, { recursive: true, force: true })
  })

  it('prints a message and exits 0 when fewer than 2 same-source articles exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-fuse-'))
    mkdirSync(join(dir, 'operational'), { recursive: true })
    writeFileSync(join(dir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681',
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/no duplicates/i)
    rmSync(dir, { recursive: true, force: true })
  })

  // Item 3.6 (ADR 0025 incident note): explicit `fuse` picks the oldest same-source
  // entry as target and everything else as duplicates-to-archive. A capability-matrix
  // entry sharing the run's source key must be excluded from BOTH roles — it must
  // never become the target, and it must never be swept into _archives.
  it('excludes a capability-matrix-tagged entry from both target and duplicate/_archives selection, even as the oldest same-source match', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-fuse-'))
    mkdirSync(join(dir, 'operational'), { recursive: true })
    mkdirSync(join(dir, 'domain'), { recursive: true })
    const common = (title, slug, created) =>
      `---\ntitle: ${title}\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: ${created}\nupdated_at: ${created}\nstatus: draft\n---\n\n## Key Facts\n- Fact ${slug}\n`
    // Oldest entry (would normally be picked as target) is the capability article.
    writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'),
      `---\ntitle: Capability Matrix — Advanced Sort\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-17T00:00:00Z\nupdated_at: 2026-04-17T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`)
    writeFileSync(join(dir, 'operational', 'a-BCIN-2681.md'), common('A', 'a', '2026-04-18T00:00:00Z'))
    writeFileSync(join(dir, 'operational', 'b-BCIN-2681.md'), common('B', 'b', '2026-04-18T12:00:00Z'))
    writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
      schema_version: 1, content_hash: 'x',
      entries: [
        { slug: 'capability-matrix-advanced-sort', title: 'Capability Matrix — Advanced Sort', type: 'domain', tags: ['capability-matrix', 'advanced-sort'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-17T00:00:00Z' },
        { slug: 'a-BCIN-2681', title: 'A', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T00:00:00Z' },
        { slug: 'b-BCIN-2681', title: 'B', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T12:00:00Z' },
      ],
    }))
    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681',
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })
    expect(res.status).toBe(0)
    const match = res.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)
    expect(match).not.toBeNull()
    const manifest = JSON.parse(readFileSync(match[1], 'utf8'))
    expect(manifest._target.slug).toBe('a-BCIN-2681')
    const archiveSlugs = manifest._archives.map(a => a.slug)
    expect(archiveSlugs).toEqual(['b-BCIN-2681'])
    expect(archiveSlugs).not.toContain('capability-matrix-advanced-sort')
    rmSync(dir, { recursive: true, force: true })
  })

  // "forged manifest" required case: even if a manifest on disk (spawn_manifest_fuse.json)
  // names the capability article in _archives — simulating corruption or a stale/hand-edited
  // manifest — the --fuse-output resume path must refuse via the fused-write boundary,
  // exit non-zero, and leave the capability article's bytes byte-for-byte unchanged.
  it('a forged spawn_manifest_fuse.json naming the capability article in _archives fails and leaves bytes unchanged', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-fuse-'))
    mkdirSync(join(dir, 'operational'), { recursive: true })
    mkdirSync(join(dir, 'domain'), { recursive: true })
    const capabilityArticle = `---\ntitle: Capability Matrix — Advanced Sort\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: legacy-capability-research/advanced-sort\ncreated_at: 2026-04-17T00:00:00Z\nupdated_at: 2026-04-17T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`
    writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), capabilityArticle)
    writeFileSync(join(dir, 'operational', 'target-BCIN-2681.md'),
      `---\ntitle: Target\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nTarget body.\n`)
    writeFileSync(join(dir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))

    const rawRunDir = join(dir, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawRunDir, { recursive: true })
    const fuseOutFile = join(rawRunDir, 'llm_fuse_output.md')
    writeFileSync(fuseOutFile,
      `---\ntitle: Fused\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nFused body.\n`)
    // Forged manifest: names the hand-curated capability article as an archive target.
    const forgedManifest = {
      _target: { slug: 'target-BCIN-2681', type: 'operational' },
      _archives: [{ slug: 'capability-matrix-advanced-sort', type: 'domain' }],
    }
    writeFileSync(join(rawRunDir, 'spawn_manifest_fuse.json'), JSON.stringify(forgedManifest, null, 2))

    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681', '--fuse-output', fuseOutFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })

    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/FUSE_CAPABILITY_MATRIX_FORBIDDEN/)
    expect(readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')).toBe(capabilityArticle)
    // The target must also be left untouched — the guard fires before any write.
    expect(readFileSync(join(dir, 'operational', 'target-BCIN-2681.md'), 'utf8')).toContain('Target body.')
    rmSync(dir, { recursive: true, force: true })
  })
})

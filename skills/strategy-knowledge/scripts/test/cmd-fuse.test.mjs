import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CMD = fileURLToPath(new URL('../lib/cmd-fuse.mjs', import.meta.url))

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
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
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
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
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
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/no duplicates/i)
    rmSync(dir, { recursive: true, force: true })
  })
})

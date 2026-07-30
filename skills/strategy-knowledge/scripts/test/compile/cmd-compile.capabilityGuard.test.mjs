// Item 3.6 (ADR 0025 incident note) — compile's archive-list construction.
// cmd-compile's needsFuse resume path (Path 2 of runOrchestratorResume) builds
// `_archives` from every same-source, non-reviewed catalog entry other than the
// chosen target. A capability-matrix-tagged entry must never appear there even if
// it happens to share the run's source key — it must never be silently archived
// alongside an ordinary same-source fuse.
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const CMD = fileURLToPath(new URL('../../lib/compile/cmd-compile.mjs', import.meta.url))
const SOURCE_KEY = 'qa-browser-test/BCIN-2681'

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  mkdirSync(join(dir, 'domain'), { recursive: true })
  writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'),
    `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: ${SOURCE_KEY}\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)
  writeFileSync(join(dir, 'operational', 'ordinary-duplicate.md'),
    `---\ntitle: Ordinary duplicate\ntype: operational\ntags: [banner]\nsource: ${SOURCE_KEY}\ncreated_at: 2026-04-18T06:00:00Z\nupdated_at: 2026-04-18T06:00:00Z\nstatus: draft\n---\n\nDup body.\n`)
  // The capability article happens to share this run's source key — the exact
  // condition the incident's fuse-magnet tags created. It must never be swept
  // into the archive list regardless.
  writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'),
    `---\ntitle: Capability Matrix — Advanced Sort\ntype: domain\ntags: [capability-matrix, advanced-sort]\nsource: ${SOURCE_KEY}\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n## Capability matrix\n\n\`\`\`\nid: x\nvalues: a\naxes: -\nsource: KB\n\`\`\`\n`)
  writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
    schema_version: 1, content_hash: 'x',
    entries: [
      { slug: 'existing-BCIN-2681', title: 'Existing', type: 'operational', tags: ['banner'], source: SOURCE_KEY, status: 'draft' },
      { slug: 'ordinary-duplicate', title: 'Ordinary duplicate', type: 'operational', tags: ['banner'], source: SOURCE_KEY, status: 'draft' },
      { slug: 'capability-matrix-advanced-sort', title: 'Capability Matrix — Advanced Sort', type: 'domain', tags: ['capability-matrix', 'advanced-sort'], source: SOURCE_KEY, status: 'draft' },
    ],
  }))
}

describe('cmd-compile needsFuse archive-list construction excludes capability-matrix entries', () => {
  it('the emitted fuse manifest _archives list includes the ordinary duplicate but never the capability article', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-compile-cap-guard-'))
    seed(dir)
    const rawRunDir = join(dir, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawRunDir, { recursive: true })
    const llmOutputFile = join(rawRunDir, 'llm_compile_output.md')
    writeFileSync(llmOutputFile,
      `---\ntitle: New title\ntype: operational\ntags: [banner, schedule]\nsource: ${SOURCE_KEY}\nsource_files: []\ncreated_at: 2026-04-19T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)

    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681', '--llm-output', llmOutputFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })

    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/SPAWN_MANIFEST_FUSE:/)
    const manifestPath = res.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)[1]
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    expect(manifest._target.slug).toBe('existing-BCIN-2681')
    const archiveSlugs = manifest._archives.map(a => a.slug)
    expect(archiveSlugs).toContain('ordinary-duplicate')
    expect(archiveSlugs).not.toContain('capability-matrix-advanced-sort')

    rmSync(dir, { recursive: true, force: true })
  })
})

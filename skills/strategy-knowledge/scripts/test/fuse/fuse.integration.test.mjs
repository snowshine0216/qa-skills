import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const CMD_FUSE = fileURLToPath(new URL('../../lib/fuse/cmd-fuse.mjs', import.meta.url))

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  const body = (t, c) => `---\ntitle: ${t}\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: ${c}\nupdated_at: ${c}\nstatus: draft\n---\n\n## Key Facts\n- Unique ${t}\n`
  writeFileSync(join(dir, 'operational', 'a-BCIN-2681.md'), body('A', '2026-04-18T00:00:00Z'))
  writeFileSync(join(dir, 'operational', 'b-BCIN-2681.md'), body('B', '2026-04-18T12:00:00Z'))
  writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
    schema_version: 1, content_hash: 'x',
    entries: [
      { slug: 'a-BCIN-2681', title: 'A', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T00:00:00Z' },
      { slug: 'b-BCIN-2681', title: 'B', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T12:00:00Z' },
    ],
  }))
}

describe('fuse orchestrator round-trip (emit + resume)', () => {
  it('writes the target slug, archives the other, and preserves created_at', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fuse-integ-'))
    seed(dir)

    // Emit phase
    const emit = spawnSync(process.execPath, [
      CMD_FUSE, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681',
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })
    expect(emit.status).toBe(0)

    const manifestPath = emit.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)[1]
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const outFile = manifest.requests[0].openclaw.args.output_file

    // Simulate the LLM: write a fused article to outFile
    mkdirSync(join(outFile, '..'), { recursive: true })
    writeFileSync(outFile, `---\ntitle: A\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-19T12:00:00Z\nstatus: draft\n---\n\n## Key Facts\n- Unique A\n- Unique B\n`)

    // Resume phase
    const resume = spawnSync(process.execPath, [
      CMD_FUSE, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681', '--fuse-output', outFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })
    expect(resume.status).toBe(0)

    const fused = readFileSync(join(dir, 'operational', 'a-BCIN-2681.md'), 'utf8')
    expect(fused).toContain('Unique A')
    expect(fused).toContain('Unique B')
    expect(fused).toContain('created_at: 2026-04-18T00:00:00Z')
    expect(fused).toContain('updated_at: 2026-04-19T12:00:00Z')
    expect(existsSync(join(dir, 'operational', 'b-BCIN-2681.md'))).toBe(false)
    const archiveHits = readFileSync(join(dir, 'operational', 'b-BCIN-2681.md.archived-' + new Date().toISOString().slice(0, 10).replace(/-/g, '')), 'utf8')
    expect(archiveHits).toContain('title: B')

    rmSync(dir, { recursive: true, force: true })
  }, 45000)
})

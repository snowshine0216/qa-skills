import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const CMD = fileURLToPath(new URL('../../lib/compile/cmd-compile.mjs', import.meta.url))

describe('cmd-compile orchestrator resume with merge target', () => {
  it('emits SPAWN_MANIFEST_FUSE when the LLM output matches an existing source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-compile-fuse-'))
    const knowledgeDir = dir
    mkdirSync(join(dir, 'operational'), { recursive: true })
    writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'),
      `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)
    writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
      schema_version: 1, content_hash: 'x',
      entries: [{ slug: 'existing-BCIN-2681', title: 'Existing', type: 'operational', tags: ['banner'], source: 'qa-browser-test/BCIN-2681' }],
    }))
    const rawDir = join(dir, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawDir, { recursive: true })
    const llmOutputFile = join(rawDir, 'llm_compile_output.md')
    writeFileSync(llmOutputFile, `---\ntitle: New title\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\nsource_files: []\ncreated_at: 2026-04-19T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)

    const res = spawnSync(process.execPath, [
      CMD, knowledgeDir,
      '--source', 'qa-browser-test',
      '--run', 'BCIN-2681',
      '--llm-output', llmOutputFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })

    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/SPAWN_MANIFEST_FUSE:/)
    const manifestPath = res.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)[1]
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-wiki-compiler')
    expect(manifest.requests[0].openclaw.args.output_file).toMatch(/llm_fuse_output\.md$/)
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('cmd-compile orchestrator --fuse-output resume path', () => {
  it('writes the fused article and archives listed duplicates', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-compile-fuse-resume-'))
    mkdirSync(join(dir, 'operational'), { recursive: true })
    const targetArticle = `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nBody.\n`
    const dupArticle = `---\ntitle: Duplicate\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T12:00:00Z\nupdated_at: 2026-04-18T12:00:00Z\nstatus: draft\n---\n\nDup body.\n`
    writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'), targetArticle)
    writeFileSync(join(dir, 'operational', 'duplicate-BCIN-2681.md'), dupArticle)

    const rawDir = join(dir, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawDir, { recursive: true })
    const fuseOutFile = join(rawDir, 'llm_fuse_output.md')
    const fusedContent = `---\ntitle: Fused\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nFused body.\n`
    writeFileSync(fuseOutFile, fusedContent)

    const manifest = {
      _target: { slug: 'existing-BCIN-2681', type: 'operational' },
      _archives: [{ slug: 'duplicate-BCIN-2681', type: 'operational' }],
    }
    writeFileSync(join(rawDir, 'spawn_manifest_fuse.json'), JSON.stringify(manifest, null, 2))

    const res = spawnSync(process.execPath, [
      CMD, dir,
      '--source', 'qa-browser-test',
      '--run', 'BCIN-2681',
      '--fuse-output', fuseOutFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, timeout: NODE_TIMEOUT_MS })

    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/Fused article written/)
    expect(existsSync(join(dir, 'operational', 'existing-BCIN-2681.md'))).toBe(true)
    const written = readFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'), 'utf8')
    expect(written).toContain('Fused body')
    const dupPath = join(dir, 'operational', 'duplicate-BCIN-2681.md')
    expect(existsSync(dupPath)).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })
})

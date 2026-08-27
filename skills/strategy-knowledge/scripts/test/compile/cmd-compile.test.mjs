import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/compile/cmd-compile.mjs')
const NODE = process.execPath

function setupKnowledgeDir() {
  const root = mkdtempSync(join(tmpdir(), 'cmd-compile-test-'))
  const kb = join(root, 'kb')
  mkdirSync(join(kb, 'raw', 'qa-browser-test', 'BCIN-2681'), { recursive: true })
  mkdirSync(join(kb, 'operational'), { recursive: true })
  writeFileSync(
    join(kb, 'raw', 'qa-browser-test', 'BCIN-2681', 'lessons_learned.md'),
    '# lessons\nclick a button',
  )
  writeFileSync(join(kb, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return { root, kb }
}

describe('cmd-compile under SPAWN_BRIDGE=orchestrator', () => {
  it('emits a SPAWN_MANIFEST line and writes the manifest file', () => {
    const { root, kb } = setupKnowledgeDir()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--source', 'qa-browser-test', '--run', 'BCIN-2681'], {
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
        encoding: 'utf8',
        timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      const manifestPath = r.stdout.split('\n').find(l => l.startsWith('SPAWN_MANIFEST: ')).split(': ')[1].trim()
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.requests[0].dispatch.agentName).toBe('qa-wiki-compiler')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('with --llm-output, writes the article and exits 0', () => {
    const { root, kb } = setupKnowledgeDir()
    const llmFile = join(root, 'llm_out.md')
    writeFileSync(llmFile,
      `---\ntitle: Test\ntype: operational\ntags: [login]\nsource: qa-browser-test/BCIN-2681\nsource_files: []\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n# Test\n\nbody`)
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test',
        '--run', 'BCIN-2681',
        '--llm-output', llmFile,
      ], {
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
        encoding: 'utf8',
        timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/Article written:/)
      expect(existsSync(join(kb, 'operational', 'test-BCIN-2681.md'))).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { spawnSync } from 'child_process'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT = fileURLToPath(new URL('../lib/build_spawn_manifest.mjs', import.meta.url))

const SAMPLE_CONTEXT = {
  run_date: '2026-04-10',
  built_at: '2026-04-10T08:00:00Z',
  sources: {
    jira: { issues: [{ key: 'QA-1', summary: 'Fix bug', status: 'Done', type: 'Bug', priority: 'High', url: 'https://jira.example.com/browse/QA-1' }], count: 1 },
    confluence: { pages: [], count: 0 },
    github: { activity: [] },
  },
  stats: { jira_issues_touched: 1, confluence_pages_edited: 0, github_commits: 0, github_prs: 0 },
}

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'daily-update-test-'))
  mkdirSync(join(dir, 'context'))
  writeFileSync(join(dir, 'context', 'context.json'), JSON.stringify(SAMPLE_CONTEXT))
  return dir
}

let tmpDir

beforeEach(() => {
  tmpDir = makeRunDir()
})

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

describe('CLI entry point', () => {
  it('exits 1 when args are missing', () => {
    const result = spawnSync(process.execPath, [SCRIPT], { timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(1)
    expect(result.stderr.toString()).toContain('Usage')
  })

  it('writes spawn_manifest.json to run dir', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '2026-04-10', tmpDir], { timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(0)
    const manifest = JSON.parse(readFileSync(join(tmpDir, 'spawn_manifest.json'), 'utf8'))
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].openclaw.agentName).toBe('daily-update-writer')
  })

  it('emits SPAWN_MANIFEST: <path> to stdout', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '2026-04-10', tmpDir], { timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(0)
    const stdout = result.stdout.toString()
    expect(stdout).toMatch(/^SPAWN_MANIFEST: .+spawn_manifest\.json/)
  })

  it('output_file points to daily-update.md inside run dir', () => {
    spawnSync(process.execPath, [SCRIPT, '2026-04-10', tmpDir], { timeout: NODE_TIMEOUT_MS })
    const manifest = JSON.parse(readFileSync(join(tmpDir, 'spawn_manifest.json'), 'utf8'))
    expect(manifest.requests[0].openclaw.args.output_file).toContain('daily-update.md')
  })
})

describe('readMaterialsText (via CLI)', () => {
  it('omits user materials section when no index file exists', () => {
    spawnSync(process.execPath, [SCRIPT, '2026-04-10', tmpDir], { timeout: NODE_TIMEOUT_MS })
    const manifest = JSON.parse(readFileSync(join(tmpDir, 'spawn_manifest.json'), 'utf8'))
    const task = manifest.requests[0].openclaw.args.task
    expect(task).toContain('None provided')
  })

  it('includes index content when user_materials_index.txt is present', () => {
    writeFileSync(join(tmpDir, 'context', 'user_materials_index.txt'), '- meeting-notes.txt (120 bytes)')
    spawnSync(process.execPath, [SCRIPT, '2026-04-10', tmpDir], { timeout: NODE_TIMEOUT_MS })
    const manifest = JSON.parse(readFileSync(join(tmpDir, 'spawn_manifest.json'), 'utf8'))
    const task = manifest.requests[0].openclaw.args.task
    expect(task).toContain('User Materials Index')
    expect(task).toContain('meeting-notes.txt')
  })

  it('reads text file content inline', () => {
    mkdirSync(join(tmpDir, 'context', 'user_materials'))
    writeFileSync(join(tmpDir, 'context', 'user_materials', 'notes.txt'), 'Sprint planning discussion')
    writeFileSync(join(tmpDir, 'context', 'user_materials_index.txt'), '- notes.txt (27 bytes)')
    spawnSync(process.execPath, [SCRIPT, '2026-04-10', tmpDir], { timeout: NODE_TIMEOUT_MS })
    const manifest = JSON.parse(readFileSync(join(tmpDir, 'spawn_manifest.json'), 'utf8'))
    const task = manifest.requests[0].openclaw.args.task
    expect(task).toContain('Sprint planning discussion')
  })

  it('skips binary extensions (.png, .pdf)', () => {
    mkdirSync(join(tmpDir, 'context', 'user_materials'))
    writeFileSync(join(tmpDir, 'context', 'user_materials', 'diagram.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    writeFileSync(join(tmpDir, 'context', 'user_materials_index.txt'), '- diagram.png (4 bytes)')
    spawnSync(process.execPath, [SCRIPT, '2026-04-10', tmpDir], { timeout: NODE_TIMEOUT_MS })
    const manifest = JSON.parse(readFileSync(join(tmpDir, 'spawn_manifest.json'), 'utf8'))
    const task = manifest.requests[0].openclaw.args.task
    // Binary content should not appear literally in task
    expect(task).not.toContain('\x89PNG')
  })
})

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function run(args, runDir) {
  return spawnSync(process.execPath, [RUNSTAGE, 'write-object-meta', runDir, ...args], {
    encoding: 'utf8', timeout: 10000,
  })
}

// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
describe.skip('runStage write-object-meta', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'wom-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes object_meta_<name>.json with the documented fields', () => {
    const r = run([
      'QA-Foo-Dashboard',
      '--findings-count', '2',
      '--created', 'true',
      '--object-result-path', '/runs/foo.json',
      '--agent-name', 'qa-object-creator',
      '--fallback-used', 'false',
    ], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(join(runDir, 'object_meta_QA-Foo-Dashboard.json'), 'utf8'))
    expect(meta.object_name).toBe('QA-Foo-Dashboard')
    expect(meta.findings_captured).toBe(2)
    expect(meta.created).toBe(true)
    expect(meta.object_result_path).toBe('/runs/foo.json')
    expect(meta.nothing_durable).toBe(false)
    expect(meta.agent_name).toBe('qa-object-creator')
    expect(meta.fallback_used).toBe(false)
  })

  it('writes findings_captured: null + emits FINDINGS_COUNT_MISSING when flag omitted', () => {
    const r = run([
      'QA-Foo-Dashboard',
      '--created', 'true',
      '--object-result-path', '/runs/foo.json',
    ], runDir)
    expect(r.status).toBe(0)
    expect(r.stderr).toMatch(/FINDINGS_COUNT_MISSING/)
    const meta = JSON.parse(readFileSync(join(runDir, 'object_meta_QA-Foo-Dashboard.json'), 'utf8'))
    expect(meta.findings_captured).toBeNull()
  })

  it('rejects negative findings-count with exit 2', () => {
    const r = run([
      'QA-Foo-Dashboard',
      '--findings-count', '-2',
      '--created', 'true',
      '--object-result-path', '/runs/foo.json',
    ], runDir)
    expect(r.status).toBe(2)
  })
})

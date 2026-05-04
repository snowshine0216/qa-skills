import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function run(args, runDir) {
  return spawnSync(process.execPath, [RUNSTAGE, 'write-meta', runDir, ...args], {
    encoding: 'utf8', timeout: 10000,
  })
}

// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
describe.skip('runStage write-meta — Phase 1 --findings-count', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'wm-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes findings_captured: null + emits FINDINGS_COUNT_MISSING when flag omitted', () => {
    const r = run(['scenario-01', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(0)
    expect(r.stderr).toMatch(/FINDINGS_COUNT_MISSING/)
    const meta = JSON.parse(readFileSync(join(runDir, 'scenario_meta_scenario-01.json'), 'utf8'))
    expect(meta.findings_captured).toBeNull()
  })

  it('writes findings_captured: 0 when --findings-count 0', () => {
    const r = run(['scenario-01', '--findings-count', '0', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(join(runDir, 'scenario_meta_scenario-01.json'), 'utf8'))
    expect(meta.findings_captured).toBe(0)
    expect(r.stderr).not.toMatch(/FINDINGS_COUNT_MISSING/)
  })

  it('writes findings_captured: <n> for positive integer', () => {
    const r = run(['scenario-01', '--findings-count', '3', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(join(runDir, 'scenario_meta_scenario-01.json'), 'utf8'))
    expect(meta.findings_captured).toBe(3)
  })

  it('rejects negative value with exit 2', () => {
    const r = run(['scenario-01', '--findings-count', '-1', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/findings-count must be a non-negative integer/i)
  })
})

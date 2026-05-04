import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function update(args, runDir) {
  return spawnSync(process.execPath, [RUNSTAGE, 'update-meta', runDir, ...args], {
    encoding: 'utf8', timeout: 10000,
  })
}

// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
describe.skip('runStage update-meta', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'um-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sets nothing_durable: true on an existing scenario_meta file', () => {
    const path = join(runDir, 'scenario_meta_scenario-01.json')
    writeFileSync(path, JSON.stringify({ scenario_id: 'scenario-01', findings_captured: 0, nothing_durable: false }))
    const r = update(['scenario-01', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    expect(meta.nothing_durable).toBe(true)
  })

  it('sets nothing_durable: true on an existing object_meta file', () => {
    const path = join(runDir, 'object_meta_QA-Foo.json')
    writeFileSync(path, JSON.stringify({ object_name: 'QA-Foo', findings_captured: 0, nothing_durable: false }))
    const r = update(['QA-Foo', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    expect(meta.nothing_durable).toBe(true)
  })

  it('rejects with exit 2 when no matching meta file exists', () => {
    const r = update(['scenario-99', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/no matching meta file/i)
  })
})

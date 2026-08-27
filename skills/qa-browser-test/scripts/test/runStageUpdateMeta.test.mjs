import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function update(args, runDir) {
  return spawnResilient(process.execPath, [RUNSTAGE, 'update-meta', runDir, ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

describe('runStage update-meta', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'um-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sets nothing_durable: true on a per-unit scenario container meta.json', { timeout: 45000 }, () => {
    const scenarioDir = join(runDir, 'scenarios', 'scenario-01')
    mkdirSync(scenarioDir, { recursive: true })
    const path = join(scenarioDir, 'meta.json')
    writeFileSync(path, JSON.stringify({ scenario_id: 'scenario-01', findings_captured: 0, nothing_durable: false }))
    const r = update(['scenario-01', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    expect(meta.nothing_durable).toBe(true)
  })

  it('sets nothing_durable: true on a per-unit object container meta.json', { timeout: 45000 }, () => {
    const objectDir = join(runDir, 'objects', 'QA-Foo')
    mkdirSync(objectDir, { recursive: true })
    const path = join(objectDir, 'meta.json')
    writeFileSync(path, JSON.stringify({ object_name: 'QA-Foo', findings_captured: 0, nothing_durable: false }))
    const r = update(['QA-Foo', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    expect(meta.nothing_durable).toBe(true)
  })

  it('rejects with exit 2 when no matching meta file exists', { timeout: 45000 }, () => {
    const r = update(['scenario-99', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/no matching meta file/i)
  })
})

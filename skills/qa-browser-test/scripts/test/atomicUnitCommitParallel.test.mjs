// Plan C: commitUnit must forward the `parallel` flag to auditScreenshots so the
// repo-root cross-lane stray-screenshot sweep is skipped once parallel lanes activate.
// The screenshotAuditor guard itself is tested in screenshotAuditor.test.mjs; this file
// verifies the WIRING (the review found the guard was unreachable from commitUnit).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Capture the opts auditScreenshots receives, without touching the real repo root.
const auditOpts = []
const screenshotCalls = []
let copiedCount = 0
let auditMovedCount = 0
let copyError = null
vi.mock('../lib/unit-commit/screenshotHop.mjs', () => ({
  screenshotHopPaths: vi.fn((input) => {
    screenshotCalls.push({ phase: 'route', input })
    return {
      writeDir: join(input.sessionOwnerDir, '.playwright-cli', input.unitId),
      canonicalDir: join(input.runDir, input.kind === 'object' ? 'objects' : 'scenarios', input.unitId, 'screenshots'),
      citationPrefix: `${input.kind === 'object' ? 'objects' : 'scenarios'}/${input.unitId}/screenshots`,
    }
  }),
  copyStagedScreenshots: vi.fn(async (input) => {
    screenshotCalls.push({ phase: 'copy', input })
    if (copyError) throw copyError
    return Object.freeze({ copied: copiedCount, basenames: Object.freeze(['001-hop.png'].slice(0, copiedCount)) })
  }),
}))
vi.mock('../lib/unit-commit/screenshotAuditor.mjs', () => ({
  auditScreenshots: vi.fn(async (_runDir, _unit, opts = {}) => {
    screenshotCalls.push({ phase: 'audit' })
    auditOpts.push(opts)
    return { moved: auditMovedCount, orphaned: 0 }
  }),
}))

const { commitUnit } = await import('../lib/unit-commit/atomicUnitCommit.mjs')
const { installObjectsManifest } = await import('../lib/object-provisioning/objectsRepository.mjs')

// Task 8b: seed through the canonical objects_to_create/ directory store
// (Task 8 activated it for all new runs) rather than the legacy monolith.
async function seedObjectRun(name, status = 'created') {
  const runDir = mkdtempSync(join(tmpdir(), 'aucp-'))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-05-04T00:00:00Z' }))
  mkdirSync(join(runDir, 'objects', name), { recursive: true })
  writeFileSync(join(runDir, 'objects', name, 'result.json'), JSON.stringify({
    object_name: name, status,
    started_at: '2026-05-04T00:00:00Z',
    completed_at: '2026-05-04T00:01:00Z',
  }))
  await installObjectsManifest(runDir, {
    strategy_objects: [{ name, status: 'in_progress' }], standalone_files: [],
  }, { expectedFormat: 'missing' })
  writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-object-creator', args: {
      label: `create-object-1-${name}`, task: 'x'.repeat(40),
      output_file: join(runDir, 'objects', name, 'result.json'),
    }, env: { QA_BROWSER_UNIT_ID: name } } }],
  }))
  return runDir
}

function seedScenarioRun(id) {
  const runDir = mkdtempSync(join(tmpdir(), 'aucp-'))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-05-04T00:00:00Z' }))
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({
    scenario_id: id, status: 'pass', steps_total: 1, steps_pass: 1,
    started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z',
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: {
      label: `execute-${id}`, task: 'x'.repeat(40),
      output_file: join(runDir, 'scenarios', id, 'result.json'),
    }, env: { QA_BROWSER_UNIT_ID: id } } }],
  }))
  return runDir
}

function requireMeta(runDir, unitId) {
  const path = join(runDir, 'objects', unitId, 'meta.json')
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

function requireEvents(runDir) {
  const path = join(runDir, 'events.jsonl')
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

describe('commitUnit — parallel flag passthrough (Plan C)', () => {
  afterEach(() => {
    auditOpts.length = 0
    screenshotCalls.length = 0
    copiedCount = 0
    auditMovedCount = 0
    copyError = null
  })

  it('forwards parallel:true to auditScreenshots so the cross-lane sweep is skipped', async () => {
    const runDir = await seedObjectRun('QA-Par')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Par', attempt: 1, parallel: true })
    expect(auditOpts.some((o) => o.parallel === true)).toBe(true)
    rmSync(runDir, { recursive: true, force: true })
  })

  it('defaults parallel to false (serial, back-compat) when omitted', async () => {
    const runDir = await seedObjectRun('QA-Ser')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Ser', attempt: 1 })
    expect(auditOpts.length).toBeGreaterThan(0)
    expect(auditOpts.every((o) => o.parallel === false)).toBe(true)
    rmSync(runDir, { recursive: true, force: true })
  })

  it.each([
    ['object', 'QA-Hop', 'objects'],
    ['scenario', 'scenario-hop', 'scenarios'],
  ])('copies the exact %s route before legacy audit and sums both counts', async (kind, unitId, collection) => {
    const runDir = kind === 'object'
      ? await seedObjectRun(unitId)
      : seedScenarioRun(unitId)
    const sessionOwnerDir = join(runDir, 'exact injected owner')
    copiedCount = 1
    auditMovedCount = 2

    const result = await commitUnit({ runDir, kind, unitId, attempt: 1, sessionOwnerDir })

    expect(screenshotCalls.map(({ phase }) => phase)).toEqual(['route', 'copy', 'audit'])
    expect(screenshotCalls[0].input).toEqual({ sessionOwnerDir, runDir, kind, unitId })
    expect(screenshotCalls[1].input).toEqual({
      writeDir: join(sessionOwnerDir, '.playwright-cli', unitId),
      canonicalDir: join(runDir, collection, unitId, 'screenshots'),
    })
    expect(result.meta.screenshots_count).toBe(3)
    rmSync(runDir, { recursive: true, force: true })
  })

  it('propagates hop copy failures before audit, meta, or terminal success', async () => {
    const runDir = await seedObjectRun('QA-Copy-Error')
    copyError = new Error('copy denied')

    await expect(commitUnit({
      runDir, kind: 'object', unitId: 'QA-Copy-Error', attempt: 1,
      sessionOwnerDir: join(runDir, 'owner'),
    })).rejects.toThrow('copy denied')

    expect(screenshotCalls.map(({ phase }) => phase)).toEqual(['route', 'copy'])
    expect(() => JSON.parse(String(requireMeta(runDir, 'QA-Copy-Error')))).toThrow()
    expect(requireEvents(runDir)).not.toContain('object_end')
    rmSync(runDir, { recursive: true, force: true })
  })
})

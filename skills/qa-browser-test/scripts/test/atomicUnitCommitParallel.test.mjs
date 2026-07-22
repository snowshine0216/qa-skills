// Plan C: commitUnit must forward the `parallel` flag to auditScreenshots so the
// repo-root cross-lane stray-screenshot sweep is skipped once parallel lanes activate.
// The screenshotAuditor guard itself is tested in screenshotAuditor.test.mjs; this file
// verifies the WIRING (the review found the guard was unreachable from commitUnit).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Capture the opts auditScreenshots receives, without touching the real repo root.
const auditOpts = []
vi.mock('../lib/unit-commit/screenshotAuditor.mjs', () => ({
  auditScreenshots: vi.fn(async (_runDir, _unit, opts = {}) => {
    auditOpts.push(opts)
    return { moved: 0, orphaned: 0 }
  }),
}))

const { commitUnit } = await import('../lib/unit-commit/atomicUnitCommit.mjs')

function seedObjectRun(name, status = 'created') {
  const runDir = mkdtempSync(join(tmpdir(), 'aucp-'))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-05-04T00:00:00Z' }))
  mkdirSync(join(runDir, 'objects', name), { recursive: true })
  writeFileSync(join(runDir, 'objects', name, 'result.json'), JSON.stringify({
    object_name: name, status,
    started_at: '2026-05-04T00:00:00Z',
    completed_at: '2026-05-04T00:01:00Z',
  }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [{ name, status: 'in_progress' }], standalone_files: [],
  }))
  writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-object-creator', args: {
      label: `create-object-1-${name}`, task: 'x'.repeat(40),
      output_file: join(runDir, 'objects', name, 'result.json'),
    }, env: { QA_BROWSER_UNIT_ID: name } } }],
  }))
  return runDir
}

describe('commitUnit — parallel flag passthrough (Plan C)', () => {
  afterEach(() => { auditOpts.length = 0 })

  it('forwards parallel:true to auditScreenshots so the cross-lane sweep is skipped', async () => {
    const runDir = seedObjectRun('QA-Par')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Par', attempt: 1, parallel: true })
    expect(auditOpts.some((o) => o.parallel === true)).toBe(true)
    rmSync(runDir, { recursive: true, force: true })
  })

  it('defaults parallel to false (serial, back-compat) when omitted', async () => {
    const runDir = seedObjectRun('QA-Ser')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Ser', attempt: 1 })
    expect(auditOpts.length).toBeGreaterThan(0)
    expect(auditOpts.every((o) => o.parallel === false)).toBe(true)
    rmSync(runDir, { recursive: true, force: true })
  })
})

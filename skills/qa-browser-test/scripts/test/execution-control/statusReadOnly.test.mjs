import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { buildCoverageSummary } from '../../lib/run-context/showStatus.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const snapshot = (root, dir = root) => Object.fromEntries(readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name)
  if (entry.isDirectory()) return Object.entries(snapshot(root, path))
  const bytes = readFileSync(path)
  return [[path.slice(root.length + 1), {
    bytes: bytes.length,
    digest: createHash('sha256').update(bytes).digest('hex'),
    mtime: statSync(path).mtimeMs,
  }]]
}))

describe('status reads', () => {
  it('does not report pending v3 manifest units as a v2 zero-check pass', () => {
    const coverage = buildCoverageSummary({ manifest: { coverage_contract_version: 3,
      execution_units: [{ unit_id: 'manual', initial_status: 'manual_required' },
        { unit_id: 'pending', initial_status: 'pending' }] }, unitJournal: { events: [] } })

    expect(coverage.status).toBe('partial')
    expect(coverage.counts.browser_units).toBe(2)
    expect(coverage.counts.unit_statuses).toMatchObject({ manual_required: 1, pending: 1 })
  })
  it('reads live status without changing run files', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-status-'))
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ run_id: 'r', status: 'in_progress', stages: {}, scenarios: [] }))
    await writeFile(join(runDir, 'run.json'), '{}')
    const before = snapshot(runDir)
    const entry = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs')
    const result = spawnSync(process.execPath, [entry, runDir, '--json'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout).live_progress.schema_version).toBe('qbt-live-progress/v1')
    expect(snapshot(runDir)).toEqual(before)
  })

  it('reports unresolved raw binding authority without writing any status artifact', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-status-raw-'))
    const source = 'Raw plan\n- Category\n    - Subcategory\n        - Scenario\n            - Requires fixture capabilities: column-axis\n'
    await mkdir(join(runDir, 'context'), { recursive: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ run_id: 'raw-run', status: 'in_progress', stages: {}, scenarios: [] }))
    await writeFile(join(runDir, 'run.json'), '{}')
    await writeFile(join(runDir, 'context', 'qa_plan_input.md'), source)
    await writeFile(join(runDir, 'context', 'execution_policy_preparation.json'), JSON.stringify({
      schema_version: 'qbt-execution-policy-preparation/v2', run_id: 'raw-run', mode: 'observe',
      status: 'preparing', source_plan_sha256: createHash('sha256').update(source).digest('hex'),
    }))
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 2, source_scenarios: [{ id: 'scenario-01' }],
      execution_units: [{ id: 'U-A', source_scenario_id: 'scenario-01',
        surface: 'Library-Report', kind: 'browser' }],
    }))
    const before = snapshot(runDir)
    const entry = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs')
    const result = spawnSync(process.execPath, [entry, runDir, '--json'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout).live_progress).toMatchObject({
      control_state: 'needs_attention', policy_mode: 'observe', policy_state: 'preparing',
      policy_admission: { reason: 'bindings_unresolved', affected_unit_ids: ['U-A'] },
      next_action: { action: 'supply_typed_bindings' },
    })
    expect(snapshot(runDir)).toEqual(before)
  })

  it('prints current live progress in human output', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-status-human-'))
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ run_id: 'r', status: 'in_progress', stages: {}, scenarios: [] }))
    await writeFile(join(runDir, 'run.json'), '{}')
    const entry = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs')

    const result = spawnSync(process.execPath, [entry, runDir], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('Current execution:')
    expect(result.stdout).toContain('source state:')
  })
})

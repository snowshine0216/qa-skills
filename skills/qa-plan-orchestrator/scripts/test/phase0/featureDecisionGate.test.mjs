// #959: the feature decision is asked once, at phase 0, through the real
// phase dispatch seam (runPhase.mjs) with temp run, shard and design dirs.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { jiraRuntimeProbeEnv } from './fixtures/runtimeSetupProbe.mjs'

const RUN_PHASE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib', 'runPhase.mjs')
const dirs = []
const tempDir = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seed(featureId) {
  const runDir = tempDir('p0-decision-')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, feature_summary: 'x', jira_labels: [] }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  return { runDir, mapDir: tempDir('p0-parity-'), designDir: tempDir('p0-design-') }
}

function run(phase, featureId, { runDir, mapDir, designDir }, extraEnv = {}) {
  const res = spawnSync(process.execPath, [RUN_PHASE, phase, featureId, runDir], {
    timeout: NODE_TIMEOUT_MS, encoding: 'utf8',
    env: {
      ...process.env, TEST_SPAWN_OUTPUT_MODE: 'materialize', SPAWN_BRIDGE: 'stub',
      ...jiraRuntimeProbeEnv(runDir),
      FQPO_PARITY_MAP_DIR: mapDir, FQPO_DESIGN_MAP_DIR: designDir, FQPO_DESIGN_INGESTION: 'skipped',
      KNOWLEDGE_DIR: join(runDir, 'no-knowledge'), FQPO_FEATURE_TYPE: '', EVAL_FIXTURES_DIR: '', ...extraEnv,
    },
  })
  return { status: res.status, out: `${res.stdout}${res.stderr}` }
}

describe('phase 0 asks the feature decision once', () => {
  it('halts with one question covering both fields, saves the answer, and never asks again', () => {
    const featureId = 'BCIN-9959'
    const ctx = seed(featureId)

    const first = run('phase0', featureId, ctx)
    expect(first.status).toBe(5)
    expect(first.out).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(first.out).toMatch(/^PHASE: phase0$/m)
    expect(first.out).toContain('feature_type')
    expect(first.out).toContain('capability_applicability')
    expect(first.out).not.toContain('PHASE_0_COMPLETE')
    expect(readFileSync(join(ctx.runDir, 'halt_phase0.md'), 'utf8')).toContain('HALT_ROUTING_UNCONFIRMED')

    const answered = run('phase0', featureId, ctx, { FQPO_FEATURE_TYPE: 'net-new' })
    expect(answered.out).toContain('PHASE_0_COMPLETE')
    const shard = JSON.parse(readFileSync(join(ctx.mapDir, `${featureId}.json`), 'utf8'))
    expect(shard.entry).toMatchObject({ feature_type: 'net-new', capability_applicability: 'not-applicable' })

    const again = run('phase0', featureId, ctx)
    expect(again.out).not.toContain('HALT_ROUTING_UNCONFIRMED')
    expect(again.out).toContain('PHASE_0_COMPLETE')

    const phase25 = run('phase2_5', featureId, ctx)
    expect(phase25.out).not.toContain('HALT_ROUTING_UNCONFIRMED')
    expect(phase25.status).not.toBe(5)
  }, 120_000)

  it('does not ask when --feature-type is given or a shard already exists', () => {
    const declared = seed('BCIN-9960')
    const withType = run('phase0', 'BCIN-9960', declared, { FQPO_FEATURE_TYPE: 'feature_type=enhancement capability_applicability=not-applicable' })
    expect(withType.out).not.toContain('HALT_ROUTING_UNCONFIRMED')
    expect(withType.out).toContain('PHASE_0_COMPLETE')

    const mapped = seed('BCIN-9961')
    writeFileSync(join(mapped.mapDir, 'BCIN-9961.json'), JSON.stringify({
      schema_version: 1, feature_key: 'BCIN-9961',
      entry: { feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' },
    }))
    const withShard = run('phase0', 'BCIN-9961', mapped)
    expect(withShard.out).not.toContain('HALT_ROUTING_UNCONFIRMED')
    expect(withShard.out).toContain('PHASE_0_COMPLETE')
    expect(existsSync(join(mapped.runDir, 'halt_phase0.md'))).toBe(false)
  }, 120_000)
})

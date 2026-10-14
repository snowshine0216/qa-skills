// #962 through the phase dispatch seam: runPhase.mjs phase_v5_outline in a
// real temp run dir, with a materialized outline-agent proposal. spawnSync has
// no TTY, so these are also the unattended-run cases.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { cleanProposal } from './fixtures.mjs'

const RUN_PHASE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib', 'runPhase.mjs')
const FEATURE = 'BCIN-9962'
const dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

export function seedOutlineRun(featureId = FEATURE) {
  const runDir = mkdtempSync(join(tmpdir(), 'v5-outline-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, generator: 'simplified', has_ui: false, current_phase: 'phase_v5_analyze' }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [{ id: 'object-type', values: ['grid'] }] }))
  writeFileSync(join(runDir, 'coverage_brief.json'), JSON.stringify({ risks: [{ id: 'RISK-1', statement: 'save may drop filters' }] }))
  writeFileSync(join(runDir, 'context', `operator_checks_${featureId}.json`), JSON.stringify([{ id: 'OP-1', text: 'check with Library team' }]))
  return runDir
}

const run = (runDir, extraEnv = {}) => {
  const res = spawnSync(process.execPath, [RUN_PHASE, 'phase_v5_outline', FEATURE, runDir], {
    timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env, TEST_SPAWN_OUTPUT_MODE: 'materialize', SPAWN_BRIDGE: 'stub', FQPO_XF_AUDIT_ENABLED: 'false', ...extraEnv },
  })
  return { status: res.status, out: `${res.stdout}${res.stderr}` }
}
const proposalPath = (runDir) => join(runDir, 'context', 'plan_outline_proposal.json')
const outlinePath = (runDir) => join(runDir, 'plan_outline.md')

describe('phase_v5_outline', () => {
  it('dispatches the outline agent, then a clean outline continues and records its hash', () => {
    const runDir = seedOutlineRun()
    const first = run(runDir)
    expect(first.out).toContain('SPAWN_MANIFEST')
    expect(existsSync(outlinePath(runDir))).toBe(false)

    writeFileSync(proposalPath(runDir), JSON.stringify(cleanProposal()))
    const second = run(runDir)
    expect(second.status).toBe(0)
    expect(second.out).toContain('PHASE_V5_OUTLINE_COMPLETE')
    const outline = readFileSync(outlinePath(runDir), 'utf8')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.plan_outline.sha256).toBe(createHash('sha256').update(outline).digest('hex'))
    expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).plan_outline_sha256).toBe(task.plan_outline.sha256)
  }, 120_000)

  it('halts on a problem, re-checks the operator-edited file on --resume, and still refuses an invented layer', () => {
    const runDir = seedOutlineRun()
    const subs = cleanProposal().subcategories.map((s) => ({ ...s, evidence: s.evidence.filter((id) => id !== 'RISK-1') }))
    writeFileSync(proposalPath(runDir), JSON.stringify(cleanProposal({ subcategories: subs })))
    const halted = run(runDir)
    expect(halted.status).toBe(11)
    expect(halted.out).toMatch(/^HALT_OUTLINE_GATE$/m)
    expect(halted.out).toContain(`OUTLINE: ${outlinePath(runDir)}`)
    expect(halted.out).toContain('unassigned_evidence_item: Evidence item "RISK-1"')
    expect(readFileSync(join(runDir, 'halt_phase_v5_outline.md'), 'utf8')).toContain('HALT_OUTLINE_GATE')

    // The operator's fix: assign RISK-1, plus a marker proving no regeneration.
    const fixed = readFileSync(outlinePath(runDir), 'utf8')
      .replace('- Evidence: SPINE:object-type:grid', '- Evidence: SPINE:object-type:grid, RISK-1')
      .replace('It is re-checked', 'Operator edited. It is re-checked')
    writeFileSync(outlinePath(runDir), fixed)
    const resumed = run(runDir)
    expect(resumed.out).toContain('PHASE_V5_OUTLINE_COMPLETE')
    expect(readFileSync(outlinePath(runDir), 'utf8')).toBe(fixed)

    writeFileSync(outlinePath(runDir), fixed.replace('## Shared setups', '- Widgets\n    - invented\n\n## Shared setups'))
    const invented = run(runDir)
    expect(invented.status).toBe(11)
    expect(invented.out).toContain('unknown_layer')
  }, 120_000)
})

// US 3/14: operator checks named in the operator request are produced at
// phase 0 (context/operator_checks_<KEY>.json) and enforced by the v5 outline
// gate (each must be placed, and only under X-Func). End to end through the
// real runPhase.mjs dispatch seam: phase0, then phase_v5_outline.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { extractOperatorChecks, operatorChecksPath, parseOperatorChecks, writeOperatorChecks } from '../../lib/phase0/operatorChecks.mjs'
import { cleanProposal } from '../outline/fixtures.mjs'
import { jiraRuntimeProbeEnv } from './fixtures/runtimeSetupProbe.mjs'

const RUN_PHASE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib', 'runPhase.mjs')
const FEATURE = 'BCIN-9314'
const dirs = []
const tempDir = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

const runPhase = (phase, runDir, env) => {
  const res = spawnSync(process.execPath, [RUN_PHASE, phase, FEATURE, runDir], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env, ...jiraRuntimeProbeEnv(runDir), ...env } })
  return { status: res.status, out: `${res.stdout}${res.stderr}` }
}

describe('extractOperatorChecks', () => {
  it('reads explicit OP- lines and bullets under an "Operator checks:" line', () => {
    const text = 'Plan BCIN-9314.\nOP-1: check with Library team\n\nOperator checks:\n- verify the Workstation export\n- check the mobile share sheet\n\nThanks'
    expect(extractOperatorChecks(text)).toEqual([
      { id: 'OP-1', text: 'check with Library team' },
      { id: 'OP-2', text: 'verify the Workstation export' },
      { id: 'OP-3', text: 'check the mobile share sheet' },
    ])
    expect(extractOperatorChecks('just plan it')).toEqual([])
  })

  it('treats OP- ids case-insensitively and reports duplicates instead of dropping them silently', () => {
    expect(parseOperatorChecks('op-1: first\nOp-1: again\nOP-2: second')).toEqual({
      checks: [{ id: 'OP-1', text: 'first' }, { id: 'OP-2', text: 'second' }],
      duplicates: [{ id: 'OP-1', text: 'again' }],
    })
  })

  it('accepts only id-shaped OP- tokens at the start of a line or bullet', () => {
    const text = 'Op-ed: this is prose\nOP-ED: also prose\nSee OP-3: mid-line is not a check\n- op-2a: bullet id\nOP-7 - dash form'
    expect(extractOperatorChecks(text)).toEqual([
      { id: 'OP-2A', text: 'bullet id' }, { id: 'OP-7', text: 'dash form' },
    ])
  })

  it('allows blank lines between "Operator checks:" and the first bullet', () => {
    expect(extractOperatorChecks('Operator checks:\n\n- verify export\n- check share\n\n- unrelated')).toEqual([
      { id: 'OP-1', text: 'verify export' }, { id: 'OP-2', text: 'check share' },
    ])
  })

  it('ends the "Operator checks:" section at a blank line', () => {
    expect(extractOperatorChecks('Operator checks:\n- verify export\n\n- an unrelated note bullet')).toEqual([{ id: 'OP-1', text: 'verify export' }])
  })

  it('writes checks: [] when the request names none, replacing a stale file', async () => {
    const runDir = tempDir('op-write-')
    const io = { log: () => {} }
    await writeOperatorChecks({ runDir, featureId: FEATURE, text: 'OP-1: old check', io })
    await writeOperatorChecks({ runDir, featureId: FEATURE, text: 'no checks this time', io })
    expect(JSON.parse(readFileSync(operatorChecksPath(runDir, FEATURE), 'utf8')).checks).toEqual([])
  })
})

describe('operator checks end to end', () => {
  it('runPhase.mjs phase0 exits 15 (OPERATOR_CHECKS_WRITE_FAILED) when the checks file cannot be written', () => {
    const p0 = tempDir('op-p0-fail-')
    mkdirSync(join(p0, 'context'), { recursive: true })
    mkdirSync(operatorChecksPath(p0, FEATURE)) // a directory where the file goes: the write fails
    writeFileSync(join(p0, 'task.json'), JSON.stringify({ feature_id: FEATURE, feature_summary: 'x', jira_labels: [] }))
    writeFileSync(join(p0, 'run.json'), '{}')
    const requestFile = join(tempDir('op-req-'), 'request.md')
    writeFileSync(requestFile, `Plan ${FEATURE}.\nOP-1: check with Library team\n`)
    const phase0 = runPhase('phase0', p0, {
      TEST_SPAWN_OUTPUT_MODE: 'materialize', SPAWN_BRIDGE: 'stub', FQPO_REQUEST_FILE: requestFile,
      FQPO_PARITY_MAP_DIR: tempDir('op-map-'), FQPO_DESIGN_MAP_DIR: tempDir('op-design-'), FQPO_DESIGN_INGESTION: 'skipped',
      KNOWLEDGE_DIR: join(p0, 'no-knowledge'), FQPO_FEATURE_TYPE: 'net-new', EVAL_FIXTURES_DIR: '',
    })
    expect(phase0.status).toBe(15)
    expect(phase0.out).toMatch(/OPERATOR_CHECKS_WRITE_FAILED: could not write .*operator_checks_BCIN-9314\.json/)
    expect(phase0.out).not.toContain('PHASE_0_COMPLETE')
  }, 130_000)


  it('phase 0 writes the checks; the outline gate requires each one under X-Func', () => {
    const p0 = tempDir('op-p0-')
    mkdirSync(join(p0, 'context'), { recursive: true })
    writeFileSync(join(p0, 'task.json'), JSON.stringify({ feature_id: FEATURE, feature_summary: 'x', jira_labels: [] }))
    writeFileSync(join(p0, 'run.json'), '{}')
    const requestFile = join(tempDir('op-req-'), 'request.md')
    writeFileSync(requestFile, `Plan ${FEATURE}.\nOP-1: check with Library team\n`)
    const phase0 = runPhase('phase0', p0, {
      TEST_SPAWN_OUTPUT_MODE: 'materialize', SPAWN_BRIDGE: 'stub', FQPO_REQUEST_FILE: requestFile,
      FQPO_PARITY_MAP_DIR: tempDir('op-map-'), FQPO_DESIGN_MAP_DIR: tempDir('op-design-'), FQPO_DESIGN_INGESTION: 'skipped',
      KNOWLEDGE_DIR: join(p0, 'no-knowledge'), FQPO_FEATURE_TYPE: 'net-new', EVAL_FIXTURES_DIR: '',
    })
    expect(phase0.out).toContain('PHASE_0_COMPLETE')
    expect(JSON.parse(readFileSync(operatorChecksPath(p0, FEATURE), 'utf8')).checks).toEqual([{ id: 'OP-1', text: 'check with Library team' }])

    const outlineRun = tempDir('op-outline-')
    mkdirSync(join(outlineRun, 'context'), { recursive: true })
    writeFileSync(join(outlineRun, 'task.json'), JSON.stringify({ feature_id: FEATURE, generator: 'simplified', has_ui: false, current_phase: 'phase_v5_analyze' }))
    writeFileSync(join(outlineRun, 'run.json'), '{}')
    writeFileSync(join(outlineRun, 'coverage_spine.json'), JSON.stringify({ dimensions: [{ id: 'object-type', values: ['grid'] }] }))
    writeFileSync(join(outlineRun, 'coverage_brief.json'), JSON.stringify({ risks: [{ id: 'RISK-1', statement: 'save may drop filters' }, { id: 'RISK-2', statement: 'Library interop may break' }] }))
    copyFileSync(operatorChecksPath(p0, FEATURE), operatorChecksPath(outlineRun, FEATURE))
    const env = { TEST_SPAWN_OUTPUT_MODE: 'materialize', SPAWN_BRIDGE: 'stub', FQPO_XF_AUDIT_ENABLED: 'false' }
    const proposal = join(outlineRun, 'context', 'plan_outline_proposal.json')

    // OP-1 placed nowhere: the gate halts naming it.
    writeFileSync(proposal, JSON.stringify(cleanProposal()))
    const unplaced = runPhase('phase_v5_outline', outlineRun, env)
    expect(unplaced.status).toBe(11)
    expect(unplaced.out).toMatch(/HALT_OUTLINE_GATE[\s\S]*OP-1/)

    // OP-1 under Core Functional Flows: refused, it must sit under X-Func.
    const outside = cleanProposal().subcategories.map((s) => (s.layer === 'Core Functional Flows' ? { ...s, evidence: [...s.evidence, 'OP-1'] } : s))
    writeFileSync(proposal, JSON.stringify(cleanProposal({ subcategories: outside })))
    rmSync(join(outlineRun, 'plan_outline.md'), { force: true })
    const wrong = runPhase('phase_v5_outline', outlineRun, env)
    expect(wrong.status).toBe(11)
    expect(wrong.out).toContain('not under X-Func')

    // OP-1 under X-Func: the outline passes.
    const placed = cleanProposal().subcategories.map((s) => (s.layer === 'X-Func' ? { ...s, evidence: [...s.evidence, 'OP-1'] } : s))
    writeFileSync(proposal, JSON.stringify(cleanProposal({ subcategories: placed })))
    rmSync(join(outlineRun, 'plan_outline.md'), { force: true })
    const ok = runPhase('phase_v5_outline', outlineRun, env)
    expect(ok.status, ok.out).toBe(0)
    expect(ok.out).toContain('PHASE_V5_OUTLINE_COMPLETE')
    expect(existsSync(join(outlineRun, 'plan_outline.md'))).toBe(true)
  }, 130_000)
})

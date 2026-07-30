// Task 8 Step 3: runPhase emits boundary_class_proposals.json BESIDE
// gap_findings.json when a plan-vs-defects finding falsifies an equivalence
// claim — and never touches the standing value-boundary-class registry.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../test-support/spawnResilient.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'
// Budget arithmetic (see run.missingFindings.test.mjs): 2 spawns x 2 attempts
// x 10s = 40s worst case -> explicit 60s test budget.
const SPAWN_TIMEOUT_MS = 10000

let tmp
beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'gap-miner-bp-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const env = (extra = {}) => ({
  ...process.env,
  GAP_MINER_REPO_ROOT: tmp,
  SUBAGENT_RUNTIME: 'copilot',
  SPAWN_BRIDGE: 'orchestrator',
  ...extra,
})

function seedInputs(key) {
  const planDir = join(tmp, 'output/qa-plan-orchestrator', key)
  const defectsDir = join(tmp, 'output/defects-analysis', key)
  mkdirSync(planDir, { recursive: true })
  mkdirSync(defectsDir, { recursive: true })
  writeFileSync(join(planDir, 'qa_plan_final.md'), 'plan')
  writeFileSync(join(defectsDir, `${key}_REPORT_FINAL.md`), 'defects')
}

const falsifyingFindings = (key) => ({
  feature_key: key,
  gaps_found: [{
    verdict: 'new',
    pattern_id: 'xf_numeric_value_oracle_split',
    if_new: {
      frontmatter: {
        pattern_id: 'xf_numeric_value_oracle_split',
        title: 'Numeric value oracle split',
        tier: 'universal',
        target_category: 'Core Functional Flows',
      },
      body: '## Why\n\nbody\n',
    },
    if_reinforce_additive: null,
    if_reinforce_mutating: null,
    defect_keys: ['BCIN-9210'],
    plan_section_extended: 'Core Functional Flows',
    generalizability_argument: 'applies to any feature sorting typed values',
    falsified_equivalence: {
      claim: 'numeric values share one oracle',
      dimension: 'metric-data-type-columns',
      counterexample: { value: 'Big Decimal', expected: 'numeric order', observed: 'string order' },
      applies_when: 'feature sorts metric values across numeric data types',
    },
  }],
  non_gaps: [],
})

function runTwice(key, findings) {
  seedInputs(key)
  spawnResilient('bash', [RUN_SH, key], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
  const runDir = join(tmp, 'output/qa-plan-gap-miner', key)
  writeFileSync(join(runDir, 'gap_findings.json'), JSON.stringify(findings))
  const r = spawnResilient('bash', [RUN_SH, key, '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
  return { r, runDir }
}

describe('runPhase boundary_class_proposals.json emission (Task 8 Step 3)', () => {
  it('writes proposals beside gap_findings.json when a finding falsifies an equivalence claim', () => {
    const { r, runDir } = runTwice('X-10', falsifyingFindings('X-10'))
    expect(r.status, `resume run did not exit cleanly :: ${describeSpawn(r)}`).toBe(0)

    const proposalsPath = join(runDir, 'boundary_class_proposals.json')
    expect(existsSync(proposalsPath), 'boundary_class_proposals.json must sit beside gap_findings.json').toBe(true)
    const doc = JSON.parse(readFileSync(proposalsPath, 'utf8'))
    expect(doc.feature_key).toBe('X-10')
    expect(doc.proposals).toHaveLength(1)
    expect(doc.proposals[0]).toMatchObject({
      falsified_claim: 'numeric values share one oracle',
      provenance: { feature: 'X-10', source: 'qa-plan-gap-miner' },
      proposed_row: { status: 'feature-local-candidate' },
    })
  }, 60000)

  it('emits no proposals file when no finding falsifies an equivalence claim', () => {
    const { r, runDir } = runTwice('X-11', { feature_key: 'X-11', gaps_found: [], non_gaps: [] })
    expect(r.status, describeSpawn(r)).toBe(0)
    expect(existsSync(join(runDir, 'boundary_class_proposals.json'))).toBe(false)
  }, 60000)

  // Minor fix: a zero-proposal re-run must not leave a stale
  // boundary_class_proposals.json from a prior run sitting beside a
  // gap_findings.json that no longer justifies it.
  it('removes a stale boundary_class_proposals.json on a zero-proposal re-run', () => {
    const key = 'X-13'
    seedInputs(key)
    spawnResilient('bash', [RUN_SH, key], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    const runDir = join(tmp, 'output/qa-plan-gap-miner', key)
    // Simulate a stale proposals file left over from a prior run of this feature.
    writeFileSync(join(runDir, 'boundary_class_proposals.json'), JSON.stringify({
      schema_version: 1, feature_key: key, generated_at: 'stale', proposals: [{ stale: true }],
    }))
    writeFileSync(join(runDir, 'gap_findings.json'), JSON.stringify({ feature_key: key, gaps_found: [], non_gaps: [] }))
    const r = spawnResilient('bash', [RUN_SH, key, '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    expect(r.status, describeSpawn(r)).toBe(0)
    expect(existsSync(join(runDir, 'boundary_class_proposals.json'))).toBe(false)
  }, 60000)

  it('never creates or edits a value-boundary-classes.md anywhere in the run tree', () => {
    runTwice('X-12', falsifyingFindings('X-12'))
    const hits = execSync(`find "${tmp}" -name 'value-boundary-classes.md'`, { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
    expect(hits).toBe('')
  }, 60000)
})

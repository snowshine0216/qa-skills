import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'run.sh')
const dirs = []

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function writePhaseStub(runDir, spawnPhaseId) {
  const manifestPath = join(runDir, `${spawnPhaseId}-manifest.json`)
  writeFileSync(manifestPath, '{"requests":[]}\n')
  const stubPath = join(runDir, 'runPhaseStub.mjs')
  writeFileSync(stubPath, `
const [phaseId] = process.argv.slice(2)
console.log(\`DISPATCHED:\${phaseId}\`)
if (phaseId === ${JSON.stringify(spawnPhaseId)}) {
  console.log(${JSON.stringify(`SPAWN_MANIFEST: ${manifestPath}`)})
} else {
  console.log(\`PHASE_ALREADY_COMPLETE: \${phaseId}\`)
}
`)
  return stubPath
}

function runArm({ featureId, generator, spawnPhaseId, currentPhase = 'phase_2_5_coverage_spine' }) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-simp-arm-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), `${JSON.stringify({
    feature_id: featureId,
    generator,
    current_phase: currentPhase,
  })}\n`)
  writeFileSync(join(runDir, 'run.json'), '{}\n')
  const phaseStub = writePhaseStub(runDir, spawnPhaseId)
  const result = spawnSync('bash', [RUN_SH, featureId, '--resume', '--dry-run'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
    env: {
      ...process.env,
      FQPO_RUN_DIR: runDir,
      FQPO_RUN_PHASE_BIN: phaseStub,
      SPAWN_BRIDGE: 'orchestrator',
    },
  })
  return { result, combined: `${result.stdout}${result.stderr}` }
}

describe('run.sh generator stamp sequence branch', () => {
  it('after 2.5, next dispatch is phase_clarification', { timeout: 70_000 }, () => {
    const { result, combined } = runArm({
      featureId: 'BCIN-CLAR-ARM',
      generator: 'simplified',
      spawnPhaseId: 'phase_clarification',
      currentPhase: 'phase_2_5_coverage_spine',
    })
    expect(combined, combined).toContain('DISPATCHED:phase_clarification')
    expect(combined).toContain('Phase clarification: Requirements clarification')
    expect(combined).not.toContain('DISPATCHED:phase_v5_analyze')
    expect(combined).not.toContain('DISPATCHED:phase3')
    expect(result.status, combined).toBe(0)
  })

  it('generator simplified enters the v5 arm after clarification', { timeout: 70_000 }, () => {
    const { result, combined } = runArm({
      featureId: 'BCIN-SIMP-ARM',
      generator: 'simplified',
      spawnPhaseId: 'phase_v5_analyze',
      currentPhase: 'phase_clarification',
    })
    expect(combined, combined).toContain('DISPATCHED:phase_v5_analyze')
    expect(combined).toContain('Phase v5 analyze: Dynamic-template-v5')
    expect(combined).not.toContain('DISPATCHED:phase3')
    expect(combined).not.toContain('Phase 3: Coverage Mapping')
    expect(result.status, combined).toBe(0)
  })

  it('generator comprehensive enters the phase3 arm after clarification', { timeout: 70_000 }, () => {
    const { result, combined } = runArm({
      featureId: 'BCIN-COMP-ARM',
      generator: 'comprehensive',
      spawnPhaseId: 'phase3',
      currentPhase: 'phase_clarification',
    })
    expect(combined, combined).toContain('DISPATCHED:phase3')
    expect(combined).toContain('Phase 3: Coverage Mapping')
    expect(combined).not.toContain('DISPATCHED:phase_v5_analyze')
    expect(combined).not.toContain('Phase v5 analyze: Dynamic-template-v5')
    expect(result.status, combined).toBe(0)
  })
})

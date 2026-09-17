import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'

const RUN_SH = resolve(import.meta.dirname, '..', 'run.sh')
const SPAWN_MS = 15000

function runInvalidate(args) {
  return spawnResilient('bash', [RUN_SH, ...args], { encoding: 'utf8', timeout: SPAWN_MS })
}

describe('run.sh invalidate', () => {
  it('run.sh --invalidate requires --reason-file, an existing reason file, and rejects --resume, --continue and --qa-plan in the same invocation', { timeout: 65000 }, () => {
    const missingReason = runInvalidate(['--invalidate', 'BCIN-1'])
    expect(missingReason.status).toBe(1)
    expect(`${missingReason.stdout}${missingReason.stderr}`).toMatch(/requires --reason-file/)

    const withResume = runInvalidate(['--invalidate', 'BCIN-1', '--reason-file', 'x', '--resume', 'BCIN-1'])
    expect(withResume.status).toBe(1)
    expect(`${withResume.stdout}${withResume.stderr}`).toMatch(/--resume/)
  })

  it('run.sh --invalidate rejects --continue and --qa-plan in the same invocation', { timeout: 65000 }, () => {
    const withContinue = runInvalidate(['--invalidate', 'BCIN-1', '--reason-file', 'x', '--continue', 'BCIN-1', '--scenario', 's1'])
    expect(withContinue.status).toBe(1)
    expect(`${withContinue.stdout}${withContinue.stderr}`).toMatch(/--continue/)

    const withPlan = runInvalidate(['--invalidate', 'BCIN-1', '--reason-file', 'x', '--qa-plan', 'plan.md'])
    expect(withPlan.status).toBe(1)
    expect(`${withPlan.stdout}${withPlan.stderr}`).toMatch(/--qa-plan/)
  })

  it('run.sh --invalidate refuses a missing reason file', { timeout: 65000 }, () => {
    const missing = runInvalidate(['--invalidate', 'BCIN-1', '--reason-file', '/nonexistent'])
    expect(missing.status).toBe(1)
    expect(`${missing.stdout}${missing.stderr}`).toMatch(/not found/)
  })

  it('run.sh runs the invalidate verb before env parsing, pre-checks invalidation before --repro-report\'s rm -f and before the resume-path reconcile, and documents both flags in usage (static source check)', () => {
    const source = readFileSync(RUN_SH, 'utf8')
    const verb = source.indexOf('runStage.mjs" invalidate "${RUN_DIR}" --reason-file "${REASON_FILE}"')
    const envParser = source.indexOf('envParserCli.mjs')
    expect(verb).toBeGreaterThan(-1)
    expect(envParser).toBeGreaterThan(verb)

    const reproCheck = source.indexOf('invalidate "${REPRO_DIR}" --check')
    const rmRepro = source.indexOf('rm -f "${REPRO_DIR}/reverification_report.md"')
    expect(reproCheck).toBeGreaterThan(-1)
    expect(rmRepro).toBeGreaterThan(reproCheck)

    const resumeCheck = source.indexOf('invalidate "${RUN_DIR}" --check')
    const reconcile = source.indexOf('reconcileCli.mjs')
    expect(resumeCheck).toBeGreaterThan(-1)
    expect(reconcile).toBeGreaterThan(resumeCheck)

    expect(source).toContain('--invalidate <ISSUE_KEY>')
    expect(source).toContain('--reason-file <path>')
    expect(source).toMatch(/Invalidated\s+runs are ineligible/)
  })
})

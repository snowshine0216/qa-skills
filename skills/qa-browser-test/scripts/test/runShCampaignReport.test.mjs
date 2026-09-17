// run.sh --campaign-report <KEY> (S5.3, OD-S5-3). The verb takes the FEATURE ROOT via
// common.sh's feature_dir — never latest_run_dir, which resolves BCIN-9446 to the hand-renamed
// invalidated runs/strategy-test — and is dispatched before env parsing, so no run is
// resolved, minted or refused on its way to the rollup.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'

const RUN_SH = resolve(import.meta.dirname, '..', 'run.sh')
const SPAWN_MS = 15000

function runSh(args) {
  return spawnResilient('bash', [RUN_SH, ...args], { encoding: 'utf8', timeout: SPAWN_MS })
}

describe('run.sh --campaign-report', () => {
  it('run.sh --campaign-report initialises its key default, dispatches the verb on feature_dir before env parsing, rejects --qa-plan/--resume/--continue/--invalidate in the same invocation, and documents the flag in usage (static source check)', () => {
    const source = readFileSync(RUN_SH, 'utf8')
    // `set -Eeuo pipefail`: an uninitialised CAMPAIGN_REPORT_KEY would abort the script.
    expect(source).toMatch(/^CAMPAIGN_REPORT_KEY=""$/m)
    expect(source).toMatch(/^INVALIDATE_KEY=""$/m)

    const dispatch = source.indexOf('campaign-report "$(feature_dir "${CAMPAIGN_REPORT_KEY}")"')
    const envParser = source.indexOf('envParserCli.mjs')
    const invalidateDispatch = source.indexOf('runStage.mjs" invalidate "${RUN_DIR}" --reason-file "${REASON_FILE}"')
    expect(dispatch).toBeGreaterThan(-1)
    expect(envParser).toBeGreaterThan(dispatch)
    expect(invalidateDispatch).toBeGreaterThan(-1)
    expect(source).not.toContain('campaign-report "$(latest_run_dir')

    expect(source).toContain('Error: --campaign-report cannot be combined with --qa-plan, --resume, --continue or --invalidate')
    expect(source).toContain('  --campaign-report <KEY>   Regenerate <KEY>/campaign_report.md across all runs (no run is resolved or minted)')
    expect(source).toMatch(/Invalidated\s+runs are ineligible/)
  })

  // Each spawn costs SPAWN_MS x spawnResilient's MAX_ATTEMPTS against the #374 gate, so
  // no single test here runs more than two spawns (2 x 30000 + 5000 headroom = 65000).
  it('run.sh --campaign-report requires a KEY', { timeout: 65000 }, () => {
    const missingKey = runSh(['--campaign-report'])
    expect(missingKey.status).toBe(1)
    expect(`${missingKey.stdout}${missingKey.stderr}`).toMatch(/--campaign-report requires an ISSUE_KEY/)
  })

  it('run.sh --campaign-report rejects --qa-plan and --resume in the same invocation', { timeout: 65000 }, () => {
    const withPlan = runSh(['--campaign-report', 'BCIN-1', '--qa-plan', 'plan.md'])
    expect(withPlan.status).toBe(1)
    expect(`${withPlan.stdout}${withPlan.stderr}`).toMatch(/--campaign-report cannot be combined with --qa-plan, --resume, --continue or --invalidate/)

    const withResume = runSh(['--campaign-report', 'BCIN-1', '--resume', 'BCIN-1'])
    expect(withResume.status).toBe(1)
    expect(`${withResume.stdout}${withResume.stderr}`).toMatch(/--campaign-report cannot be combined/)
  })

  it('run.sh --campaign-report rejects --continue and --invalidate in the same invocation', { timeout: 65000 }, () => {
    const withContinue = runSh(['--campaign-report', 'BCIN-1', '--continue', 'BCIN-1', '--scenario', 's1'])
    expect(withContinue.status).toBe(1)
    expect(`${withContinue.stdout}${withContinue.stderr}`).toMatch(/--campaign-report cannot be combined/)

    const withInvalidate = runSh(['--campaign-report', 'BCIN-1', '--invalidate', 'BCIN-1', '--reason-file', 'x'])
    expect(withInvalidate.status).toBe(1)
    expect(`${withInvalidate.stdout}${withInvalidate.stderr}`).toMatch(/--campaign-report cannot be combined/)
  })
})

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'

const RUN_SH = resolve(import.meta.dirname, '..', 'run.sh')

describe('run.sh continue', () => {
  it('run.sh --continue requires --scenario and rejects --resume in the same invocation', { timeout: 65000 }, () => {
    const missingScenario = spawnResilient('bash', [RUN_SH, '--continue', 'BCIN-9446'], {
      encoding: 'utf8', timeout: 15000,
    })
    expect(missingScenario.status).toBe(1)
    expect(`${missingScenario.stdout}${missingScenario.stderr}`).toMatch(/requires --scenario/)

    const withResume = spawnResilient('bash', [RUN_SH, '--continue', 'BCIN-9446', '--resume', 'BCIN-9446'], {
      encoding: 'utf8', timeout: 15000,
    })
    expect(withResume.status).toBe(1)
    expect(`${withResume.stdout}${withResume.stderr}`).toMatch(/--resume/)
  })

  it('run.sh exports SCENARIO_FILTER only outside continue mode (static source check)', () => {
    const source = readFileSync(RUN_SH, 'utf8')
    expect(source).toContain('if [[ -n "${SCENARIO_FILTER}" && -z "${CONTINUE_KEY}" ]]; then')
    expect(source).toContain('export SCENARIO_FILTER')
    expect(source).toContain('run_stage continue --scenario-filter "$SCENARIO_FILTER"')
    expect(source).not.toMatch(/if \[\[ -n "\$\{SCENARIO_FILTER\}" \]\]; then\n  export SCENARIO_FILTER/)
  })
})
